import crypto from "crypto";
import axios from "axios";
import AppError from "../../errors/AppError";
import CallProviderSetting from "../../models/CallProviderSetting";
import Company from "../../models/Company";
import Plan from "../../models/Plan";
import SipCallLog from "../../models/SipCallLog";
import Whatsapp from "../../models/Whatsapp";
import { getIO } from "../../libs/socket";
import logger from "../../utils/logger";
import { readSecret } from "../../utils/readSecret";
import { startCall } from "../CallProviderServices/WaCallsVoipService";
import { waEndCall } from "../CallProviderServices/WaCallsClient";
import mirrorWaCallsInboundCall from "./WaCallsCallRecordMirror";
import FindVoiceAgentService from "./FindVoiceAgentService";

// Ligações de SAÍDA conduzidas por um agente de voz IA (wacalls): o backend
// inicia a chamada com clientId "atendzappy_voice_engine" (a mídia nunca passa
// pelo navegador) e entrega o áudio para a voice_media_bridge, que roda os
// turnos do agente. Reusa startCall do WaCallsVoipService (valida plano, VOIP
// habilitado e sessão conectada).

const VOICE_ENGINE_CLIENT_ID = "atendzappy_voice_engine";

const bridgeBaseUrl = (): string =>
  (process.env.VOICE_MEDIA_BRIDGE_URL || "http://atendzappy_voice_media_bridge:9093").replace(/\/$/, "");

const notifyBridgeOutbound = async (payload: Record<string, unknown>): Promise<void> => {
  const secret = readSecret("VOICE_ENGINE_INTERNAL_SECRET");
  await axios.post(`${bridgeBaseUrl()}/internal/wacalls/outbound`, payload, {
    headers: { "x-wa-internal-secret": secret },
    timeout: 10000,
  });
};

interface OriginateOptions {
  companyId: number;
  userId: number;
  phone: string;
  connectionId?: number;
  voiceAgentId?: number;
  source?: string;
  leadId?: number;
  opportunityId?: number;
  pipelineId?: number;
  stageId?: number;
  contactId?: number;
  sequenceId?: number;
  sequenceTargetId?: number;
}

const resolveConnection = async (companyId: number, connectionId?: number): Promise<Whatsapp> => {
  if (connectionId) {
    const connection = await Whatsapp.findOne({ where: { id: connectionId, companyId, channel: "whatsapp_wacalls" } });
    if (!connection) throw new AppError("Canal Wacalls não encontrado para esta empresa.", 404);
    return connection;
  }
  const connection = await Whatsapp.findOne({ where: { companyId, channel: "whatsapp_wacalls" } });
  if (!connection) throw new AppError("Selecione um número Wacalls para ligar com o agente de IA.", 409);
  return connection;
};

