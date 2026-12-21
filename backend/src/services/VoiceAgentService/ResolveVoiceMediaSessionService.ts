import { Op } from "sequelize";
import Company from "../../models/Company";
import FindVoiceAgentService from "./FindVoiceAgentService";
import SipCallLog from "../../models/SipCallLog";
import { synthesizeSpeech } from "../AIProviderService/AiSpeechService";

export const resolveVoiceMediaSession = async (mediaId: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(mediaId)) throw Object.assign(new Error("invalid media id"), { statusCode: 400 });
  const call = await SipCallLog.findOne({ where: { [Op.or]: [{ callId: mediaId }, { providerCallId: mediaId }] } });
  if (!call) throw Object.assign(new Error("call unavailable"), { statusCode: 404 });
  const company = await Company.findByPk(call.companyId);
  if (!company || !company.status) throw Object.assign(new Error("company unavailable"), { statusCode: 404 });
  const agentId = Number(call.metadata?.voiceAgentId);
  if (!Number.isSafeInteger(agentId) || agentId <= 0) throw Object.assign(new Error("voice agent is not assigned"), { statusCode: 409 });
  const agent = await FindVoiceAgentService(call.companyId, agentId, { activeOnly: true });
  if (!agent) throw Object.assign(new Error("voice agent unavailable"), { statusCode: 404 });
  const greeting = String(agent.config?.voiceAgent?.welcome || "").trim().slice(0, 1000);
  let welcome: { audio: string; contentType: string } | null = null;
  if (greeting) {
    try {
      const voice = agent.voice && agent.voice !== "texto" ? agent.voice : undefined;
      const result = await synthesizeSpeech({ text: greeting, companyId: call.companyId, voice, timeoutMs: 10000 });
      welcome = { audio: result.audio.toString("base64"), contentType: result.contentType };
    } catch {
      // Greeting is optional. Audio-chain exhaustion must not invent text or
      // prevent the established voice session from accepting caller speech.
      welcome = null;
    }
  }
  return { tenantId: String(call.companyId), companyId: call.companyId, agentId: agent.id, callId: call.callId, welcome };
};
