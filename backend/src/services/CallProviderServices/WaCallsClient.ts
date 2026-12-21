import axios, { AxiosInstance } from "axios";
import { Agent as HttpAgent } from "http";
import AppError from "../../errors/AppError";
import logger from "../../utils/logger";
import { createHmac } from "crypto";

// Cliente HTTP da WaCalls (williamwilmer10/wacalls) — API multi-sessão. Cada
// empresa tem sua própria sessão (número de voz). O backend só faz proxy
// autenticado da sinalização; o áudio flui browser↔WaCalls (WebRTC/PCM),
// nunca por aqui.
//
// Envs: WACALLS_URL (ex.: http://atendzappy_wacalls:8080) e WACALLS_API_KEY
// (= WACALLS_API_KEY do serviço WaCalls).

let http: AxiosInstance | null = null;

export const isWaCallsConfigured = (): boolean =>
  Boolean(process.env.WACALLS_URL);

const getHttp = (): AxiosInstance => {
  if (!isWaCallsConfigured()) {
    throw new AppError(
      "Serviço de voz não configurado neste servidor (WACALLS_URL).",
      501
    );
  }
  if (!http) {
    http = axios.create({
      baseURL: process.env.WACALLS_URL,
      timeout: 30000,
      // keepAlive:false — no Node 20 o agente global reusa conexões (keepAlive
      // default true); atrás do socat isso deixa sockets mortos no pool e causa
      // 503 (ECONNRESET) na requisição seguinte. Conexão fresh por chamada evita.
      httpAgent: new HttpAgent({ keepAlive: false }),
      headers: process.env.WACALLS_API_KEY
        ? { "X-API-Key": process.env.WACALLS_API_KEY }
        : undefined
    });
  }
  return http;
};

const rethrow = (err: any): never => {
  if (err instanceof AppError) throw err;
  const status = err?.response?.status;
  const detail =
    err?.response?.data?.error || err?.message || "erro desconhecido";
  if (!status) {
    // Loga o erro CRU (code/message/url) — o 503 genérico escondia a causa.
    logger.warn(
      `[WaCalls] request failed sem response: code=${err?.code} message=${
        err?.message
      } url=${err?.config?.baseURL || ""}${err?.config?.url || ""} method=${
        err?.config?.method
      }`
    );
    throw new AppError("Serviço de voz indisponível.", 503);
  }
  if (status === 429) {
    throw new AppError("Limite de chamadas simultâneas atingido.", 429);
  }
  throw new AppError(`Falha no serviço de voz: ${detail}`, 502);
};

// Retry-once em erro de rede (sem response) — mesma proteção do cliente antigo
// contra conexão keep-alive morta após restart do serviço.
const withRetry = async <T>(fn: () => Promise<T>): Promise<T> => {
  try {
    return await fn();
  } catch (err: any) {
    if (err && !err.response && !(err instanceof AppError)) {
      return await fn();
    }
    throw err;
  }
};

export interface WaCallsSession {
  id: string;
  name: string;
  jid: string;
  lastJid?: string;
  state: string;
  paired: boolean;
  qr?: string;
}

// AstraCalls reports both `paired` and the session lifecycle state. The state
// is authoritative when `paired` is omitted by an API version or event frame.
export const isWaCallsSessionConnected = (
  session?: Pick<WaCallsSession, "paired" | "state"> | null
): boolean => {
  if (!session) return false;
  if (session.paired === true) return true;
  return ["open", "connected", "paired"].includes(
    String(session.state || "").toLowerCase()
  );
};

export const waCreateSession = async (name: string): Promise<string> => {
  try {
    const { data } = await withRetry(() =>
      getHttp().post("/api/sessions", { name })
    );
    const sid = String(data.id);
    await waEnsureGroupWebhook(sid);
    return sid;
  } catch (err) {
    return rethrow(err);
  }
};

export const waGroupWebhookSecret = (sid: string): string => {
  const key = process.env.WACALLS_API_KEY;
  return key ? createHmac("sha256", key).update(`atendzappy-groups:${sid}`).digest("hex") : "";
};

