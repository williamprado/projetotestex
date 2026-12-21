import { Op } from "sequelize"; import Campaign from "../../models/Campaign"; import ContactListItem from "../../models/ContactListItem"; import VoiceCampaignCall from "../../models/VoiceCampaignCall";
import ResolveOutboundDidService from "../ResolveOutboundDidService"; import { originateVoiceCall } from "../VoiceAgentService/OriginateVoiceCallService"; import { isInsideVoiceWindow, retryDelayMs } from "./VoiceCampaignPolicy";

export const processVoiceCampaign = async (campaignId: number, companyId: number, now = new Date()) => {
  if (process.env.VOICE_OUTBOUND_ENABLED !== "true") return { dispatched: 0, disabled: true };
  const campaign = await Campaign.findOne({ where: { id: campaignId, companyId, campaignType: "voice", status: "EM_ANDAMENTO" } });
  if (!campaign || !isInsideVoiceWindow(now, campaign.voiceTimezone, campaign.voiceWindowStart, campaign.voiceWindowEnd)) return { dispatched: 0 };
  const active = await VoiceCampaignCall.count({ where: { companyId, campaignId, status: ["originating", "answered"] } });
  const slots = Math.max(0, Math.min(20, campaign.voiceConcurrency || 1) - active); if (!slots) return { dispatched: 0 };
  const attempts = await VoiceCampaignCall.findAll({ where: { companyId, campaignId, status: "pending", [Op.or]: [{ nextAttemptAt: null }, { nextAttemptAt: { [Op.lte]: now } }] }, order: [["id", "ASC"]], limit: slots });
  let dispatched = 0;
  for (const attempt of attempts) {
    const fresh = await Campaign.findOne({ where: { id: campaignId, companyId, status: "EM_ANDAMENTO" } }); if (!fresh) break;
    const item = await ContactListItem.findOne({ where: { id: attempt.contactListItemId, companyId, voiceConsentAt: { [Op.ne]: null }, voiceBlockedAt: null } });
    if (!item) { await attempt.update({ status: "blocked", lastErrorCode: "consent_unavailable" }); continue; }
    const did = await ResolveOutboundDidService(companyId, campaign.userId, item.number, campaign.queueId);
    if (!did.didId) { await attempt.update({ status: "failed", lastErrorCode: "did_unavailable" }); continue; }
    const attemptNumber = attempt.attempt + 1;
    try {
      await attempt.update({ status: "originating", attempt: attemptNumber, nextAttemptAt: null });
      const call = await originateVoiceCall({ companyId, userId: campaign.userId, agentId: campaign.voiceAgentId, didId: did.didId, contactListItemId: item.id, campaignId, idempotencyKey: `${attempt.idempotencyKey}:${attemptNumber}` });
      await attempt.update({ sipCallLogId: call.id, providerCallId: call.providerCallId, status: call.status }); dispatched += 1;
    } catch (_) {
      await attempt.update(attemptNumber < campaign.voiceMaxAttempts ? { status: "pending", lastErrorCode: "provider_unavailable", nextAttemptAt: new Date(now.getTime() + retryDelayMs(attemptNumber)) } : { status: "failed", lastErrorCode: "provider_unavailable", nextAttemptAt: null });
    }
  }
  const next = await VoiceCampaignCall.findOne({ where: { companyId, campaignId, status: "pending", nextAttemptAt: { [Op.ne]: null } }, order: [["nextAttemptAt", "ASC"]], attributes: ["nextAttemptAt"] });
  return { dispatched, nextDelayMs: next?.nextAttemptAt ? Math.max(1000, new Date(next.nextAttemptAt).getTime() - Date.now()) : null };
};
