import SipCallLog from "../models/SipCallLog";
import VoiceCampaignCall from "../models/VoiceCampaignCall";
import Campaign from "../models/Campaign";
import { isRetryEligible, retryDelayMs } from "./VoiceCampaignService/VoiceCampaignPolicy";

interface UpdateStatusParams {
  companyId: number;
  callId?: string;
  providerCallId?: string;
  status: string;
  answeredAt?: Date;
  endedAt?: Date;
  recordingUrl?: string;
  metadata?: Record<string, any>;
}

const UpdateSipCallStatusService = async (params: UpdateStatusParams): Promise<SipCallLog | null> => {
  if (!params.callId && !params.providerCallId) {
    return null;
  }

  const where: any = { companyId: params.companyId };
  if (params.callId) where.callId = params.callId;
  if (params.providerCallId) where.providerCallId = params.providerCallId;

  const log = await SipCallLog.findOne({ where });

  if (!log) {
    return null;
  }

  const updateData: any = { status: params.status };

  if (params.answeredAt) {
    updateData.answeredAt = params.answeredAt;
  }

  if (params.endedAt) {
    updateData.endedAt = params.endedAt;
    if (log.startedAt) {
      updateData.duration = Math.max(0, Math.round((params.endedAt.getTime() - new Date(log.startedAt).getTime()) / 1000));
    }
  }

  if (params.recordingUrl) {
    updateData.recordingUrl = params.recordingUrl;
  }

  if (params.metadata) {
    updateData.metadata = { ...(log.metadata || {}), ...params.metadata };
  }

  await log.update(updateData);
  const attempt = await VoiceCampaignCall.findOne({ where: { companyId: params.companyId, sipCallLogId: log.id } });
  if (attempt) {
    const normalized = String(params.status).toLowerCase();
    const campaign = await Campaign.findOne({ where: { id: attempt.campaignId, companyId: params.companyId, campaignType: "voice" } });
    if (["answered", "completed", "ended"].includes(normalized)) await attempt.update({ status: normalized === "answered" ? "answered" : "completed", lastErrorCode: null, result: { ...(attempt.result || {}), endedAt: params.endedAt || null } });
    else if (["busy", "no_answer", "failed", "error", "rejected"].includes(normalized)) {
      const eligible = Boolean(campaign && campaign.status === "EM_ANDAMENTO" && attempt.attempt < campaign.voiceMaxAttempts && isRetryEligible(normalized));
      const nextAttemptAt = eligible ? new Date(Date.now() + retryDelayMs(attempt.attempt)) : null;
      await attempt.update({ status: eligible ? "pending" : "failed", lastErrorCode: normalized, nextAttemptAt });
      if (eligible) await import("../queues").then(({ campaignQueue }) => campaignQueue.add("ProcessVoiceCampaign", { id: attempt.campaignId, companyId: params.companyId }, { delay: retryDelayMs(attempt.attempt), jobId: `voice-retry-${attempt.id}-${attempt.attempt}`, removeOnComplete: true }));
    }
  }
  return log;
};

export default UpdateSipCallStatusService;
