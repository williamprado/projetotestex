import crypto from "crypto";
import AppError from "../../errors/AppError";
import FindVoiceAgentService from "./FindVoiceAgentService";
import SipCallLog from "../../models/SipCallLog";
import SipDid from "../../models/SipDid";
import SipDidRoute from "../../models/SipDidRoute";
import Company from "../../models/Company";
import Plan from "../../models/Plan";
import SipSetting from "../../models/SipSetting";

type Input = { calledNumber: string; providerCallId: string; fromNumber?: string; endpointId: string };

export const createInboundVoiceCall = async ({ calledNumber, providerCallId, fromNumber = "", endpointId }: Input) => {
  const normalized = String(calledNumber || "").replace(/\D/g, "");
  const providerId = String(providerCallId || "").trim();
  const endpointMatch = /^trunk_(\d+)$/.exec(String(endpointId || ""));
  if (normalized.length < 6 || !/^[A-Za-z0-9_.:@-]{1,128}$/.test(providerId) || !endpointMatch) throw new AppError("invalid inbound identity", 400);
  const endpointCompanyId = Number(endpointMatch[1]);

  // Scope comes from the authenticated PJSIP endpoint. A manipulated Request-URI
  // therefore cannot select a DID owned by another company.
  const [company, setting, did] = await Promise.all([
    Company.findOne({ where: { id: endpointCompanyId, status: true }, include: [{ model: Plan, as: "plan", attributes: ["useWebphone"] }] }),
    SipSetting.findOne({ where: { companyId: endpointCompanyId, enabled: true } }),
    SipDid.findOne({ where: { companyId: endpointCompanyId, normalizedNumber: normalized, isActive: true, allowedForInbound: true } })
  ]);
  if (!company?.plan?.useWebphone || !setting || !did) throw new AppError("inbound voice resource unavailable", 404);
  const route = await SipDidRoute.findOne({ where: { companyId: did.companyId, didId: did.id, routeType: "voice_agent", isActive: true }, order: [["priority", "ASC"]] });
  if (!route?.voiceAgentId) throw new AppError("voice route unavailable", 404);
  const agent = await FindVoiceAgentService(did.companyId, Number(route.voiceAgentId), { activeOnly: true });
  if (!agent) throw new AppError("voice agent unavailable", 404);

  const [call] = await SipCallLog.findOrCreate({
    where: { inboundVoiceIdempotencyKey: `${did.companyId}:${providerId}` },
    defaults: { companyId: did.companyId, didId: did.id, callId: crypto.randomUUID(), providerCallId: providerId, inboundVoiceIdempotencyKey: `${did.companyId}:${providerId}`,
      direction: "inbound", status: "created", fromNumber: String(fromNumber).replace(/[^0-9+]/g, "").slice(0, 32),
      toNumber: normalized, startedAt: new Date(), metadata: { voiceAgentId: agent.id, inboundRouteId: route.id } } as any
  });
  if (call.endedAt || ["completed", "failed", "busy", "no_answer", "cancelled"].includes(call.status)) throw new AppError("inbound call already finalized", 409);
  if (call.didId !== did.id || Number(call.metadata?.voiceAgentId) !== agent.id) throw new AppError("inbound idempotency conflict", 409);
  return { mediaId: call.callId, callId: call.callId, companyId: did.companyId, agentId: agent.id };
};

export const finishInboundVoiceCall = async (mediaId: string, cause?: string) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(mediaId)) throw new AppError("invalid media id", 400);
  const call = await SipCallLog.findOne({ where: { callId: mediaId, direction: "inbound" } });
  if (!call) throw new AppError("inbound call unavailable", 404);
  if (!call.endedAt) await call.update({ endedAt: new Date(), status: cause === "16" ? "completed" : "failed", metadata: { ...(call.metadata || {}), hangupCause: String(cause || "").slice(0, 8) } });
  return { callId: call.callId, status: call.status };
};
