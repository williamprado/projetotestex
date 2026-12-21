jest.mock("../models/Contact");
jest.mock("../models/Ticket");
jest.mock("../models/User");
jest.mock("../models/VoiceToolExecution");
jest.mock("../services/AppointmentServices/VoiceAppointmentService", () => ({ createVoiceAppointment: jest.fn() }));
jest.mock("../services/AgentActionService/ExecuteAgentActionService", () => ({ __esModule: true, default: jest.fn(), isAgentActionName: jest.fn(() => true) }));
jest.mock("../services/PromptToolSettingService/ListPromptToolSettingsService", () => ({ __esModule: true, default: jest.fn() }));

import Contact from "../models/Contact";
import Ticket from "../models/Ticket";
import VoiceToolExecution from "../models/VoiceToolExecution";
import executeAgentAction from "../services/AgentActionService/ExecuteAgentActionService";
import permissions from "../services/PromptToolSettingService/ListPromptToolSettingsService";
import { executeVoiceActions } from "../services/VoiceAgentService/ExecuteVoiceActionsService";
import resolveKey from "../services/VoiceAgentService/VoiceActionIdempotency";

describe("fresh voice action reads", () => {
  const call: any = { companyId: 1, id: 10, callId: "call", ticketId: 3, contactId: 5 };
  beforeEach(() => {
    jest.clearAllMocks();
    (permissions as jest.Mock).mockResolvedValue(["list_professionals", "get_crm_context"]);
    (Ticket.findOne as jest.Mock).mockResolvedValue({ id: 3, companyId: 1 });
    (Contact.findOne as jest.Mock).mockResolvedValue({ id: 5, companyId: 1 });
    (VoiceToolExecution.findOrCreate as jest.Mock).mockImplementation(async () => [{ update: jest.fn() }, true]);
  });

  it.each(["list_professionals", "get_crm_context"])("executes repeated %s reads even with the same model key", async toolName => {
    (executeAgentAction as jest.Mock).mockResolvedValueOnce({ success: true, version: 1 }).mockResolvedValueOnce({ success: true, version: 2 });
    const turn = { crm: { toolName, args: { idempotencyKey: "same-model-key" } } };
    expect(await executeVoiceActions(1, 2, call, turn)).toEqual({ success: true, version: 1 });
    expect(await executeVoiceActions(1, 2, call, turn)).toEqual({ success: true, version: 2 });
    expect(executeAgentAction).toHaveBeenCalledTimes(2);
    const keys = (VoiceToolExecution.findOrCreate as jest.Mock).mock.calls.map(([options]) => options.where.idempotencyKey);
    expect(keys[0]).not.toEqual(keys[1]);
  });

  it("retains stable mutation keys when the caller retries", () => {
    expect(resolveKey("call", "move_crm_stage", "same-key", false, { stage: 2 }))
      .toBe(resolveKey("call", "move_crm_stage", "same-key", false, { stage: 2 }));
    expect(resolveKey("call", "move_crm_stage", "", false, { stage: 2 }))
      .toBe(resolveKey("call", "move_crm_stage", "", false, { stage: 2 }));
  });

  it.each(["list_professionals", "get_crm_context"])("returns %s data without persisting it", async toolName => {
    const update = jest.fn();
    (VoiceToolExecution.findOrCreate as jest.Mock).mockResolvedValue([{ update }, true]);
    const result = { success: true, name: "private name", details: { email: "private@example.com" } };
    (executeAgentAction as jest.Mock).mockResolvedValue(result);
    const returned = await executeVoiceActions(1, 2, call, { crm: { toolName, args: {} } });
    expect(returned).toEqual(result);
    expect(update).toHaveBeenCalledWith({ status: "completed", result: { success: true } });
  });

  it("does not persist sensitive fields on rejected reads", async () => {
    const update = jest.fn();
    (VoiceToolExecution.findOrCreate as jest.Mock).mockResolvedValue([{ update }, true]);
    (executeAgentAction as jest.Mock).mockResolvedValue({ success: false, reason: "private contact details" });
    const result = await executeVoiceActions(1, 2, call, { crm: { toolName: "get_crm_context", args: {} } });
    expect(result).toEqual({ success: false, reason: "private contact details" });
    expect(update).toHaveBeenCalledWith({ status: "rejected", result: { success: false } });
  });

  it("preserves mutation results for idempotent replay", async () => {
    const update = jest.fn();
    (VoiceToolExecution.findOrCreate as jest.Mock).mockResolvedValue([{ update }, true]);
    (permissions as jest.Mock).mockResolvedValue(["move_crm_stage"]);
    const result = { success: true, opportunityId: 23 };
    (executeAgentAction as jest.Mock).mockResolvedValue(result);
    expect(await executeVoiceActions(1, 2, call, { crm: { toolName: "move_crm_stage", args: {} } })).toEqual(result);
    expect(update).toHaveBeenCalledWith({ status: "completed", result });
  });
});
