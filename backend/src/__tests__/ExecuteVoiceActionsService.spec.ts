jest.mock("../models/PromptToolSetting", () => ({ findOne: jest.fn() }));
jest.mock("../models/VoiceToolExecution", () => ({ findOrCreate: jest.fn() }));
jest.mock("../models/Contact", () => ({})); jest.mock("../models/Ticket", () => ({})); jest.mock("../models/User", () => ({}));
jest.mock("../services/AppointmentServices/VoiceAppointmentService", () => ({ createVoiceAppointment: jest.fn() }));
jest.mock("../services/IntegrationsServices/AiCrmTools", () => ({ __esModule: true, default: jest.fn(), isCrmToolName: jest.fn(() => true) }));
import PromptToolSetting from "../models/PromptToolSetting"; import VoiceToolExecution from "../models/VoiceToolExecution";
import { executeVoiceActions } from "../services/VoiceAgentService/ExecuteVoiceActionsService";
describe("ExecuteVoiceActionsService", () => {
  afterEach(() => jest.clearAllMocks());
  it("does not create an execution when the agent did not authorize the tool", async () => {
    (PromptToolSetting.findOne as jest.Mock).mockResolvedValue(null);
    const result = await executeVoiceActions(7, 8, { id: 9, callId: "call" } as any, { crm: { toolName: "move_crm_stage", args: { idempotencyKey: "one" } } });
    expect(result).toEqual({ success: false, reason: "tool_not_authorized" }); expect(VoiceToolExecution.findOrCreate).not.toHaveBeenCalled();
  });
  it("returns the persisted result for an idempotent retry", async () => {
    (PromptToolSetting.findOne as jest.Mock).mockResolvedValue({ enabled: true });
    (VoiceToolExecution.findOrCreate as jest.Mock).mockResolvedValue([{ result: { success: true, replayed: true } }, false]);
    await expect(executeVoiceActions(7, 8, { id: 9, callId: "call" } as any, { crm: { toolName: "move_crm_stage", args: { idempotencyKey: "one" } } })).resolves.toEqual({ success: true, replayed: true });
  });
});
