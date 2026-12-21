jest.mock("../database", () => ({ __esModule: true, default: { query: jest.fn() } }));
jest.mock("../models/UserSchedule", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
import sequelize from "../database";
import UserSchedule from "../models/UserSchedule";
import { lockAndCheckAppointmentSlot } from "../services/AppointmentServices/LockAndCheckAppointmentSlot";

describe("lockAndCheckAppointmentSlot", () => {
  const transaction: any = { LOCK: { UPDATE: "UPDATE" } };
  const input = { companyId: 7, scheduleId: 8, startDatetime: "2026-11-05T12:00:00Z", durationMinutes: 30, transaction };
  beforeEach(() => { jest.clearAllMocks(); (UserSchedule.findOne as jest.Mock).mockResolvedValue({ active: true }); (sequelize.query as jest.Mock).mockResolvedValue([]); });

  it("locks the tenant schedule and checks half-open intervals within the same transaction", async () => {
    await lockAndCheckAppointmentSlot(input);
    expect(UserSchedule.findOne).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId: 7, id: 8 }, transaction, lock: "UPDATE" }));
    const [sql, options] = (sequelize.query as jest.Mock).mock.calls[0];
    expect(sql).toContain("start_datetime < :end");
    expect(sql).toContain("INTERVAL '1 minute') > :start");
    expect(options.transaction).toBe(transaction);
    expect(options.replacements).toEqual(expect.objectContaining({ companyId: 7, scheduleId: 8, start: new Date("2026-11-05T12:00:00Z"), end: new Date("2026-11-05T12:30:00Z") }));
  });

  it("rejects conflicts and supports excluding the appointment being updated", async () => {
    (sequelize.query as jest.Mock).mockResolvedValue([{ id: 2 }]);
    await expect(lockAndCheckAppointmentSlot({ ...input, excludeAppointmentId: 9 })).rejects.toMatchObject({ statusCode: 409 });
    expect((sequelize.query as jest.Mock).mock.calls[0][0]).toContain("id <> :excludeAppointmentId");
  });

  it("rejects invalid input or inaccessible schedules without querying appointments", async () => {
    await expect(lockAndCheckAppointmentSlot({ ...input, durationMinutes: 0 })).rejects.toMatchObject({ statusCode: 400 });
    (UserSchedule.findOne as jest.Mock).mockResolvedValue(null);
    await expect(lockAndCheckAppointmentSlot(input)).rejects.toMatchObject({ statusCode: 404 });
    expect(sequelize.query).not.toHaveBeenCalled();
  });
});