export const waEnsureGroupWebhook = async (sid: string): Promise<void> => {
  const base = process.env.WACALLS_WEBHOOK_BASE_URL || process.env.BACKEND_URL;
  const secret = waGroupWebhookSecret(sid);
  if (!base || !secret) {
    logger.warn("[WaCalls groups] Webhook requires BACKEND_URL and WACALLS_API_KEY.");
    return;
  }
  const url = `${base.replace(/\/$/, "")}/webhook/wacalls/groups`;
  try {
    const endpoint = `/api/sessions/${encodeURIComponent(sid)}/webhook`;
    const { data } = await withRetry(() => getHttp().get(endpoint));
    if (data?.webhook && data.webhook !== url) {
      logger.warn(`[WaCalls groups] Session ${sid} already has another webhook; preserved.`);
      return;
    }
    await getHttp().post(endpoint, { url, secret, events: ["message", "receipt"] });
  } catch {
    logger.warn(`[WaCalls groups] Could not configure webhook for session ${sid}; retry on restart.`);
  }
};

export const waDownloadMessageMedia = async (sid: string, id: string): Promise<{ buffer: Buffer; mimetype: string }> => {
  try {
    const response = await withRetry(() => getHttp().get(
      `/api/sessions/${encodeURIComponent(sid)}/messages/${encodeURIComponent(id)}/media`,
      { responseType: "arraybuffer", maxContentLength: 25 * 1024 * 1024 }
    ));
    return { buffer: Buffer.from(response.data), mimetype: String(response.headers["content-type"] || "application/octet-stream").split(";")[0] };
  } catch (err) { return rethrow(err); }
};

export const waListSessions = async (): Promise<WaCallsSession[]> => {
  try {
    const { data } = await withRetry(() => getHttp().get("/api/sessions"));
    return Array.isArray(data?.sessions) ? data.sessions : [];
  } catch (err) {
    return rethrow(err);
  }
};

export const waGetSession = async (
  sid: string
): Promise<WaCallsSession | null> => {
  const all = await waListSessions();
  return all.find(s => s.id === sid) || null;
};

// Verificação oficial do número na sessão AstraCalls. A API também resolve
// variações brasileiras com/sem o nono dígito e devolve o JID canônico.
export const waCheckContact = async (
  sid: string,
  phone: string
): Promise<{ exists: boolean; jid: string; number: string }> => {
  try {
    const { data } = await withRetry(() =>
      getHttp().get(`/api/sessions/${encodeURIComponent(sid)}/contacts/check`, {
        params: { phone: String(phone || "").replace(/\D/g, "") }
      })
    );
    return {
      exists: Boolean(data?.exists),
      jid: String(data?.jid || ""),
      number: String(data?.number || "")
    };
  } catch (err) {
    return rethrow(err);
  }
};

// Dispara um QR novo para a sessão (o QR chega pelo SSE / cache do consumer).
export const waPairSession = async (sid: string): Promise<void> => {
  try {
    await withRetry(() =>
      getHttp().post(`/api/sessions/${encodeURIComponent(sid)}/pair`)
    );
  } catch (err) {
    rethrow(err);
  }
};

export const waDeleteSession = async (sid: string): Promise<void> => {
  try {
    await withRetry(() =>
      getHttp().delete(`/api/sessions/${encodeURIComponent(sid)}`)
    );
  } catch (err) {
    rethrow(err);
  }
};

export const waStartCall = async (
  sid: string,
  phone: string,
  clientId: string,
  video = false
): Promise<string> => {
  try {
    const { data } = await withRetry(() =>
      getHttp().post(
        `/api/sessions/${encodeURIComponent(sid)}/calls`,
        // StartCallRequest currently accepts phone/duration_ms/record only.
        // Video is negotiated later through the documented video actions.
        { phone },
        { headers: { "X-Client-Id": clientId } }
      )
    );
    const callId = data?.call?.callId || data?.callId;
    if (!callId)
      throw new AppError(
        "Wacalls não retornou o identificador da chamada.",
        502
      );
    return String(callId);
  } catch (err) {
    return rethrow(err);
  }
};

// Atende uma chamada recebida: a engine reivindica a chamada para o
// X-Client-Id informado (impede dois operadores atenderem a mesma ligação) e
// responde ao WhatsApp. Depois o navegador negocia o áudio em /webrtc.
export const waAcceptCall = async (
  sid: string,
  callId: string,
  clientId: string
): Promise<void> => {
  try {
    await getHttp().post(
      `/api/sessions/${encodeURIComponent(sid)}/calls/${encodeURIComponent(
        callId
      )}/accept`,
      {},
      { headers: { "X-Client-Id": clientId } }
    );
  } catch (err: any) {
    if (err?.response?.status === 409) {
      throw new AppError(
        "Esta chamada já foi atendida por outro operador.",
        409
      );
    }
    if (err?.response?.status === 404) {
      throw new AppError("A chamada recebida não existe mais.", 404);
    }
    return rethrow(err);
  }
};

