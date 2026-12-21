import crypto from "crypto";
import { Request, Response } from "express";
import { executeVoiceTurn } from "../services/VoiceAgentService/InternalVoiceAgentService";
import { resolveVoiceMediaSession } from "../services/VoiceAgentService/ResolveVoiceMediaSessionService";
import logger from "../utils/logger";
import { readSecret } from "../utils/readSecret";
import SipCallLog from "../models/SipCallLog";
import VoiceCallMetric from "../models/VoiceCallMetric";
import { createInboundVoiceCall, finishInboundVoiceCall } from "../services/VoiceAgentService/CreateInboundVoiceCallService";
import CallProviderSetting from "../models/CallProviderSetting";
import Company from "../models/Company";
import FindVoiceAgentService, { isVoiceCapableAgent } from "../services/VoiceAgentService/FindVoiceAgentService";
import Prompt from "../models/Prompt";
import Plan from "../models/Plan";
import { getIO } from "../libs/socket";
import mirrorWaCallsInboundCall from "../services/VoiceAgentService/WaCallsCallRecordMirror";
import finishWacallsSequenceTarget from "../services/VoiceAgentService/FinishWacallsSequenceTarget";
import { forgetActiveCall } from "../services/CallProviderServices/WaCallsVoipService";

let activeTurns = 0;

const hasInternalSecret = (req: Request) => {
  let secret = "";
  try { secret = readSecret("VOICE_ENGINE_INTERNAL_SECRET"); } catch { return false; }
  const supplied = String(req.header("x-wa-internal-secret") || "");
  return Boolean(secret && supplied && supplied.length === secret.length && crypto.timingSafeEqual(Buffer.from(secret), Buffer.from(supplied)));
};

export const turn = async (req: Request, res: Response) => {
  if (!hasInternalSecret(req)) return res.status(401).json({ error: "internal authentication failed" });
  const { tenantId, companyId, agentId, callId, transcript } = req.body || {};
  if (!Number.isInteger(companyId) || companyId <= 0 || !Number.isInteger(agentId) || agentId <= 0 || typeof tenantId !== "string" || typeof callId !== "string" || !callId.trim() || typeof transcript !== "string" || !transcript.trim() || transcript.length > 8000) return res.status(400).json({ error: "invalid voice turn payload" });
  const concurrency = Math.max(1, Number(process.env.VOICE_AGENT_CONCURRENCY) || 8);
  if (activeTurns >= concurrency) return res.status(429).json({ error: "voice agent concurrency limit reached" });
  const controller = new AbortController(); req.on("aborted", () => controller.abort());
  const deadlineMs = Math.max(1000, Number(process.env.VOICE_AGENT_DEADLINE_MS) || 60000);
  const timer = setTimeout(() => controller.abort(), deadlineMs);
  activeTurns += 1;
  try {
    const result = await Promise.race([
      executeVoiceTurn({ tenantId, companyId, agentId, callId, transcript }, controller.signal),
      new Promise<never>((_, reject) => controller.signal.addEventListener("abort", () => reject(Object.assign(new Error("voice turn deadline exceeded"), { statusCode: 504 })), { once: true }))
    ]);
    logger.info(`[VoiceAgent] completed companyId=${companyId} agentId=${agentId} callId=${callId.slice(0, 32)}`);
    return res.json(result);
  } catch (error: any) {
    logger.warn(`[VoiceAgent] failed companyId=${companyId} code=${error?.statusCode || error?.code || "turn_failed"}`);
    return res.status(error?.statusCode || 502).json({ error: error?.message || "voice turn failed" });
  } finally { clearTimeout(timer); activeTurns = Math.max(0, activeTurns - 1); }
};

export const mediaSession = async (req: Request, res: Response) => {
  if (!hasInternalSecret(req)) return res.status(401).json({ error: "internal authentication failed" });
  try {
    const session = await resolveVoiceMediaSession(String(req.params.mediaId || ""));
    return res.json(session);
  } catch (error: any) {
    return res.status(error?.statusCode || 502).json({ error: error?.message || "media session failed" });
  }
};

