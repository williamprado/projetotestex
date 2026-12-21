jest.mock("../models/Prompt", () => ({ __esModule: true, default: {} }));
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
jest.mock("../services/VoiceAgentService/FindVoiceAgentService", () => ({ isVoiceCapableAgent: jest.fn(() => false) }));

import ShowPromptService from "../services/PromptServices/ShowPromptService";
import ValidateVoiceAgentService from "../services/CallCenterServices/ValidateVoiceAgentService";
import { prepareVoiceRuntime } from "../services/VoiceAgentService/VoiceContextService";
import { test as preflight, testTurn } from "../controllers/VoiceAgentManagementController";

describe("voice sandbox preflight", () => {
  const req: any = { user: { companyId: 7 }, params: { id: "8" }, body: {} };
  const json = jest.fn();
  const res: any = { json };
  beforeEach(() => {
    jest.clearAllMocks();
    (ShowPromptService as jest.Mock).mockResolvedValue({ id: 8, companyId: 7, prompt: "Ajude o cliente", config: {} });
    (ValidateVoiceAgentService as jest.Mock).mockReturnValue({ ready: false, message: "Revise a abertura", checks: [], warnings: [] });
    (prepareVoiceRuntime as jest.Mock).mockResolvedValue({ runtime: { contextFits: true, contextWindow: 1000 } });
  });
  it("permits sandbox testing without changing readiness for real calls", async () => {
    (ValidateVoiceAgentService as jest.Mock).mockReturnValue({ ready: true, message: "Pronto", checks: [], warnings: [] });
    await preflight(req, res);
    expect(ShowPromptService).toHaveBeenCalledWith({ promptId: 8, companyId: 7 });
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ ready: false, sandboxReady: true }));
  });
  it("does not permit sandbox when context exceeds the model limit", async () => {
    (prepareVoiceRuntime as jest.Mock).mockResolvedValue({ runtime: { contextFits: false, contextWindow: 1000 } });
    await preflight(req, res);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ ready: false, sandboxReady: false }));
  });
  it("does not bypass tenant lookup for sandbox turns", async () => {
    (ShowPromptService as jest.Mock).mockRejectedValue(Object.assign(new Error("not found"), { statusCode: 404 }));
    await expect(testTurn({ ...req, body: { transcript: "olá", sessionId: "session_123" } }, res)).rejects.toMatchObject({ statusCode: 404 });
    expect(ShowPromptService).toHaveBeenCalledWith({ promptId: 8, companyId: 7 });
  });
});
