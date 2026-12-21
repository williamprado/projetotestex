import crypto from "crypto";
import AppError from "../../errors/AppError";
import CallProviderSetting from "../../models/CallProviderSetting";
import SipCallLog from "../../models/SipCallLog";
import Whatsapp from "../../models/Whatsapp";
import { getIO } from "../../libs/socket";
import logger from "../../utils/logger";
import mirrorWaCallsInboundCall from "../VoiceAgentService/WaCallsCallRecordMirror";
import { waAcceptCall, waRejectCall } from "./WaCallsClient";

// Chamadas RECEBIDAS no canal Wacalls podem ser atendidas de duas formas:
//  - "ai": a bridge de voz aceita e o agente de IA conversa (fluxo antigo);
//  - "webphone": o Webfone toca em todos os módulos e o operador atende pelo
//    navegador (WebRTC contra a engine).
// O modo vem de CallProviderSetting.settings.wacallsInboundMode. O padrão é
// "webphone": o pedido do produto é que a ligação toque para o operador, não
// que seja respondida automaticamente sem ninguém saber.
export type WaCallsInboundMode = "ai" | "webphone";

interface InboundTarget {
  companyId: number;
  whatsappId: number | null;
  mode: WaCallsInboundMode;
  channel: Whatsapp | null;
  setting: CallProviderSetting | null;
}

interface PendingInboundCall {
  companyId: number;
  sessionId: string;
  providerCallId: string;
  sipCallLogId: number;
  answered: boolean;
  startedAt: number;
}

const pendingInbound = new Map<string, PendingInboundCall>();

const pendingKey = (companyId: number, providerCallId: string): string =>
  `${companyId}:${providerCallId}`;

const inboundIdempotencyKey = (
  companyId: number,
  sessionId: string,
  providerCallId: string
): string => `wacalls:${companyId}:${sessionId}:${providerCallId}`.slice(0, 180);

const TERMINAL_STATUS = [
  "completed",
  "failed",
  "busy",
  "no_answer",
  "cancelled",
  "canceled",
  "missed",
  "rejected"
];

const normalizePhone = (value: unknown): string =>
  String(value || "").replace(/[^0-9+]/g, "").slice(0, 32);

export const resolveWaCallsInboundTarget = async (
  sessionId: string
): Promise<InboundTarget | null> => {
  const sid = String(sessionId || "").trim();
  if (!sid) return null;
  const [channel, setting] = await Promise.all([
    Whatsapp.findOne({
      where: { wacallsSessionId: sid, channel: "whatsapp_wacalls" }
    }),
    CallProviderSetting.findOne({ where: { wacallsSessionId: sid } })
  ]);
  const companyId = Number(channel?.companyId || setting?.companyId);
  if (!companyId) return null;
  // O CallProviderSetting pode estar com a sessão antiga (legado). Quando o
  // canal resolve, usamos a configuração da empresa para ler o modo.
  const companySetting =
    setting || (await CallProviderSetting.findOne({ where: { companyId } }));
  const settings = (companySetting?.settings || {}) as Record<string, any>;
  const mode: WaCallsInboundMode =
    String(settings.wacallsInboundMode || "").toLowerCase() === "ai"
      ? "ai"
      : "webphone";
  return {
    companyId,
    whatsappId: channel?.id ?? null,
    mode,
    channel,
    setting: companySetting
  };
};

const findInboundLog = async (
  companyId: number,
  sessionId: string,
  providerCallId: string
): Promise<SipCallLog | null> =>
  SipCallLog.findOne({
    where: {
      inboundVoiceIdempotencyKey: inboundIdempotencyKey(
        companyId,
        sessionId,
        providerCallId
      )
    }
  });

