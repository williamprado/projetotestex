jest.mock("../database", () => ({ __esModule: true, default: { transaction: jest.fn() } }));
jest.mock("../models/Appointment", () => ({ __esModule: true, default: { create: jest.fn() } }));
jest.mock("../models/UserSchedule", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../models/User", () => ({ __esModule: true, default: {} }));
jest.mock("../models/UserGoogleCalendarIntegration", () => ({ __esModule: true, default: {} }));
jest.mock("../helpers/googleCalendarClient", () => ({ createGoogleCalendarEvent: jest.fn() }));
jest.mock("../services/AiExternalAgentServices/AiExternalNotificationService", () => ({ notifyAiExternalGroup: jest.fn().mockResolvedValue(undefined) }));
jest.mock("../services/FlowBuilderService/FlowTriggerPayloads", () => ({ dispatchAppointmentFlowTrigger: jest.fn() }));
jest.mock("../services/AppointmentServices/LockAndCheckAppointmentSlot", () => ({ lockAndCheckAppointmentSlot: jest.fn() }));

import sequelize from "../database";
import Appointment from "../models/Appointment";
import UserSchedule from "../models/UserSchedule";
import { lockAndCheckAppointmentSlot } from "../services/AppointmentServices/LockAndCheckAppointmentSlot";
import CreateAppointmentService from "../services/AppointmentServices/CreateAppointmentService";

describe("CreateAppointmentService concurrency coordination", () => {
  const transaction: any = { afterCommit: jest.fn() };
  const base = { title: "Consulta", startDatetime: "2026-11-05T12:00:00Z", durationMinutes: 30, scheduleId: 8, companyId: 7 };
  beforeEach(() => {
    jest.clearAllMocks();
    (sequelize.transaction as jest.Mock).mockImplementation(async fn => fn(transaction));
    (UserSchedule.findOne as jest.Mock).mockResolvedValue({ active: true, user: null });
    (Appointment.create as jest.Mock).mockResolvedValue({ id: 9, source: null });
    (lockAndCheckAppointmentSlot as jest.Mock).mockResolvedValue(undefined);
  });

  it("checks the slot and writes in the same transaction before registering effects", async () => {
    await CreateAppointmentService(base);
    expect(sequelize.transaction).toHaveBeenCalledTimes(1);
    expect(lockAndCheckAppointmentSlot).toHaveBeenCalledWith(expect.objectContaining({ companyId: 7, scheduleId: 8, transaction }));
    expect(Appointment.create).toHaveBeenCalledWith(expect.any(Object), { transaction });
    expect((lockAndCheckAppointmentSlot as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan((Appointment.create as jest.Mock).mock.invocationCallOrder[0]);
    expect(transaction.afterCommit).toHaveBeenCalledTimes(1);
  });

  it("reuses a supplied transaction and does not insert when slot checking fails", async () => {
    (lockAndCheckAppointmentSlot as jest.Mock).mockRejectedValue({ statusCode: 409 });
    await expect(CreateAppointmentService({ ...base, transaction })).rejects.toMatchObject({ statusCode: 409 });
    expect(sequelize.transaction).not.toHaveBeenCalled();
    expect(Appointment.create).not.toHaveBeenCalled();
    expect(transaction.afterCommit).not.toHaveBeenCalled();
  });

  it("preserves overlap behavior for imported and cancelled entries", async () => {
    await CreateAppointmentService({ ...base, skipAvailabilityValidation: true });
    await CreateAppointmentService({ ...base, status: "cancelled" });
    expect(sequelize.transaction).not.toHaveBeenCalled();
    expect(lockAndCheckAppointmentSlot).not.toHaveBeenCalled();
    expect(Appointment.create).toHaveBeenCalledTimes(2);
  });
});
