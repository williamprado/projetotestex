jest.mock("../models/Prompt", () => ({ __esModule: true, default: { findOne: jest.fn(), findAll: jest.fn() } }));
jest.mock("../models/PromptToolSetting", () => ({ __esModule: true, default: {} }));
jest.mock("../models/SipDidRoute", () => ({ __esModule: true, default: {} }));
jest.mock("../models/Campaign", () => ({ __esModule: true, default: {} }));
jest.mock("../models/SipCallLog", () => ({ __esModule: true, default: {} }));
jest.mock("../services/PromptServices/CreatePromptService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../services/PromptServices/DeletePromptService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../services/PromptServices/DuplicatePromptService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../services/PromptServices/ShowPromptService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../services/PromptServices/UpdatePromptService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../services/PromptToolSettingService/SavePromptToolSettingsService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../services/VoiceAgentService/InternalVoiceAgentService", () => ({ clearVoiceMemory: jest.fn(), executeVoiceTurn: jest.fn() }));
jest.mock("../services/VoiceAgentService/VoiceContextService", () => ({ prepareVoiceRuntime: jest.fn(), voiceExecutionError: (error: any) => error }));
jest.mock("../services/CallCenterServices/ValidateVoiceAgentService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../services/VoiceAgentService/FindVoiceAgentService", () => ({ __esModule: true, isVoiceCapableAgent: jest.fn((agent: any) => agent?.templateKey === "voice_agent" || agent?.config?.capabilities?.voice === true) }));

import Prompt from "../models/Prompt";
import CreatePromptService from "../services/PromptServices/CreatePromptService";
import ShowPromptService from "../services/PromptServices/ShowPromptService";
import UpdatePromptService from "../services/PromptServices/UpdatePromptService";
import { chatPrompts, store, update } from "../controllers/VoiceAgentManagementController";

describe("voice agent chat link", () => {
  beforeEach(() => jest.clearAllMocks());

  it("associates a tenant-owned chat prompt and persists the voice override without replacing its chat prompt", async () => {
    const source: any = {
      id: 14, companyId: 7, name: "Chat", prompt: "Prompt de chat", templateKey: "chat_agent",
      voice: "", config: { tools: { keep: true } }, update: jest.fn(async function (this: any, data) { Object.assign(this, data); })
    };
    (Prompt.findOne as jest.Mock).mockResolvedValue(source);
    (ShowPromptService as jest.Mock).mockResolvedValue(source);
    const res: any = { status: jest.fn().mockReturnThis(), json: jest.fn() };

    await store({ user: { companyId: 7 }, body: {
      name: "Chat", description: "", sourcePromptId: 14, promptMode: "custom", prompt: "Prompt de voz", voice: "pt-BR-Antonio", knowledgeSourceMode: "company"
    } } as any, res);

    expect(Prompt.findOne).toHaveBeenCalledWith({ where: { id: 14, companyId: 7 } });
    expect(source.update).toHaveBeenCalledWith(expect.objectContaining({
      voice: "pt-BR-Antonio",
      config: expect.objectContaining({
        tools: { keep: true }, capabilities: { voice: true },
        voiceAgent: expect.objectContaining({ active: true, promptMode: "custom", prompt: "Prompt de voz", knowledgeSourceMode: "company" })
      })
    }));
    expect(source.prompt).toBe("Prompt de chat");
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it("rejects a source prompt outside the authenticated tenant", async () => {
    (Prompt.findOne as jest.Mock).mockResolvedValue(null);
    const res: any = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await expect(store({ user: { companyId: 7 }, body: {
      name: "Outro agente", sourcePromptId: 99, promptMode: "shared", voice: ""
    } } as any, res)).rejects.toMatchObject({ statusCode: 404 });
    expect(Prompt.findOne).toHaveBeenCalledWith({ where: { id: 99, companyId: 7 } });
  });

  it("creates a standalone voice agent when the optional source prompt is empty", async () => {
    const created: any = { id: 31, name: "Voz", description: "", prompt: "Prompt de voz", templateKey: "voice_agent", voice: "", config: { voiceAgent: { active: true, promptMode: "custom" } }, knowledgeBase: [], toolSettings: [] };
    (CreatePromptService as jest.Mock).mockResolvedValue(created);
    const res: any = { status: jest.fn().mockReturnThis(), json: jest.fn() };

    await store({ user: { companyId: 7 }, body: {
      name: "Voz", description: "", prompt: "Prompt de voz", promptMode: "custom", sourcePromptId: "", voice: "", active: true
    } } as any, res);

    expect(CreatePromptService).toHaveBeenCalledWith(expect.objectContaining({ companyId: 7, name: "Voz", templateKey: "voice_agent", prompt: "Prompt de voz" }));
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it("saves a voice-specific knowledge mode without changing the chat-level mode", async () => {
    const source: any = {
      id: 14, companyId: 7, name: "Chat", description: "", prompt: "Prompt de chat", templateKey: "chat_agent",
      knowledgeSourceMode: "private", knowledgeBase: [{ id: "private-1" }], voice: "",
      config: { capabilities: { voice: true }, voiceAgent: { active: true, promptMode: "shared" } },
      toJSON: () => ({ id: 14, companyId: 7, name: "Chat", description: "", prompt: "Prompt de chat", templateKey: "chat_agent", knowledgeSourceMode: "private", knowledgeBase: [{ id: "private-1" }], voice: "", config: { capabilities: { voice: true }, voiceAgent: { active: true, promptMode: "shared" } } })
    };
    (ShowPromptService as jest.Mock).mockResolvedValue(source);
    (UpdatePromptService as jest.Mock).mockResolvedValue(source);
    const res: any = { json: jest.fn() };

    await update({ user: { companyId: 7 }, params: { id: "14" }, body: { knowledgeSourceMode: "company" } } as any, res);

    expect(UpdatePromptService).toHaveBeenCalledWith(expect.objectContaining({
      companyId: 7, promptId: 14,
      promptData: expect.objectContaining({
        knowledgeSourceMode: "private",
        knowledgeBase: [{ id: "private-1" }],
        config: expect.objectContaining({ voiceAgent: expect.objectContaining({ knowledgeSourceMode: "company" }) })
      })
    }));
  });

  it("restores a saved voice knowledge choice when a hybrid agent is offered again", async () => {
    (Prompt.findAll as jest.Mock).mockResolvedValue([{
      id: 14, name: "Chat", description: "", templateKey: "chat_agent", knowledgeSourceMode: "private",
      config: { capabilities: { voice: false }, voiceAgent: { knowledgeSourceMode: "company" } }
    }]);
    const res: any = { json: jest.fn() };

    await chatPrompts({ user: { companyId: 7 } } as any, res);

    expect(Prompt.findAll).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId: 7 } }));
    expect(res.json).toHaveBeenCalledWith([{ id: 14, name: "Chat", description: "", knowledgeSourceMode: "company" }]);
  });
});
