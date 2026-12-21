jest.mock("../models/Prompt", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
import Prompt from "../models/Prompt";
import FindVoiceAgentService from "../services/VoiceAgentService/FindVoiceAgentService";

describe("FindVoiceAgentService", () => {
  beforeEach(() => jest.clearAllMocks());

  it("always scopes legacy voice-agent lookup to the requested company", async () => {
    const agent = { id: 12, templateKey: "voice_agent", config: { voiceAgent: { active: true } } };
    (Prompt.findOne as jest.Mock).mockResolvedValue(agent);
    await expect(FindVoiceAgentService(7, 12, { activeOnly: true })).resolves.toBe(agent);
    expect(Prompt.findOne).toHaveBeenCalledWith({
      where: { id: 12, companyId: 7 },
      transaction: undefined
    });
  });

  it("rejects malformed IDs without querying the model", async () => {
    await expect(FindVoiceAgentService(7, Number.NaN)).resolves.toBeNull();
    expect(Prompt.findOne).not.toHaveBeenCalled();
  });

  it("keeps inactive agents available to configuration paths but rejects them at active runtime boundaries", async () => {
    const inactive = { id: 12, templateKey: "voice_agent", config: { voiceAgent: { active: false } } };
    (Prompt.findOne as jest.Mock).mockResolvedValue(inactive);
    await expect(FindVoiceAgentService(7, 12)).resolves.toBe(inactive);
    await expect(FindVoiceAgentService(7, 12, { activeOnly: true })).resolves.toBeNull();
  });

  it("accepts legacy records without voiceAgent.active set", async () => {
    const legacy = { id: 12, templateKey: "voice_agent", config: {} };
    (Prompt.findOne as jest.Mock).mockResolvedValue(legacy);
    await expect(FindVoiceAgentService(7, 12, { activeOnly: true })).resolves.toBe(legacy);
  });

  it("accepts an explicitly voice-capable chat prompt but rejects chat-only prompts", async () => {
    const hybrid = { id: 12, templateKey: "", config: { capabilities: { voice: true } } };
    (Prompt.findOne as jest.Mock).mockResolvedValueOnce(hybrid).mockResolvedValueOnce({ id: 13, templateKey: "", config: {} });
    await expect(FindVoiceAgentService(7, 12, { activeOnly: true })).resolves.toBe(hybrid);
    await expect(FindVoiceAgentService(7, 13)).resolves.toBeNull();
  });
});
