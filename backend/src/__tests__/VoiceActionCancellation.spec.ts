jest.mock("../models/Contact");
jest.mock("../models/Ticket");
jest.mock("../models/User");
jest.mock("../models/VoiceToolExecution");
jest.mock("../services/AppointmentServices/VoiceAppointmentService", () => ({ createVoiceAppointment: jest.fn() }));
jest.mock("../services/AgentActionService/ExecuteAgentActionService", () => ({ __esModule: true, default: jest.fn(), isAgentActionName: jest.fn(() => false) }));
jest.mock("../services/PromptToolSettingService/ListPromptToolSettingsService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../services/VoiceAgentService/VoiceActionIdempotency", () => ({ __esModule: true, default: jest.fn(() => "key"), voiceActionFingerprint: jest.fn(() => "fingerprint") }));

import User from "../models/User";
import VoiceToolExecution from "../models/VoiceToolExecution";
import { createVoiceAppointment } from "../services/AppointmentServices/VoiceAppointmentService";
import permissions from "../services/PromptToolSettingService/ListPromptToolSettingsService";
import { executeVoiceActions } from "../services/VoiceAgentService/ExecuteVoiceActionsService";

describe("voice action cancellation", () => {
  const call: any = { companyId: 1, id: 10, callId: "call", userId: 4, contactId: 5 };
  const turn = { appointment: { idempotencyKey: "key" } };
  beforeEach(() => jest.clearAllMocks());

  it("does not create an execution for a cancelled turn", async () => {
    const controller = new AbortController(); controller.abort();
    await expect(executeVoiceActions(1, 2, call, turn, controller.signal)).rejects.toMatchObject({ statusCode: 499 });
    expect(VoiceToolExecution.findOrCreate).not.toHaveBeenCalled();
  });

  it("stops after an asynchronous permission check is cancelled", async () => {
    const controller = new AbortController();
    (permissions as jest.Mock).mockImplementation(async () => { controller.abort(); return ["create_contact_schedule"]; });
    await expect(executeVoiceActions(1, 2, call, turn, controller.signal)).rejects.toMatchObject({ statusCode: 499 });
    expect(VoiceToolExecution.findOrCreate).not.toHaveBeenCalled();
  });

  it("records cancellation and does not create an appointment when user lookup is interrupted", async () => {
    const controller = new AbortController();
    const update = jest.fn().mockResolvedValue(undefined);
    (permissions as jest.Mock).mockResolvedValue(["create_contact_schedule"]);
    (VoiceToolExecution.findOrCreate as jest.Mock).mockResolvedValue([{ update }, true]);
    (User.findOne as jest.Mock).mockImplementation(async () => { controller.abort(); return { id: 4, profile: "admin" }; });
    await expect(executeVoiceActions(1, 2, call, turn, controller.signal)).rejects.toMatchObject({ statusCode: 499 });
    expect(createVoiceAppointment).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith({ status: "failed", result: { success: false, reason: "cancelled" } });
  });

  it.each([
    ["legacy", null, "idempotency_legacy_unverifiable"],
    ["conflict", "different", "idempotency_conflict"]
  ])("rejects %s records without replay or retry", async (_label, fingerprint, reason) => {
    (permissions as jest.Mock).mockResolvedValue(["create_contact_schedule"]);
    (VoiceToolExecution.findOrCreate as jest.Mock).mockResolvedValue([{ requestFingerprint: fingerprint, status: "completed", result: { success: true, appointmentId: 10 } }, false]);
    expect(await executeVoiceActions(1, 2, call, turn)).toEqual({ success: false, reason });
    expect(createVoiceAppointment).not.toHaveBeenCalled();
    expect(VoiceToolExecution.update).not.toHaveBeenCalled();
  });

  it("returns a completed matching action without executing it again", async () => {
    (permissions as jest.Mock).mockResolvedValue(["create_contact_schedule"]);
    (VoiceToolExecution.findOrCreate as jest.Mock).mockResolvedValue([{ requestFingerprint: "fingerprint", status: "completed", result: { success: true, appointmentId: 10 } }, false]);
    expect(await executeVoiceActions(1, 2, call, turn)).toEqual({ success: true, appointmentId: 10 });
    expect(createVoiceAppointment).not.toHaveBeenCalled();
  });
});
