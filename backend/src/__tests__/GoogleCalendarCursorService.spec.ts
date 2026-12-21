jest.mock("../database", () => ({ __esModule: true, default: { transaction: jest.fn() } }));
jest.mock("../models/UserSchedule", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../models/UserGoogleCalendarIntegration", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../models/GoogleCalendarScheduleCursor", () => ({ __esModule: true, default: { findOne: jest.fn(), create: jest.fn(), update: jest.fn() } }));
import sequelize from "../database";
import UserSchedule from "../models/UserSchedule";
import Integration from "../models/UserGoogleCalendarIntegration";
import Cursor from "../models/GoogleCalendarScheduleCursor";
import { advanceCalendarCursor, readCalendarCursor, applyCalendarBatch } from "../services/AppointmentServices/GoogleCalendarCursorService";

describe("Google Calendar cursor CAS", () => {
  const tx: any = { LOCK: { UPDATE: "UPDATE" } };
  const snapshot = { companyId: 7, scheduleId: 8, integrationId: 9, calendarId: "primary", cursorId: 11, revision: 2, syncToken: "previous" };
  beforeEach(() => {
    jest.resetAllMocks();
    (sequelize.transaction as jest.Mock).mockImplementation(async fn => fn(tx));
    (UserSchedule.findOne as jest.Mock).mockResolvedValue({ active: true, userGoogleCalendarIntegrationId: 9 });
    (Integration.findOne as jest.Mock).mockResolvedValue({ id: 9, calendarId: "primary" });
  });
  it("uses tenant scoped locks and advances with id and revision", async () => {
    (Cursor.update as jest.Mock).mockResolvedValue([1]);
    expect(await advanceCalendarCursor(snapshot, "next")).toBe(true);
    expect(Integration.findOne).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 9, companyId: 7, active: true }, transaction: tx, lock: "UPDATE" }));
    expect(Cursor.update).toHaveBeenCalledWith(expect.objectContaining({ revision: 3, syncToken: "next" }), expect.objectContaining({ where: expect.objectContaining({ id: 11, companyId: 7, scheduleId: 8, revision: 2 }), transaction: tx }));
  });
  it("rejects stale snapshots, including a deleted and recreated cursor", async () => {
    (Cursor.update as jest.Mock).mockResolvedValue([0]);
    expect(await advanceCalendarCursor(snapshot, "next")).toBe(false);
    (Integration.findOne as jest.Mock).mockResolvedValue({ id: 9, calendarId: "other" });
    expect(await advanceCalendarCursor(snapshot, "next")).toBe(false);
    expect(Cursor.update).toHaveBeenCalledTimes(1);
  });
  it("rechecks a concurrently changed link before cursor operations", async () => {
    (UserSchedule.findOne as jest.Mock).mockResolvedValueOnce({ active: true, userGoogleCalendarIntegrationId: 9 }).mockResolvedValueOnce({ active: true, userGoogleCalendarIntegrationId: 10 });
    await expect(readCalendarCursor(7, 8)).rejects.toMatchObject({ statusCode: 409 });
    expect(Cursor.create).not.toHaveBeenCalled();
  });
  it("starts without copying the legacy shared token", async () => {
    (Cursor.findOne as jest.Mock).mockResolvedValue(null);
    (Cursor.create as jest.Mock).mockResolvedValue({ id: 13, revision: 0, syncToken: null });
    const result = await readCalendarCursor(7, 8);
    expect(Cursor.create).toHaveBeenCalledWith(expect.objectContaining({ companyId: 7, scheduleId: 8, integrationId: 9, syncToken: null }), { transaction: tx });
    expect(result).toMatchObject({ cursorId: 13, revision: 0, syncToken: null });
  });
  it("does not write events when the cursor is stale", async () => {
    (Cursor.findOne as jest.Mock).mockResolvedValue(null);
    const persist = jest.fn();
    expect(await applyCalendarBatch(snapshot, "next", persist)).toBe(false);
    expect(persist).not.toHaveBeenCalled();
    expect(Cursor.update).not.toHaveBeenCalled();
  });
  it("writes events and advances inside the same transaction", async () => {
    (Cursor.findOne as jest.Mock).mockResolvedValue({ id: 11 });
    (Cursor.update as jest.Mock).mockResolvedValue([1]);
    const persist = jest.fn().mockResolvedValue(undefined);
    await expect(applyCalendarBatch(snapshot, "next", persist)).resolves.toBe(true);
    expect(persist).toHaveBeenCalledWith(tx);
    expect(Cursor.update).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ transaction: tx }));
    expect(persist.mock.invocationCallOrder[0]).toBeLessThan((Cursor.update as jest.Mock).mock.invocationCallOrder[0]);
  });
  it("propagates a persistence error without advancing the cursor", async () => {
    (Cursor.findOne as jest.Mock).mockResolvedValue({ id: 11 });
    const persist = jest.fn().mockRejectedValue(new Error("ambiguous event"));
    await expect(applyCalendarBatch(snapshot, "next", persist)).rejects.toThrow("ambiguous event");
    expect(Cursor.update).not.toHaveBeenCalled();
  });
  it("rejects an unexpected concurrent cursor update so the transaction rolls back", async () => {
    (Cursor.findOne as jest.Mock).mockResolvedValue({ id: 11 });
    (Cursor.update as jest.Mock).mockResolvedValue([0]);
    await expect(applyCalendarBatch(snapshot, "next", jest.fn().mockResolvedValue(undefined))).rejects.toMatchObject({ statusCode: 409 });
  });
});