export const inbound = async (req: Request, res: Response) => {
  if (!hasInternalSecret(req)) return res.status(401).json({ error: "internal authentication failed" });
  try {
    return res.status(201).json(await createInboundVoiceCall(req.body || {}));
  } catch (error: any) {
    return res.status(error?.statusCode || 500).json({ error: error?.message || "inbound call failed" });
  }
};

export const inboundEnd = async (req: Request, res: Response) => {
  if (!hasInternalSecret(req)) return res.status(401).json({ error: "internal authentication failed" });
  try { return res.json(await finishInboundVoiceCall(String(req.params.mediaId || ""), req.body?.cause)); }
  catch (error: any) { return res.status(error?.statusCode || 500).json({ error: error?.message || "inbound completion failed" }); }
};

// Rejeições silenciosas deixavam a ligação sem rastro: a bridge trata 404/409
// como "sem escopo" e não loga, então o gargalo precisa aparecer aqui.
const rejectIncoming = (res: Response, status: number, reason: string, context: Record<string, unknown>) => {
  logger.warn({ event: "wacalls_incoming_rejected", reason, ...context });
  return res.status(status).json({ error: reason });
};

// AstraCalls incoming calls are routed only to the AI agent explicitly selected
// by this company. Session ownership is resolved from persisted settings; event
// payloads cannot choose a tenant or an agent.
export const wacallsIncoming = async (req: Request, res: Response) => {
  if (!hasInternalSecret(req)) return res.status(401).json({ error: "internal authentication failed" });
  const sessionId = String(req.body?.sessionId || "").trim();
  const providerCallId = String(req.body?.callId || "").trim();
  if (!sessionId || !providerCallId || sessionId.length > 128 || providerCallId.length > 128) {
    return res.status(400).json({ error: "invalid Wacalls call identity" });
  }
  const Whatsapp = (await import("../models/Whatsapp")).default;
  const wacallsChannel = await Whatsapp.findOne({ where: { wacallsSessionId: sessionId, channel: "whatsapp_wacalls" } });
  const setting = await CallProviderSetting.findOne({ where: { wacallsSessionId: sessionId } });
  if (!setting && !wacallsChannel) return rejectIncoming(res, 404, "Wacalls voice channel unavailable", { sessionId, providerCallId });
  const companyId = Number(wacallsChannel?.companyId || setting?.companyId);
  const voiceAgentId = Number((setting?.settings || {}).wacallsVoiceAgentId);
  const selectedAgentId = Number(wacallsChannel?.promptId) || voiceAgentId;
  const companySetting = setting || await CallProviderSetting.findOne({ where: { companyId } });
  if (!companySetting || !companySetting.whatsmeowVoipEnabled) return rejectIncoming(res, 404, "Wacalls voice agent is not enabled", { sessionId, providerCallId, companyId });
  const company = await Company.findOne({
    where: { id: companyId, status: true },
    include: [{ model: Plan, as: "plan", attributes: ["id", "useWebphone", "useWhatsmeowVoip"] }],
  });
  if (!company?.plan?.useWebphone || !company?.plan?.useWhatsmeowVoip) return rejectIncoming(res, 404, "Wacalls voice is unavailable for this company", { sessionId, providerCallId, companyId });
  const agentId = selectedAgentId;
  // Agentes híbridos/legados declaram voz em config.capabilities.voice (o filtro
  // por templateKey só aceitava agentes criados como "voice_agent" e rejeitava
  // agentes que a própria UI lista como receptivos).
  let agent = Number.isSafeInteger(agentId) && agentId > 0
    ? await FindVoiceAgentService(companyId, agentId, { activeOnly: true })
    : null;
  if (!agent) {
    // Config apontando para agente que já não existe (id órfão) derrubava toda
    // ligação entrante com 409 e o Webfone nunca tocava. Resolve para outro
    // agente de voz ativo da empresa e registra o motivo da troca.
    const fallbackId = Number((companySetting.settings || {}).wacallsOutboundVoiceAgentId);
    if (Number.isSafeInteger(fallbackId) && fallbackId > 0 && fallbackId !== agentId) {
      agent = await FindVoiceAgentService(companyId, fallbackId, { activeOnly: true });
    }
    if (!agent) {
      const candidates = await Prompt.findAll({ where: { companyId }, order: [["id", "DESC"]] });
      agent = candidates.find(
        candidate => isVoiceCapableAgent(candidate) && candidate.config?.voiceAgent?.active !== false
      ) || null;
    }
    if (!agent) {
      return rejectIncoming(res, 409, "Selected Wacalls voice agent is unavailable", { sessionId, providerCallId, companyId, agentId });
    }
    logger.warn({ event: "wacalls_agent_fallback", companyId, sessionId, providerCallId, configuredAgentId: agentId, fallbackAgentId: agent.id });
  }

  const phone = String(req.body?.phone || "").replace(/[^0-9+]/g, "").slice(0, 32);
  const idempotencyKey = `wacalls:${companyId}:${sessionId}:${providerCallId}`.slice(0, 180);
  const [call] = await SipCallLog.findOrCreate({
    where: { inboundVoiceIdempotencyKey: idempotencyKey },
    defaults: {
      companyId,
      callId: crypto.randomUUID(),
      providerCallId: `wacalls:${sessionId}:${providerCallId}`.slice(0, 255),
      inboundVoiceIdempotencyKey: idempotencyKey,
      direction: "inbound",
      status: "created",
      fromNumber: phone,
      toNumber: sessionId,
      startedAt: new Date(),
      metadata: { provider: "wacalls", voiceAgentId: agent.id, wacallsSessionId: sessionId, wacallsCallId: providerCallId, videoOffered: Boolean(req.body?.video) },
    } as any,
  });
  if (call.endedAt || ["completed", "failed", "busy", "no_answer", "cancelled"].includes(call.status)) {
    return res.status(409).json({ error: "Wacalls call has already ended" });
  }
  if (call.companyId !== companyId || Number(call.metadata?.voiceAgentId) !== agent.id) {
    return res.status(409).json({ error: "Wacalls call ownership conflict" });
  }
  // Espelha no CallRecord e sinaliza o Webfone: sem isso a ligação recebida
  // nunca apareceria no histórico (Central lê CallRecord) nem tocaria na
  // telefonista. A bridge auto-aceita — a IA atende em segundos.
  const mirrorRecord = await mirrorWaCallsInboundCall(call.toJSON() as any, { whatsappId: wacallsChannel?.id ?? null });
  getIO().of(String(companyId)).emit("sip-call", {
    type: "incoming_call",
    fromNumber: phone,
    fromNumberLabel: agent.name,
    callRecordId: mirrorRecord?.id ?? null,
    sipCallLogId: call.id,
    provider: "whatsmeow",
    voiceAgentManaged: true,
    voiceAgentName: agent.name,
  });
  logger.info({ event: "wacalls_incoming", companyId, sessionId, providerCallId, agentId: agent.id, voiceAgentName: agent.name, phone });
  return res.status(201).json({ mediaId: call.callId, tenantId: String(companyId), companyId, agentId: agent.id, callId: call.callId });
};

