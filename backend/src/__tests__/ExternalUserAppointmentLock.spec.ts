jest.mock("../database", () => ({ __esModule: true, default: { transaction: jest.fn() } }));
jest.mock("../models/User", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../models/UserSchedule", () => ({ __esModule: true, default: { findOne: jest.fn(), create: jest.fn() } }));
jest.mock("../models/Appointment", () => ({ __esModule: true, default: { findOne: jest.fn(), create: jest.fn() } }));
jest.mock("../models/Queue", () => ({ __esModule: true, default: {} }));
jest.mock("../models/UserQueue", () => ({ __esModule: true, default: {} }));
jest.mock("../models/Servico", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../models/UserService", () => ({ __esModule: true, default: {} }));
jest.mock("../models/CrmClient", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../models/Contact", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../services/ExternalWebhook/triggerExternalWebhook", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../services/AppointmentServices/LockAndCheckAppointmentSlot", () => ({ lockAndCheckAppointmentSlot: jest.fn() }));

import sequelize from "../database";
import User from "../models/User";
import UserSchedule from "../models/UserSchedule";
import Appointment from "../models/Appointment";
import Servico from "../models/Servico";
import triggerExternalWebhook from "../services/ExternalWebhook/triggerExternalWebhook";
import { lockAndCheckAppointmentSlot } from "../services/AppointmentServices/LockAndCheckAppointmentSlot";
import { createAppointment, updateAppointment, updateAppointmentStatus } from "../controllers/api/ExternalUserController";

describe("external user appointment locking", () => {
  const tx: any = { LOCK: { UPDATE: "UPDATE" } };
  const req = (body: any = {}): any => ({ externalAuth: { companyId: 7, apiKeyId: 1 }, params: { id: "5", appointmentId: "9" }, body });
  const res = (): any => { const r: any = {}; r.status = jest.fn().mockReturnValue(r); r.json = jest.fn().mockReturnValue(r); return r; };
  beforeEach(() => {
    jest.clearAllMocks();
    (sequelize.transaction as jest.Mock).mockImplementation(async cb => cb(tx));
    (User.findOne as jest.Mock).mockResolvedValue({ id: 5, name: "Profissional" });
    (UserSchedule.findOne as jest.Mock).mockResolvedValue({ id: 8, active: true });
    (lockAndCheckAppointmentSlot as jest.Mock).mockResolvedValue(undefined);
  });

  it("checks tenant-scoped references and slot before insertion and notifies after transaction", async () => {
    const appt = { id: 9, title: "Consulta", startDatetime: new Date(), status: "scheduled", reload: jest.fn() };
    (Servico.findOne as jest.Mock).mockResolvedValue({ id: 4 });
    (Appointment.create as jest.Mock).mockResolvedValue(appt);
    const order: string[] = [];
    (sequelize.transaction as jest.Mock).mockImplementation(async cb => { order.push("start"); const result = await cb(tx); order.push("commit"); return result; });
    (triggerExternalWebhook as jest.Mock).mockImplementation(async () => { order.push("webhook"); });
    await createAppointment(req({ startDatetime: "2026-11-05T12:00:00Z", durationMinutes: 30, serviceId: 4 }), res());
    expect(Servico.findOne).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 4, companyId: 7 }, transaction: tx }));
    expect(lockAndCheckAppointmentSlot).toHaveBeenCalledWith(expect.objectContaining({ companyId: 7, scheduleId: 8, transaction: tx }));
    expect(Appointment.create).toHaveBeenCalledWith(expect.objectContaining({ companyId: 7, scheduleId: 8 }), { transaction: tx });
    expect(order).toEqual(["start", "commit", "webhook"]);
  });

  it("checks conflicts for a reactivation and avoids update and webhook on failure", async () => {
    const appt = { id: 9, status: "cancelled", startDatetime: new Date(), durationMinutes: 30, update: jest.fn() };
    (Appointment.findOne as jest.Mock).mockResolvedValue(appt);
    (lockAndCheckAppointmentSlot as jest.Mock).mockRejectedValue({ statusCode: 409 });
    await expect(updateAppointmentStatus(req({ status: "scheduled" }), res())).rejects.toMatchObject({ statusCode: 409 });
    expect(lockAndCheckAppointmentSlot).toHaveBeenCalledWith(expect.objectContaining({ companyId: 7, excludeAppointmentId: 9, transaction: tx }));
    expect(appt.update).not.toHaveBeenCalled();
    expect(triggerExternalWebhook).not.toHaveBeenCalled();
  });

  it("rejects a foreign tenant reference before writing an update", async () => {
    const appt = { id: 9, status: "scheduled", update: jest.fn() };
    (Appointment.findOne as jest.Mock).mockResolvedValue(appt);
    (Servico.findOne as jest.Mock).mockResolvedValue(null);
    await expect(updateAppointment(req({ serviceId: 42 }), res())).rejects.toMatchObject({ statusCode: 404 });
    expect(Servico.findOne).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 42, companyId: 7 } }));
    expect(appt.update).not.toHaveBeenCalled();
  });
});
