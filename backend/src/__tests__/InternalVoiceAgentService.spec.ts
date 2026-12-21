jest.mock("../models/Company", () => ({ __esModule:true, default:{ findByPk:jest.fn() } }));
jest.mock("../models/Prompt", () => ({ __esModule:true, default:{ findOne:jest.fn() } }));
jest.mock("../models/SipCallLog", () => ({ __esModule:true, default:{ findOne:jest.fn() } }));
jest.mock("../services/AiExternalAgentServices/SystemPromptAiService", () => ({ runPromptAi:jest.fn() }));
jest.mock("../services/AIProviderService/AiSpeechService", () => ({ synthesizeSpeech:jest.fn() }));
jest.mock("../services/AIProviderService/AIProviderService", () => ({ getCategoryAiChain:jest.fn() }));
import Company from "../models/Company";
import Prompt from "../models/Prompt";
import SipCallLog from "../models/SipCallLog";
import { executeVoiceTurn } from "../services/VoiceAgentService/InternalVoiceAgentService";

describe("InternalVoiceAgentService tenant validation", () => {
  it("rejects a cross-tenant request before database/provider access", async () => {
    await expect(executeVoiceTurn({ tenantId:"9", companyId:2, agentId:3, callId:"c", transcript:"oi" })).rejects.toMatchObject({ statusCode:403 });
    expect((Company as any).findByPk).not.toHaveBeenCalled();
  });
  it("rejects agents and calls not owned by the company", async () => {
    (Company as any).findByPk.mockResolvedValue({ status:true });
    (Prompt as any).findOne.mockResolvedValue(null); (SipCallLog as any).findOne.mockResolvedValue({});
    await expect(executeVoiceTurn({ tenantId:"2", companyId:2, agentId:3, callId:"c", transcript:"oi" })).rejects.toMatchObject({ statusCode:404 });
    expect((Prompt as any).findOne).toHaveBeenCalledWith({ where:{ id:3, companyId:2 } });
    expect((SipCallLog as any).findOne).toHaveBeenCalledWith({ where:{ callId:"c", companyId:2 } });
  });
});