export const wacallsAnswered = async (req: Request, res: Response) => {
  if (!hasInternalSecret(req)) return res.status(401).json({ error: "internal authentication failed" });
  const mediaId = String(req.body?.mediaId || "");
  const call = await SipCallLog.findOne({ where: { callId: mediaId } });
  if (!call || call.metadata?.provider !== "wacalls") return res.status(404).json({ error: "Wacalls call unavailable" });
  if (call.endedAt) return res.status(409).json({ error: "Wacalls call has already ended" });
  if (!call.answeredAt) await call.update({ answeredAt: new Date(), status: "answered" });
  await mirrorWaCallsInboundCall(call.toJSON() as any);
  getIO().of(String(call.companyId)).emit("sip-call", {
    type: "wa_call_answered",
    sipCallLogId: call.id,
    callId: call.callId,
    direction: call.direction,
    fromNumber: call.fromNumber,
    toNumber: call.toNumber,
  });
  return res.json({ callId: call.callId, status: call.status });
};

export const wacallsEnd = async (req: Request, res: Response) => {
  if (!hasInternalSecret(req)) return res.status(401).json({ error: "internal authentication failed" });
  const mediaId = String(req.params.mediaId || "");
  const call = await SipCallLog.findOne({ where: { callId: mediaId } });
  if (!call || call.metadata?.provider !== "wacalls") return res.status(404).json({ error: "Wacalls call unavailable" });
  if (!call.endedAt) await call.update({ endedAt: new Date(), status: req.body?.completed === true ? "completed" : "failed" });
  // A mídia desta chamada pertence à engine: limpa o registro ativo no
  // serviço de wacalls (o operador nunca chama endCall para ela).
  forgetActiveCall(call.companyId, String(call.metadata?.wacallsCallId || ""));
  await mirrorWaCallsInboundCall(call.toJSON() as any);

  // Ligação de saída conduzida pela IA: fecha o lead da sequência (tentativa,
  // status e movimentação de estágio) com o desfecho da chamada.
  if (call.direction === "outbound" && call.metadata?.sequenceId && call.metadata?.sequenceTargetId) {
    const answered = Boolean(call.answeredAt) && call.status === "completed";
    const outcome = !answered && call.status !== "completed" ? "failed" : answered ? "answered" : "no_answer";
    try {
      await finishWacallsSequenceTarget({
        companyId: call.companyId,
        sequenceId: Number(call.metadata.sequenceId),
        sequenceTargetId: Number(call.metadata.sequenceTargetId),
        outcome,
        callRecordId: null,
        callStatus: call.status,
        metadata: { wacallsCallId: call.callId },
      });
    } catch (error: any) {
      logger.warn({ event: "wacalls_sequence_finish_failed", companyId: call.companyId, callId: call.callId, error: error?.message });
    }
  }

  getIO().of(String(call.companyId)).emit("sip-call", {
    type: "wa_call_ended",
    sipCallLogId: call.id,
    callId: call.callId,
    status: call.status,
    direction: call.direction,
    fromNumber: call.fromNumber,
    toNumber: call.toNumber,
    sequenceId: call.metadata?.sequenceId ?? null,
    sequenceTargetId: call.metadata?.sequenceTargetId ?? null,
  });
  return res.json({ callId: call.callId, status: call.status });
};