export const waRejectCall = async (
  sid: string,
  callId: string,
  clientId: string
): Promise<void> => {
  try {
    await getHttp().post(
      `/api/sessions/${encodeURIComponent(sid)}/calls/${encodeURIComponent(
        callId
      )}/reject`,
      {},
      { headers: { "X-Client-Id": clientId } }
    );
  } catch (err: any) {
    // Recusa idempotente: chamada já encerrada/inexistente não é erro para o
    // operador que clicou em "recusar".
    if (err?.response?.status === 404) return;
    return rethrow(err);
  }
};

export const waWebRTC = async (
  sid: string,
  callId: string,
  sdpOffer: string,
  clientId: string
): Promise<string> => {
  try {
    const { data } = await withRetry(() =>
      getHttp().post(
        `/api/sessions/${encodeURIComponent(sid)}/calls/${encodeURIComponent(
          callId
        )}/webrtc`,
        { sdp_offer: sdpOffer },
        { headers: { "X-Client-Id": clientId } }
      )
    );
    const answer = data?.sdp_answer || data?.sdpAnswer;
    if (!answer)
      throw new AppError("Wacalls não retornou a resposta SDP.", 502);
    return String(answer);
  } catch (err) {
    return rethrow(err);
  }
};

export const waEndCall = async (
  sid: string,
  callId: string,
  clientId: string
): Promise<void> => {
  try {
    await withRetry(() =>
      getHttp().delete(
        `/api/sessions/${encodeURIComponent(sid)}/calls/${encodeURIComponent(
          callId
        )}`,
        { headers: { "X-Client-Id": clientId } }
      )
    );
  } catch (err) {
    rethrow(err);
  }
};

export const waCallVideoAction = async (
  sid: string,
  callId: string,
  clientId: string,
  action: "request" | "accept" | "reject" | "stop"
): Promise<void> => {
  try {
    await withRetry(() =>
      getHttp().post(
        `/api/sessions/${encodeURIComponent(sid)}/calls/${encodeURIComponent(
          callId
        )}/video/${action}`,
        {},
        { headers: { "X-Client-Id": clientId } }
      )
    );
  } catch (err) {
    rethrow(err);
  }
};

// Mensagens pertencem à mesma sessão pareada do canal e usam o contrato
// oficial /messages/* da Wacalls. Mantemos API key e acesso ao container aqui.
export const waSendMessage = async <T = any>(
  sid: string,
  kind: string,
  payload: Record<string, unknown>
): Promise<T> => {
  try {
    // Um POST pode ter sido aceito antes de o socket cair. Sem chave de
    // idempotência na API, repetir automaticamente duplica a mensagem.
    const { data } = await getHttp().post(
      `/api/sessions/${encodeURIComponent(sid)}/messages/${encodeURIComponent(
        kind
      )}`,
      payload
    );
    return data as T;
  } catch (err) {
    return rethrow(err);
  }
};

export const waGetSessionMessages = async <T = any>(
  sid: string,
  params: Record<string, unknown> = {}
): Promise<T> => {
  try {
    const { data } = await withRetry(() =>
      getHttp().get(`/api/sessions/${encodeURIComponent(sid)}/messages`, {
        params
      })
    );
    return data as T;
  } catch (err) {
    return rethrow(err);
  }
};

export const waGroupPicture = async (sid: string, jid: string): Promise<string | null> => {
  const { data } = await getHttp().get(`/api/sessions/${encodeURIComponent(sid)}/contacts/${encodeURIComponent(jid)}/picture`, {
    params: { preview: true }, timeout: 5000
  });
  return typeof data?.url === "string" ? data.url : null;
};

// GETs podem ser repetidos; operações de gestão não podem ser reaplicadas
// automaticamente após perda de conexão (criação/convite/participantes).
export const waGroupRequest = async (
  sid: string,
  method: "get" | "post" | "put",
  suffix = "",
  payload?: Record<string, unknown>
): Promise<any> => {
  try {
    const request = () => getHttp().request({
      method,
      url: `/api/sessions/${encodeURIComponent(sid)}/groups${suffix}`,
      data: payload
    });
    const { data } = await (method === "get" ? withRetry(request) : request());
    if (data?.error || data?.success === false || data?.ok === false)
      throw new AppError("AstraCalls não confirmou a operação de grupo.", 502);
    return data;
  } catch (err) {
    return rethrow(err);
  }
};
