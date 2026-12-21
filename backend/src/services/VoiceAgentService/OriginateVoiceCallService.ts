import { v4 as uuidv4 } from "uuid";
import AppError from "../../errors/AppError";
import ContactListItem from "../../models/ContactListItem";
import FindVoiceAgentService from "./FindVoiceAgentService";
import SipCallLog from "../../models/SipCallLog";
import SipDid from "../../models/SipDid";
import { originateVoiceAgentCall } from "../SipServices/AsteriskAmiService";

interface Input { companyId: number; userId: number; agentId: number; didId: number; contactListItemId: number; idempotencyKey: string; campaignId?: number; }
export const originateVoiceCall = async (input: Input): Promise<SipCallLog> => {
  if (process.env.VOICE_OUTBOUND_ENABLED !== "true") throw new AppError("Originação de voz desabilitada para QA", 503);
  if (!input.idempotencyKey || input.idempotencyKey.length > 160) throw new AppError("Chave de idempotência inválida", 400);
  const existing = await SipCallLog.findOne({ where: { companyId: input.companyId, "metadata.voiceIdempotencyKey": input.idempotencyKey } });
  if (existing) return existing;
  const [agent, did, item] = await Promise.all([
    FindVoiceAgentService(input.companyId, input.agentId),
    SipDid.findOne({ where: { id: input.didId, companyId: input.companyId, isActive: true, allowedForOutbound: true } }),
    ContactListItem.findOne({ where: { id: input.contactListItemId, companyId: input.companyId } })
  ]);
  if (!agent || !did || !item) throw new AppError("Referência de originação indisponível", 404);
  if (!item.voiceConsentAt || item.voiceBlockedAt || item.isGroup) throw new AppError("Contato sem consentimento telefônico elegível", 403);
  const number = String(item.number || "").replace(/\D/g, "");
  const prefixes = String(process.env.VOICE_OUTBOUND_ALLOWLIST || "").split(",").map(value => value.replace(/\D/g, "")).filter(Boolean);
  if (!/^\d{8,15}$/.test(number) || !prefixes.some(prefix => number.startsWith(prefix))) throw new AppError("Destino fora da allowlist de homologação", 403);
  const endpoint = String(did.metadata?.outboundEndpoint || "");
  if (endpoint !== `trunk_${input.companyId}`) throw new AppError("DID sem endpoint de saída dedicado", 409);
  const callId = uuidv4();
  const call = await SipCallLog.create({ companyId: input.companyId, callId, direction: "outbound", status: "queued", fromNumber: did.number, toNumber: number, didId: did.id, userId: input.userId, startedAt: new Date(), metadata: { voiceAgentId: agent.id, campaignId: input.campaignId || null, voiceIdempotencyKey: input.idempotencyKey, provider: "asterisk_ami" } });
  try {
    await originateVoiceAgentCall({ channel: `Local/${number}@voice-campaign-outbound`, context: "from-voice-agent", exten: "s", priority: "1", callerId: did.number, variables: { VOICE_MEDIA_UUID: callId, VOICE_TRUNK_ENDPOINT: endpoint } });
    await call.update({ status: "originating" });
  }
  catch (error) { await call.update({ status: "failed", endedAt: new Date(), metadata: { ...call.metadata, errorCode: "ami_originate_failed" } }); throw error; }
  return call;
};