export const metric = async (req: Request, res: Response) => {
  if (!hasInternalSecret(req)) return res.status(401).json({ error: "internal authentication failed" });
  const { companyId, agentId, callId, generation, metrics, audioProvider, fallbackIndex, outcome = "completed" } = req.body || {};
  const validMs = (value: any) => value == null || (Number.isInteger(value) && value >= 0 && value <= 3600000);
  if (!Number.isSafeInteger(companyId) || !Number.isSafeInteger(agentId) || typeof callId !== "string" || !/^[0-9a-f-]{36}$/i.test(callId) || !Number.isSafeInteger(generation) || generation < 1 || !metrics || ![metrics.sttMs, metrics.llmTtsMs, metrics.firstAudioMs, metrics.turnMs].every(validMs)) return res.status(400).json({ error: "invalid metric payload" });
  const call = await SipCallLog.findOne({ where: { companyId, callId } });
  if (!call || Number(call.metadata?.voiceAgentId) !== agentId) return res.status(404).json({ error: "voice call unavailable" });
  const [record] = await VoiceCallMetric.findOrCreate({ where: { companyId, callId, generation }, defaults: { companyId, sipCallLogId: call.id, voiceAgentId: agentId, callId, generation, sttMs: metrics.sttMs, llmTtsMs: metrics.llmTtsMs, firstAudioMs: metrics.firstAudioMs, turnMs: metrics.turnMs, audioProvider: String(audioProvider || "").slice(0, 80) || null, fallbackIndex: Number.isInteger(fallbackIndex) ? fallbackIndex : null, outcome: String(outcome).slice(0, 32) } as any });
  return res.status(202).json({ id: record.id });
};
