import CallRecord from "../../models/CallRecord";
import Contact from "../../models/Contact";
import { getIO } from "../../libs/socket";
import logger from "../../utils/logger";

// A Central de Chamadas (historico e webfone "Histórico") lista CallRecords,
// enquanto o motor de voz persiste SipCallLogs — sem espelho, toda chamada
// wacalls (recebida pela IA ou iniciada pela IA) ficaria invisível na UI.
// Aqui cada SipCallLog ganha um CallRecord equivalente (padrao do wbotMonitor
// para entrante de WhatsApp) e emite os eventos `company-{id}-call` que a
// Central já consome.

interface MirrorSnapshot {
  call: {
    id: number;
    companyId: number;
    callId: string;
    direction?: string | null;
    fromNumber?: string | null;
    toNumber?: string | null;
    status?: string | null;
    answeredAt?: Date | null;
    endedAt?: Date | null;
    startedAt?: Date | null;
    metadata?: any;
  };
  whatsappId?: number | null;
}

const mapToCallRecordStatus = (call: MirrorSnapshot["call"]): string => {
  switch (call.status) {
    case "answered":
      return "answered";
    case "completed":
      return call.answeredAt ? "answered" : "missed";
    case "busy":
      return "busy";
    case "no_answer":
    case "cancelled":
      return "missed";
    case "rejected":
      return "rejected";
    case "failed":
      return "failed";
    default:
      return "ringing";
  }
};

const durationSeconds = (call: MirrorSnapshot["call"]): number => {
  if (!call.answeredAt || !call.endedAt) return 0;
  const seconds = Math.round((new Date(call.endedAt).getTime() - new Date(call.answeredAt).getTime()) / 1000);
  return Math.max(0, seconds);
};

const findContactId = async (companyId: number, fromNumber: string | null): Promise<number | null> => {
  if (!fromNumber) return null;
  try {
    const number = String(fromNumber).replace(/\D/g, "");
    if (!number) return null;
    const contact = await Contact.findOne({ where: { companyId, number } as any });
    return contact?.id ?? null;
  } catch (error: any) {
    logger.warn({ event: "wacalls_mirror_contact_failed", companyId, error: error?.message });
    return null;
  }
};

/** Cria (quando ainda nao existe) e sincroniza o CallRecord espelho do SipCallLog wacalls. */
export const mirrorWaCallsInboundCall = async (call: MirrorSnapshot["call"], options?: { whatsappId?: number | null }): Promise<CallRecord | null> => {
  try {
    const status = mapToCallRecordStatus(call);
    const metadata = call.metadata || {};
    const existing = await CallRecord.findOne({ where: { callId: call.callId, companyId: call.companyId } as any });
    const baseData: any = {
      callId: call.callId,
      type: call.direction === "outbound" ? "outgoing" : "incoming",
      status,
      fromNumber: call.fromNumber || "",
      toNumber: call.toNumber || "",
      duration: durationSeconds(call),
      answeredAt: call.answeredAt ?? null,
      callStartedAt: existing?.callStartedAt ?? (call as any).startedAt ?? null,
      callEndedAt: call.endedAt ?? null,
      metadata: { sipCallLogId: call.id, provider: "wacalls" },
    };
    if (options?.whatsappId != null) baseData.whatsappId = options.whatsappId;
    if (metadata.initiatedByUserId) baseData.userId = Number(metadata.initiatedByUserId) || undefined;
    if (metadata.source) baseData.source = String(metadata.source).slice(0, 60);
    for (const field of ["leadId", "opportunityId", "pipelineId", "stageId", "contactId", "sequenceId"] as const) {
      const value = metadata[field];
      if (value != null && value !== "") baseData[field] = typeof value === "string" && field === "sequenceId" ? value : Number(value) || undefined;
    }

    if (existing && baseData.status === "ringing" && existing.status !== "ringing") {
      // Estados do motor de voz nao voltam a tocar depois de avançar.
      baseData.status = existing.status;
      baseData.duration = existing.duration;
    }
    if (status !== "ringing" && !existing?.contactId && !baseData.contactId) {
      // Best-effort: para outbound o contato é o destino; para inbound, quem ligou.
      const lookupNumber = call.direction === "outbound" ? call.toNumber : call.fromNumber;
      const contactId = await findContactId(call.companyId, lookupNumber);
      if (contactId) baseData.contactId = contactId;
    }

    let record = existing;
    if (existing) {
      await existing.update({
        status: baseData.status,
        duration: baseData.duration,
        answeredAt: baseData.answeredAt ?? undefined,
        callEndedAt: baseData.callEndedAt ?? undefined,
      });
      record = existing;
    } else {
      record = await CallRecord.create(baseData);
    }

    const action = baseData.status === "ringing" ? "ringing" : record.callEndedAt ? "ended" : "answered";
    getIO().of(String(call.companyId)).emit(`company-${call.companyId}-call`, {
      action,
      record: record.toJSON(),
    });
    return record;
  } catch (error: any) {
    // O espelho é de conveniência: falha nele NUNCA pode travar o atendimento
    // da voz (o SipCallLog e a ligação já estão salvos neste ponto).
    logger.warn({ event: "wacalls_mirror_failed", companyId: call.companyId, callId: call.callId, error: error?.message });
    return null;
  }
};

export default mirrorWaCallsInboundCall;
