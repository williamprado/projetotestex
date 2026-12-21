import { Transaction } from "sequelize";
import sequelize from "../../database";
import AppError from "../../errors/AppError";
import UserSchedule from "../../models/UserSchedule";
import UserGoogleCalendarIntegration from "../../models/UserGoogleCalendarIntegration";
import GoogleCalendarScheduleCursor from "../../models/GoogleCalendarScheduleCursor";

export interface CalendarCursorSnapshot {
  companyId: number; scheduleId: number; integrationId: number;
  calendarId: string; cursorId: number; revision: number; syncToken: string | null;
}

// Lock integration before schedule, then recheck the link. A concurrent link
// or integration change invalidates the cursor transactionally. Remote calls
// must never run while these locks are held.
const lockIdentity = async (companyId: number, scheduleId: number, transaction: Transaction) => {
  if (!Number.isSafeInteger(companyId) || companyId < 1 || !Number.isSafeInteger(scheduleId) || scheduleId < 1)
    throw new AppError("Empresa ou agenda inválida.", 400);
  const initial = await UserSchedule.findOne({ where: { id: scheduleId, companyId }, transaction });
  if (!initial || !initial.active || !initial.userGoogleCalendarIntegrationId) throw new AppError("Agenda sem integração Google ativa.", 404);
  const integration = await UserGoogleCalendarIntegration.findOne({ where: { id: initial.userGoogleCalendarIntegrationId, companyId, active: true }, transaction, lock: transaction.LOCK.UPDATE });
  if (!integration) throw new AppError("Integração Google não encontrada nesta empresa.", 404);
  const schedule = await UserSchedule.findOne({ where: { id: scheduleId, companyId }, transaction, lock: transaction.LOCK.UPDATE });
  if (!schedule || !schedule.active || schedule.userGoogleCalendarIntegrationId !== integration.id)
    throw new AppError("O vínculo da agenda foi alterado. Tente novamente.", 409);
  return { integrationId: integration.id, calendarId: integration.calendarId || "primary" };
};

/** Obtain a snapshot before calling Google. Legacy shared syncToken is never copied. */
export const readCalendarCursor = async (companyId: number, scheduleId: number): Promise<CalendarCursorSnapshot> =>
  sequelize.transaction(async transaction => {
    const identity = await lockIdentity(companyId, scheduleId, transaction);
    let cursor = await GoogleCalendarScheduleCursor.findOne({ where: { companyId, scheduleId }, transaction, lock: transaction.LOCK.UPDATE });
    if (cursor && (cursor.integrationId !== identity.integrationId || cursor.calendarId !== identity.calendarId)) {
      await cursor.destroy({ transaction });
      cursor = null;
    }
    if (!cursor) cursor = await GoogleCalendarScheduleCursor.create({ companyId, scheduleId, ...identity, syncToken: null, revision: 0 } as any, { transaction });
    return { companyId, scheduleId, ...identity, cursorId: cursor.id, revision: cursor.revision, syncToken: cursor.syncToken ?? null };
  });

/**
 * Cursor-only CAS foundation; do not wire this to the live synchronizer yet.
 * A successful CAS does not validate or protect previously written events:
 * event persistence, link/identity revalidation and cursor advancement must
 * be integrated atomically before this can prevent stale event writes or loss.
 * Locks may encounter deadlocks/serialization failures with other writers;
 * the database rolls back the transaction and callers must retry the entire
 * operation under a bounded policy, never just the cursor update.
 */
export const advanceCalendarCursor = async (snapshot: CalendarCursorSnapshot, syncToken: string): Promise<boolean> => {
  if (!snapshot || !Number.isSafeInteger(snapshot.cursorId) || snapshot.cursorId < 1 || !Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0 || snapshot.revision >= 2147483647 || typeof syncToken !== "string" || !syncToken.trim() || syncToken.length > 8192)
    throw new AppError("Cursor Google inválido.", 400);
  return sequelize.transaction(async transaction => {
    const identity = await lockIdentity(snapshot.companyId, snapshot.scheduleId, transaction);
    if (identity.integrationId !== snapshot.integrationId || identity.calendarId !== snapshot.calendarId) return false;
    const [updated] = await GoogleCalendarScheduleCursor.update(
      { syncToken, lastSyncAt: new Date(), revision: snapshot.revision + 1 },
      { where: { id: snapshot.cursorId, companyId: snapshot.companyId, scheduleId: snapshot.scheduleId, integrationId: identity.integrationId, calendarId: identity.calendarId, revision: snapshot.revision }, transaction }
    );
    return updated === 1;
  });
};

/**
 * Internal, inactive transaction primitive. The callback may only write to the
 * database using the supplied transaction; it must validate tenant and event
 * identity and must not perform remote calls or side effects. Fetch all pages
 * first and pass only the final sync token. The event adapter and its identity
 * migration are not implemented here, so this must not be wired to production.
 * Existing writers do not all take these locks. PostgreSQL concurrency, relink
 * ABA, stale data and rollback must be validated before activation.
 */
export const applyCalendarBatch = async (snapshot: CalendarCursorSnapshot, syncToken: string, persist: (transaction: Transaction) => Promise<void>): Promise<boolean> => {
  if (!snapshot || !Number.isSafeInteger(snapshot.cursorId) || snapshot.cursorId < 1 || !Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0 || snapshot.revision >= 2147483647 || typeof syncToken !== "string" || !syncToken.trim() || syncToken.length > 8192 || typeof persist !== "function")
    throw new AppError("Lote de sincronização inválido.", 400);
  return sequelize.transaction(async transaction => {
    const identity = await lockIdentity(snapshot.companyId, snapshot.scheduleId, transaction);
    if (identity.integrationId !== snapshot.integrationId || identity.calendarId !== snapshot.calendarId) return false;
    const cursor = await GoogleCalendarScheduleCursor.findOne({ where: { id: snapshot.cursorId, companyId: snapshot.companyId, scheduleId: snapshot.scheduleId, integrationId: identity.integrationId, calendarId: identity.calendarId, revision: snapshot.revision }, transaction, lock: transaction.LOCK.UPDATE });
    if (!cursor) return false;
    await persist(transaction);
    const [updated] = await GoogleCalendarScheduleCursor.update({ syncToken, lastSyncAt: new Date(), revision: snapshot.revision + 1 }, { where: { id: snapshot.cursorId, companyId: snapshot.companyId, scheduleId: snapshot.scheduleId, integrationId: identity.integrationId, calendarId: identity.calendarId, revision: snapshot.revision }, transaction });
    if (updated !== 1) throw new AppError("Cursor alterado durante a sincronização.", 409);
    return true;
  });
};