export const originateWacallsVoiceCall = async (options: OriginateOptions) => {
  const { companyId, userId, phone } = options;
  await assertPlanAllowed(companyId);
  const connection = await resolveConnection(companyId, options.connectionId);

  const setting = await CallProviderSetting.findOne({ where: { companyId } });
  if (!setting?.whatsmeowVoipEnabled) {
    throw new AppError("Ligações por WhatsApp (VoIP) estão desabilitadas nas configurações.", 409);
  }

  const requestedAgentId = Number(options.voiceAgentId)
    || Number((setting.settings || {}).wacallsOutboundVoiceAgentId)
    || Number(connection.promptId)
    || 0;
  if (!Number.isSafeInteger(requestedAgentId) || requestedAgentId <= 0) {
    throw new AppError("Nenhum agente de voz IA está configurado para ligações de saída.", 409);
  }
  // Mesma resolução do receptivo: agentes híbridos declaram voz em
  // config.capabilities.voice e não em templateKey.
  const agent = await FindVoiceAgentService(companyId, requestedAgentId, { activeOnly: true });
  if (!agent) {
    throw new AppError("O agente de voz IA selecionado não está disponível.", 409);
  }

  // A chamada nasce já destinada à engine: o clientId identifica quem controla
  // a mídia na wacalls, e o WebRTC/navegador não participa deste fluxo.
  const { callId, sessionId } = await startCall(companyId, phone, VOICE_ENGINE_CLIENT_ID, connection.id);

  const metadata: Record<string, unknown> = {
    provider: "wacalls",
    voiceAgentId: agent.id,
    voiceAgentName: agent.name,
    wacallsSessionId: sessionId,
    wacallsCallId: callId,
    initiatedByUserId: userId,
    source: String(options.source || "webphone_dialer").slice(0, 60),
  };
  for (const field of ["leadId", "opportunityId", "pipelineId", "stageId", "contactId", "sequenceId", "sequenceTargetId"] as const) {
    const value = (options as unknown as Record<string, unknown>)[field];
    if (value != null && value !== "") metadata[field] = Number(value);
  }

  const idempotencyKey = `wacalls-out:${companyId}:${sessionId}:${callId}`.slice(0, 180);
  const [call] = await SipCallLog.findOrCreate({
    where: { inboundVoiceIdempotencyKey: idempotencyKey },
    defaults: {
      companyId,
      callId: crypto.randomUUID(),
      providerCallId: `wacalls:${sessionId}:${callId}`.slice(0, 255),
      inboundVoiceIdempotencyKey: idempotencyKey,
      direction: "outbound",
      status: "created",
      fromNumber: sessionId,
      toNumber: String(phone).replace(/\D/g, ""),
      startedAt: new Date(),
      userId,
      metadata,
    } as any,
  });

  const mirrorRecord = await mirrorWaCallsInboundCall(call.toJSON() as any, { whatsappId: connection.id });
  getIO().of(String(companyId)).emit("sip-call", {
    type: "wa_call_initiated",
    callId: call.callId,
    providerCallId: callId,
    toNumber: call.toNumber,
    callRecordId: mirrorRecord?.id ?? null,
    sipCallLogId: call.id,
    provider: "whatsmeow",
    voiceAgentManaged: true,
    voiceAgentName: agent.name,
  });

  try {
    // A bridge prende a mídia WS (com retry até o destino atender) e roda os
    // turnos do agente; answered/end voltam pelos endpoints internos.
    await notifyBridgeOutbound({
      sessionId,
      callId,
      mediaId: call.callId,
      companyId,
      tenantId: String(companyId),
      agentId: agent.id,
    });
  } catch (error: any) {
    logger.warn({ event: "wacalls_agent_call_bridge_failed", companyId, callId: call.callId, error: error?.message });
    try { await waEndCall(sessionId, callId, VOICE_ENGINE_CLIENT_ID); } catch (endError) {
      logger.warn({ event: "wacalls_agent_call_end_failed", companyId, callId: call.callId });
    }
    if (!call.endedAt) {
      await call.update({ endedAt: new Date(), status: "failed" });
    }
    await mirrorWaCallsInboundCall(call.toJSON() as any, { whatsappId: connection.id });
    throw new AppError("Não foi possível entregar a ligação ao agente de voz. Tente novamente.", 503);
  }

  logger.info({ event: "wacalls_agent_call_started", companyId, userId, callId: call.callId, agentId: agent.id, toNumber: call.toNumber, sequenceId: options.sequenceId ?? null });
  return {
    callRecordId: mirrorRecord?.id ?? null,
    sipCallLogId: call.id,
    callId: call.callId,
    providerCallId: callId,
    sessionId,
    agentId: agent.id,
    agentName: agent.name,
  };
};

const assertPlanAllowed = async (companyId: number): Promise<void> => {
  const company = await Company.findOne({
    where: { id: companyId, status: true },
    include: [{ model: Plan, as: "plan", attributes: ["id", "useWebphone", "useWhatsmeowVoip"] }],
  });
  if (!company?.plan?.useWebphone || !company?.plan?.useWhatsmeowVoip) {
    throw new AppError("Ligações com agente de voz IA não estão disponíveis no seu plano.", 403);
  }
};

export default originateWacallsVoiceCall;
