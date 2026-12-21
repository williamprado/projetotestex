jest.mock("../models/SipCallLog", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../models/Company", () => ({ __esModule: true, default: { findByPk: jest.fn() } }));
jest.mock("../services/VoiceAgentService/FindVoiceAgentService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../services/AIProviderService/AiSpeechService", () => ({ synthesizeSpeech: jest.fn() }));
import SipCallLog from "../models/SipCallLog";
import Company from "../models/Company";
import FindVoiceAgentService from "../services/VoiceAgentService/FindVoiceAgentService";
import { synthesizeSpeech } from "../services/AIProviderService/AiSpeechService";
import { resolveVoiceMediaSession } from "../services/VoiceAgentService/ResolveVoiceMediaSessionService";

it("synthesizes trusted configured welcome through the global audio chain", async () => {
  const callId = "123e4567-e89b-42d3-a456-426614174000";
  (SipCallLog.findOne as jest.Mock).mockResolvedValue({ companyId: 7, callId, metadata: { voiceAgentId: 4 } });
  (Company.findByPk as jest.Mock).mockResolvedValue({ id: 7, status: true });
  (FindVoiceAgentService as jest.Mock).mockResolvedValue({ id: 4, templateKey: "voice_agent", voice: "faber", config: { voiceAgent: { active: true, welcome: "Olá" } } });
  (synthesizeSpeech as jest.Mock).mockResolvedValue({ audio: Buffer.from("wav"), contentType: "audio/wav" });
  const result = await resolveVoiceMediaSession(callId);
  expect(synthesizeSpeech).toHaveBeenCalledWith(expect.objectContaining({ text: "Olá", companyId: 7, voice: "faber" }));
  expect(result.welcome).toEqual({ audio: Buffer.from("wav").toString("base64"), contentType: "audio/wav" });
});
