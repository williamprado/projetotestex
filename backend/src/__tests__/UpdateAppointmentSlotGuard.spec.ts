jest.mock("../database", () => ({ __esModule: true, default: { transaction: jest.fn(async callback => callback({ LOCK: { UPDATE: "UPDATE" } })) } }));
jest.mock("../models/Appointment", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../models/UserSchedule", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../models/User", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../models/UserGoogleCalendarIntegration", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../helpers/googleCalendarClient", () => ({ updateGoogleCalendarEvent: jest.fn() }));
jest.mock("../services/AiExternalAgentServices/AiExternalNotificationService", () => ({ notifyAiExternalGroup: jest.fn(() => Promise.resolve()) }));
jest.mock("../services/FlowBuilderService/FlowTriggerPayloads", () => ({ dispatchAppointmentFlowTrigger: jest.fn() }));
jest.mock("../services/AppointmentServices/LockAndCheckAppointmentSlot", () => ({ lockAndCheckAppointmentSlot: jest.fn() }));

import Appointment from "../models/Appointment";
import UserSchedule from "../models/UserSchedule";
import { lockAndCheckAppointmentSlot } from "../services/AppointmentServices/LockAndCheckAppointmentSlot";
import { dispatchAppointmentFlowTrigger } from "../services/FlowBuilderService/FlowTriggerPayloads";
import UpdateAppointmentService from "../services/AppointmentServices/UpdateAppointmentService";

describe("update appointment slot guard", () => {
  const transaction = expect.objectContaining({ LOCK: { UPDATE: "UPDATE" } });
  let appointment: any;
  beforeEach(() => {
    jest.clearAllMocks();
    appointment = { id: 3, scheduleId: 8, status: "cancelled", startDatetime: new Date("2026-11-05T12:00:00Z"), durationMinutes: 30,
      update: jest.fn(async function (this: any, values: any) { Object.assign(this, values); }) };
    (Appointment.findOne as jest.Mock).mockResolvedValueOnce({ id: 3, scheduleId: 8 }).mockImplementation(async () => appointment);
    (UserSchedule.findOne as jest.Mock).mockResolvedValue({ id: 8, active: true });
    (lockAndCheckAppointmentSlot as jest.Mock).mockResolvedValue(undefined);
  });

  it("checks a reactivation under the tenant schedule lock before updating", async () => {
    await UpdateAppointmentService({ id: 3, companyId: 7, status: "scheduled" });
    expect(UserSchedule.findOne).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 8, companyId: 7 }, transaction, lock: "UPDATE" }));
    expect(lockAndCheckAppointmentSlot).toHaveBeenCalledWith(expect.objectContaining({ companyId: 7, scheduleId: 8, excludeAppointmentId: 3, transaction }));
    expect(appointment.update).toHaveBeenCalledWith(expect.objectContaining({ status: "scheduled" }), { transaction });
    expect(dispatchAppointmentFlowTrigger).toHaveBeenCalled();
  });

  it("does not update or send effects when reactivation conflicts", async () => {
    (lockAndCheckAppointmentSlot as jest.Mock).mockRejectedValue({ statusCode: 409 });
    await expect(UpdateAppointmentService({ id: 3, companyId: 7, status: "scheduled" })).rejects.toMatchObject({ statusCode: 409 });
    expect(appointment.update).not.toHaveBeenCalled();
    expect(dispatchAppointmentFlowTrigger).not.toHaveBeenCalled();
  });

  it("allows cancellation without requiring an available slot", async () => {
    appointment.status = "scheduled";
    await UpdateAppointmentService({ id: 3, companyId: 7, status: "cancelled" });
    expect(lockAndCheckAppointmentSlot).not.toHaveBeenCalled();
    expect(appointment.update).toHaveBeenCalled();
  });
});