const emitIncoming = (
  target: InboundTarget,
  call: SipCallLog,
  callRecordId: number | null
): void => {
  const payload = {
    type: "incoming_call",
    fromNumber: call.fromNumber || "",
    callRecordId,
    sipCallLogId: call.id,
    provider: "whatsmeow",
    voiceAgentManaged: false,
    sessionId: String(call.metadata?.wacallsSessionId || ""),
    providerCallId: String(call.metadata?.wacallsCallId || ""),
    video: Boolean(call.metadata?.videoOffered)
  };
  try {
    getIO().of(String(target.companyId)).emit("sip-call", payload);
  } catch (error: any) {
    logger.warn({
      event: "wacalls_incoming_emit_failed",
      companyId: target.companyId,
      error: error?.message
    });
  }
  logger.info({
    event: "wacalls_incoming_ringing",
    companyId: target.companyId,
    sessionId: payload.sessionId,
    providerCallId: payload.providerCallId,
    callRecordId
  });
};

/**
 * Registra a chamada recebida e, no modo webphone, toca o Webfone.
 * Retorna o modo resolvido para o consumidor decidir se repassa à bridge de IA.
 */
export const registerWaCallsInboundCall = async (event: {
  sessionId: unknown;
  providerCallId: unknown;
  phone?: unknown;
  video?: unknown;
}): Promise<{ mode: WaCallsInboundMode; companyId: number } | null> => {
  const sessionId = String(event.sessionId || "").slice(0, 128);
  const providerCallId = String(event.providerCallId || "").slice(0, 128);
  if (!sessionId || !providerCallId) return null;

  const target = await resolveWaCallsInboundTarget(sessionId);
  if (!target) {
    logger.warn({
      event: "wacalls_inbound_unmatched_session",
      sessionId,
      providerCallId
    });
    return null;
  }
  // Modo IA: a bridge/controller cria o SipCallLog e emite o card com
  // voiceAgentManaged=true. Não duplicamos o registro aqui.
  if (target.mode === "ai") {
    return { mode: "ai", companyId: target.companyId };
  }

  const key = inboundIdempotencyKey(
    target.companyId,
    sessionId,
    providerCallId
  );
  const [call, created] = await SipCallLog.findOrCreate({
    where: { inboundVoiceIdempotencyKey: key },
    defaults: {
      companyId: target.companyId,
      callId: crypto.randomUUID(),
      providerCallId: `wacalls:${sessionId}:${providerCallId}`.slice(0, 255),
      inboundVoiceIdempotencyKey: key,
      direction: "inbound",
      status: "ringing",
      fromNumber: normalizePhone(event.phone),
      toNumber: sessionId,
      startedAt: new Date(),
      metadata: {
        provider: "wacalls",
        source: "webphone_inbound",
        wacallsSessionId: sessionId,
        wacallsCallId: providerCallId,
        videoOffered: Boolean(event.video)
      }
    } as any
  });

  if (call.endedAt || TERMINAL_STATUS.includes(String(call.status || ""))) {
    return { mode: "webphone", companyId: target.companyId };
  }

  pendingInbound.set(pendingKey(target.companyId, providerCallId), {
    companyId: target.companyId,
    sessionId,
    providerCallId,
    sipCallLogId: call.id,
    answered: Boolean(call.answeredAt),
    startedAt: Date.now()
  });

  // Já existe e já foi atendida: não volta a tocar.
  if (!created && !["ringing", "created"].includes(String(call.status || ""))) {
    return { mode: "webphone", companyId: target.companyId };
  }

  const record = await mirrorWaCallsInboundCall(call.toJSON() as any, {
    whatsappId: target.whatsappId
  });
  emitIncoming(target, call, record?.id ?? null);
  return { mode: "webphone", companyId: target.companyId };
};

/**
 * Atende (claim) a chamada na engine para este operador. O navegador negocia o
 * áudio em seguida pelo endpoint /webrtc já existente.
 */
