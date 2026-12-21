import http from "http";
import https from "https";
import { URL } from "url";
import axios from "axios";
import logger from "../../utils/logger";
import { readSecret } from "../../utils/readSecret";
import { isWaCallsConfigured, waEnsureGroupWebhook } from "./WaCallsClient";
import {
  handleWaCallsProviderCallEnded,
  registerWaCallsInboundCall
} from "./WaCallsInboundCallService";
import Whatsapp from "../../models/Whatsapp";

// Consumidor SSE singleton da WaCalls (GET /api/events). O QR de pareamento e o
// estado de conexão de cada sessão só chegam por este stream — cacheamos aqui
// para o backend responder o status/QR sob demanda (e, futuramente, rotear
// chamadas ENTRANTES). Reconecta com backoff.

interface SessionState {
  state: string;
  paired: boolean;
  jid: string;
  qr: string;
  updatedAt: number;
}

const sessions = new Map<string, SessionState>();
let started = false;
let backoff = 1000;
let currentRequest: http.ClientRequest | null = null;
let lastFrameAt = 0;
let watchdog: NodeJS.Timeout | null = null;

const bridgeBaseUrl = (): string =>
  (process.env.VOICE_MEDIA_BRIDGE_URL || "http://atendzappy_voice_media_bridge:9093").replace(/\/$/, "");

// A bridge só escutava o SSE dela quando recebia WACALLS_URL/WACALLS_API_KEY
// por env — e o serviço subiu sem nenhuma das duas, então a ligação entrante
// morria no provider sem tocar no Webfone. Como o backend já é assinante do
// SSE (e já tem as credenciais), ele repassa o evento para a bridge pela porta
// interna de hop, que então atende a chamada com a mesma API key.
const dispatchIncomingToBridge = async (event: any): Promise<void> => {
  const payload = {
    sessionId: String(event.sessionId || "").slice(0, 128),
    id: String(event.id || "").slice(0, 128),
    phone: event.phone ?? null,
    video: Boolean(event.video),
    wacallsUrl: process.env.WACALLS_URL || "",
    apiKey: process.env.WACALLS_API_KEY || ""
  };
  try {
    const secret = readSecret("VOICE_ENGINE_INTERNAL_SECRET");
    await axios.post(`${bridgeBaseUrl()}/internal/wacalls/incoming`, payload, {
      headers: { "x-wa-internal-secret": secret },
      timeout: 8000
    });
    logger.info({
      event: "wacalls_incoming_dispatched",
      sessionId: payload.sessionId,
      callId: payload.id
    });
  } catch (error: any) {
    logger.warn({
      event: "wacalls_incoming_dispatch_failed",
      sessionId: payload.sessionId,
      callId: payload.id,
      status: error?.response?.status ?? null,
      error: error?.message
    });
  }
};