export const acceptWaCallsInboundCall = async (params: {
  companyId: number;
  sessionId?: string;
  providerCallId: string;
  clientId: string;
}): Promise<{ ok: true }> => {
  const providerCallId = String(params.providerCallId || "").slice(0, 128);
  if (!providerCallId) throw new AppError("Chamada inválida.", 400);
  const pending = pendingInbound.get(pendingKey(params.companyId, providerCallId));
  const sessionId = String(params.sessionId || pending?.sessionId || "").trim();
  if (!sessionId) throw new AppError("Sessão da chamada não informada.", 400);

  const target = await resolveWaCallsInboundTarget(sessionId);
  if (!target || target.companyId !== params.companyId) {
    throw new AppError("Chamada não pertence a esta empresa.", 403);
  }

  await waAcceptCall(sessionId, providerCallId, params.clientId);

  const call = await findInboundLog(
    params.companyId,
    sessionId,
    providerCallId
  );
  if (call) {
    if (!call.answeredAt) {
      await call.update({ answeredAt: new Date(), status: "answered" });
    }
    await mirrorWaCallsInboundCall(call.toJSON() as any, {
      whatsappId: target.whatsappId
    });
    try {
      getIO().of(String(params.companyId)).emit("sip-call", {
        type: "wa_call_answered",
        sipCallLogId: call.id,
        callId: call.callId,
        providerCallId,
        direction: "inbound",
        fromNumber: call.fromNumber,
        toNumber: call.toNumber
      });
    } catch {
      /* socket opcional */
    }
  }

  pendingInbound.set(pendingKey(params.companyId, providerCallId), {
    companyId: params.companyId,
    sessionId,
    providerCallId,
    sipCallLogId: call?.id || pending?.sipCallLogId || 0,
    answered: true,
    startedAt: pending?.startedAt || Date.now()
  });
  logger.info({
    event: "wacalls_incoming_accepted",
    companyId: params.companyId,
    sessionId,
    providerCallId
  });
  return { ok: true };
};

export const rejectWaCallsInboundCall = async (params: {
  companyId: number;
  sessionId?: string;
  providerCallId: string;
  clientId: string;
}): Promise<{ ok: true }> => {
  const providerCallId = String(params.providerCallId || "").slice(0, 128);
  if (!providerCallId) throw new AppError("Chamada inválida.", 400);
  const pending = pendingInbound.get(pendingKey(params.companyId, providerCallId));
  const sessionId = String(params.sessionId || pending?.sessionId || "").trim();
  if (!sessionId) throw new AppError("Sessão da chamada não informada.", 400);

  const target = await resolveWaCallsInboundTarget(sessionId);
  if (!target || target.companyId !== params.companyId) {
    throw new AppError("Chamada não pertence a esta empresa.", 403);
  }

  await waRejectCall(sessionId, providerCallId, params.clientId);
  await finishWaCallsInboundCall({
    companyId: params.companyId,
    sessionId,
    providerCallId,
    status: "rejected"
  });
  return { ok: true };
};

export const finishWaCallsInboundCall = async (params: {
  companyId: number;
  sessionId: string;
  providerCallId: string;
  status?: string;
}): Promise<void> => {
  const call = await findInboundLog(
    params.companyId,
    params.sessionId,
    params.providerCallId
  );
  if (!call) return;
  if (!call.endedAt) {
    const answered = Boolean(call.answeredAt);
    const finalStatus = answered
      ? "completed"
      : String(params.status || "missed");
    await call.update({ status: finalStatus, endedAt: new Date() });
  }
  await mirrorWaCallsInboundCall(call.toJSON() as any);
  try {
    getIO().of(String(params.companyId)).emit("sip-call", {
      type: "wa_call_ended",
      sipCallLogId: call.id,
      callId: call.callId,
      providerCallId: params.providerCallId,
      status: call.status,
      direction: "inbound",
      fromNumber: call.fromNumber,
      toNumber: call.toNumber
    });
  } catch {
    /* socket opcional */
  }
  pendingInbound.delete(pendingKey(params.companyId, params.providerCallId));
};

/** Evento SSE `call-ended` da engine: encerra o registro do Webfone. */
export const handleWaCallsProviderCallEnded = async (
  sessionId: string,
  providerCallId: string
): Promise<void> => {
  const target = await resolveWaCallsInboundTarget(sessionId);
  if (!target) return;
  const call = await findInboundLog(
    target.companyId,
    sessionId,
    providerCallId
  );
  if (!call || call.endedAt) return;
  await finishWaCallsInboundCall({
    companyId: target.companyId,
    sessionId,
    providerCallId,
    status: call.answeredAt ? "completed" : "missed"
  });
};

export const isPendingWaCallsInboundCall = (
  companyId: number,
  providerCallId: string
): boolean => pendingInbound.has(pendingKey(companyId, providerCallId));