// O broker do AstraCalls guarda o assinante pelo clientId: quando o processo
// reconecta com o MESMO clientId, o registro antigo (socket já morto) continua
// sendo o alvo dos eventos direcionados. O sintoma é exatamente o de produção:
// a conexão nova recebe ping/session-list/call-list (frames globais) e nunca
// recebe `incoming`, enquanto o provider loga subs_total=1 subs_matched=1.
// Um clientId por conexão garante um assinante novo a cada reconexão.
const nextClientId = (): string =>
  `atendzappy_backend_${process.pid}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

// A mesma chamada pode ser vista pelo SSE e pelo poller de histórico; a bridge
// só pode atendê-la uma vez.
const dispatched = new Set<string>();
const dispatchedOrder: string[] = [];

const dispatchOnce = (event: {
  sessionId: unknown;
  id: unknown;
  phone?: unknown;
  video?: unknown;
}): void => {
  const sessionId = String(event.sessionId || "").slice(0, 128);
  const callId = String(event.id || "").slice(0, 128);
  if (!sessionId || !callId) return;
  const key = `${sessionId}:${callId}`;
  if (dispatched.has(key)) return;
  dispatched.add(key);
  dispatchedOrder.push(key);
  if (dispatchedOrder.length > 500) {
    const oldest = dispatchedOrder.shift();
    if (oldest) dispatched.delete(oldest);
  }
  // O toque no Webfone é responsabilidade do backend: a chamada não pode
  // depender da bridge de IA (que já ficou desatualizada em produção e
  // derrubava toda ligação recebida). Só repassamos à bridge no modo "ai".
  void registerWaCallsInboundCall({
    sessionId,
    providerCallId: callId,
    phone: event.phone ?? null,
    video: Boolean(event.video)
  })
    .then(target => {
      if (target?.mode !== "ai") return;
      return dispatchIncomingToBridge({
        sessionId,
        id: callId,
        phone: event.phone ?? null,
        video: Boolean(event.video)
      });
    })
    .catch(error => {
      logger.warn({
        event: "wacalls_incoming_register_failed",
        sessionId,
        callId,
        error: error?.message
      });
    });
};

const upsert = (sid: string, patch: Partial<SessionState>) => {
  const prev = sessions.get(sid) || {
    state: "",
    paired: false,
    jid: "",
    qr: "",
    updatedAt: 0
  };
  const next = { ...prev, ...patch, updatedAt: Date.now() };
  // QR deixa de valer quando pareia ou sai do estado "qr".
  if (next.paired || (next.state && next.state !== "qr")) {
    next.qr = "";
  }
  sessions.set(sid, next);
};

const isConnected = (state: unknown, paired: unknown): boolean =>
  paired === true || ["open", "connected", "paired"].includes(String(state || "").toLowerCase());

const handleEvent = (json: any) => {
  // A ligação entrante antes cruzava este consumer sem nenhum rastro: a única
  // prova do toque era o log da engine (incoming call: broadcasting ...).
  if (json?.type === "incoming") {
    // O payload varia por versão do provider: o id pode vir na raiz, em
    // `data` ou dentro de `call`.
    const call = json.call || json.data || {};
    const callId = json.id || json.callId || call.id || call.callId;
    const sessionId = json.sessionId || call.sessionId;
    if (callId && sessionId) {
      logger.info({
        event: "wacalls_incoming_seen",
        source: "sse",
        sessionId: String(sessionId).slice(0, 64),
        callId: String(callId).slice(0, 64),
        video: Boolean(json.video ?? call.video)
      });
      dispatchOnce({
        sessionId,
        id: callId,
        phone: json.phone ?? call.peer ?? call.phone,
        video: json.video ?? call.video
      });
    } else {
      // Frame inesperado: registra para diagnóstico em vez de descartar mudo.
      logger.warn({ event: "wacalls_incoming_unmatched", frame: JSON.stringify(json).slice(0, 400) });
    }
  }
  // Encerramento vindo da engine (o interlocutor desligou, a chamada caiu ou
  // outro operador finalizou): fecha o registro e avisa o Webfone.
  if (json?.type === "call-ended") {
    const call = json.call || json.data || {};
    const callId = json.id || json.callId || call.id || call.callId;
    const sessionId = json.sessionId || call.sessionId;
    if (callId && sessionId) {
      void handleWaCallsProviderCallEnded(
        String(sessionId),
        String(callId)
      ).catch(error => {
        logger.warn({
          event: "wacalls_call_ended_failed",
          sessionId: String(sessionId),
          callId: String(callId),
          error: error?.message
        });
      });
    }
  }
  if (json?.type === "session-list" && Array.isArray(json.sessions)) {
    for (const s of json.sessions) {
      if (s?.id) {
        upsert(s.id, {
          state: String(s.state || ""),
          paired: isConnected(s.state, s.paired),
          jid: String(s.jid || s.lastJid || "")
        });
      }
    }
    return;
  }
  if (json?.type === "session-qr" && json.sessionId && typeof json.qr === "string") {
    upsert(String(json.sessionId), { state: "qr", paired: false, qr: json.qr });
    return;
  }
  if (json?.type === "auth-state" && json.sessionId) {
    upsert(String(json.sessionId), {
      state: String(json.state || ""),
      paired: isConnected(json.state, json.paired),
      jid: String(json.jid || ""),
      qr: String(json.qr || "")
    });
    return;
  }
  // AstraCalls publishes call/session events with a sessionId and may include
  // a nested data object depending on the event version.
  if (json?.sessionId && json?.type && /session|auth|qr/i.test(String(json.type))) {
    const payload = json.data || json;
    upsert(String(json.sessionId), {
      state: String(payload.state || (payload.qr ? "qr" : "")),
      paired: isConnected(payload.state, payload.paired),
      jid: String(payload.jid || payload.lastJid || ""),
      qr: String(payload.qr || "")
    });
    return;
  }
  // Evento de QR: { paired, qr, sessionId }
  if (json?.sessionId && typeof json.qr === "string") {
    upsert(String(json.sessionId), {
      qr: json.qr,
      paired: isConnected(json.state, json.paired)
    });
  }
};

const stopWatchdog = (): void => {
  if (watchdog) {
    clearInterval(watchdog);
    watchdog = null;
  }
};

// Astra manda ": ping" a cada ~20s. Sem tráfego por 60s a conexão morreu sem
// nenhum evento de erro (NAT/proxy) e o backend simplesmente deixa de ver
// ligações entrantes: `subs_total` continua 1 do lado do provider. Aqui a
// conexão silenciosa é detectada e refeita.
const startWatchdog = (): void => {
  stopWatchdog();
  lastFrameAt = Date.now();
  watchdog = setInterval(() => {
    if (Date.now() - lastFrameAt < 60000) return;
    logger.warn("[WaCalls SSE] heartbeat timeout; reconnecting");
    const stale = currentRequest;
    currentRequest = null;
    stopWatchdog();
    try {
      stale?.destroy(new Error("sse heartbeat timeout"));
    } catch {
      /* socket já fechado */
    }
    scheduleReconnect();
  }, 15000);
};

const connect = () => {
  const base = process.env.WACALLS_URL as string;
  const key = process.env.WACALLS_API_KEY || "";
  const url = new URL(`${base}/api/events`);
  if (key) url.searchParams.set("apiKey", key);
  url.searchParams.set("clientId", nextClientId());
  const mod = url.protocol === "https:" ? https : http;

  const req = mod.get(
    url.toString(),
    {
      agent: false,
      headers: {
        Accept: "text/event-stream",
        // Match the authenticated REST client. Some proxy/auth middleware
        // strips or ignores query credentials on long-lived SSE requests.
        ...(key ? { "X-API-Key": key } : {})
      }
    },
    res => {
      if (res.statusCode !== 200) {
        logger.warn(`[WaCalls SSE] status ${res.statusCode}; reconnecting`);
        currentRequest = null;
        res.destroy();
        return scheduleReconnect();
      }
      backoff = 1000;
      currentRequest = req;
      logger.info("[WaCalls SSE] connected");
      startWatchdog();
      res.setEncoding("utf8");
      let buf = "";
      res.on("data", chunk => {
        lastFrameAt = Date.now();
        buf += chunk;
        let idx: number;
        // Frames SSE separados por linha em branco; cada linha "data: {...}".
        while ((idx = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (line.startsWith("data:")) {
            const payload = line.slice(5).trim();
            if (payload) {
              try {
                handleEvent(JSON.parse(payload));
              } catch {
                /* ignora frames parciais/keepalive */
              }
            }
          }
        }
      });
      const dropConnection = () => {
        currentRequest = null;
        stopWatchdog();
        scheduleReconnect();
      };
      res.on("end", dropConnection);
      res.on("close", dropConnection);
      res.on("error", dropConnection);
    }
  );
  req.on("error", err => {
    logger.warn(`[WaCalls SSE] connect error: ${err?.message}; reconnecting`);
    currentRequest = null;
    stopWatchdog();
    scheduleReconnect();
  });
};

let reconnectTimer: NodeJS.Timeout | null = null;
const scheduleReconnect = () => {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    backoff = Math.min(backoff * 2, 30000);
    connect();
  }, backoff);
};

// Rede de segurança contra o SSE silencioso: o histórico da sessão expõe a
// chamada inbound em andamento (direction=inbound, status não terminal), então
// a ligação chega ao webfone mesmo quando o evento direcionado se perde no
// broker. Custo: uma consulta pequena por sessão a cada 4s.
let historyTimer: NodeJS.Timeout | null = null;
let sessionIdsCache: { ids: string[]; at: number } = { ids: [], at: 0 };

const TERMINAL_CALL_STATES = [
  "ended",
  "declined",
  "missed",
  "failed",
  "canceled",
  "cancelled",
  "rejected",
  "busy",
  "no_answer"
];

const wacallsSessionIds = async (): Promise<string[]> => {
  if (Date.now() - sessionIdsCache.at < 300000) return sessionIdsCache.ids;
  const connections = await Whatsapp.findAll({ where: { channel: "whatsapp_wacalls" } });
  const ids = connections
    .map(connection => String(connection.wacallsSessionId || ""))
    .filter(Boolean);
  sessionIdsCache = { ids, at: Date.now() };
  return ids;
};

const pollSessionHistory = async (sid: string): Promise<void> => {
  const base = (process.env.WACALLS_URL || "").replace(/\/$/, "");
  const key = process.env.WACALLS_API_KEY || "";
  if (!base) return;
  const { data } = await axios.get(`${base}/api/sessions/${encodeURIComponent(sid)}/history`, {
    headers: key ? { "X-API-Key": key } : undefined,
    timeout: 5000
  });
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  for (const row of rows) {
    if (String(row?.direction || "").toLowerCase() !== "inbound") continue;
    if (TERMINAL_CALL_STATES.includes(String(row?.status || "").toLowerCase())) continue;
    const startedAt = Number(row?.startedAt || 0);
    // Evita atender chamada velha depois de um restart do backend.
    if (!startedAt || Date.now() - startedAt > 120000) continue;
    logger.info({
      event: "wacalls_incoming_seen",
      source: "history",
      sessionId: String(sid).slice(0, 64),
      callId: String(row.callId || "").slice(0, 64),
      status: String(row.status || "").slice(0, 32)
    });
    dispatchOnce({ sessionId: sid, id: row.callId, phone: row.peer, video: false });
  }
};

const startHistoryPoller = (): void => {
  if (historyTimer) return;
  const tick = async () => {
    try {
      for (const sid of await wacallsSessionIds()) await pollSessionHistory(sid);
    } catch (error: any) {
      logger.warn({ event: "wacalls_history_poll_failed", error: error?.message });
    }
  };
  void tick();
  historyTimer = setInterval(() => void tick(), 4000);
  historyTimer.unref();
};

export const startWaCallsEventConsumer = (): void => {
  if (started || !isWaCallsConfigured()) return;
  started = true;
  logger.info("[WaCalls SSE] starting consumer");
  connect();
  startHistoryPoller();
  // Restaurar o recebimento nas sessões que já existiam antes desta fase.
  Whatsapp.findAll({ where: { channel: "whatsapp_wacalls" } })
    .then(async connections => {
      for (const connection of connections) {
        if (connection.wacallsSessionId) await waEnsureGroupWebhook(connection.wacallsSessionId);
      }
    })
    .catch(() => logger.warn("[WaCalls groups] Could not restore group webhooks."));
};

export const getWaCallsSessionState = (
  sid: string
): SessionState | null => sessions.get(sid) || null;
