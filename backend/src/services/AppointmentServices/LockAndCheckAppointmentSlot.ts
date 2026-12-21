import { QueryTypes, Transaction } from "sequelize";
import sequelize from "../../database";
import AppError from "../../errors/AppError";
import UserSchedule from "../../models/UserSchedule";

interface SlotInput {
  companyId: number;
  scheduleId: number;
  startDatetime: Date | string;
  durationMinutes: number;
  excludeAppointmentId?: number;
  transaction: Transaction;
}

/**
 * Locks the tenant's schedule until transaction completion, then checks overlap
 * using half-open intervals [start, end). This does not authorize a principal,
 * validate work hours, create a booking or serialize writers that do not use
 * the same lock. The caller must perform those steps in the same transaction.
 */
export const lockAndCheckAppointmentSlot = async (input: SlotInput): Promise<void> => {
  const { companyId, scheduleId, transaction, excludeAppointmentId } = input;
  const start = new Date(input.startDatetime);
  const duration = Number(input.durationMinutes);
  if (!transaction || !Number.isSafeInteger(companyId) || companyId < 1 ||
      !Number.isSafeInteger(scheduleId) || scheduleId < 1 || !Number.isFinite(start.getTime()) ||
      !Number.isSafeInteger(duration) || duration < 1 || !Number.isFinite(start.getTime() + duration * 60000) ||
      (excludeAppointmentId !== undefined && (!Number.isSafeInteger(excludeAppointmentId) || excludeAppointmentId < 1))) {
    throw new AppError("Dados inválidos para verificar a disponibilidade.", 400);
  }

  const schedule = await UserSchedule.findOne({
    where: { id: scheduleId, companyId },
    attributes: ["id", "active"],
    transaction,
    lock: transaction.LOCK.UPDATE
  });
  if (!schedule) throw new AppError("Agenda não encontrada nesta empresa.", 404);
  if (!schedule.active) throw new AppError("Esta agenda não está ativa.", 400);

  const end = new Date(start.getTime() + duration * 60000);
  if (!Number.isFinite(end.getTime())) throw new AppError("Dados inválidos para verificar a disponibilidade.", 400);
  const conflicts = await sequelize.query<{ id: number }>(
    `SELECT id FROM appointments
     WHERE company_id = :companyId AND schedule_id = :scheduleId
       AND status IS DISTINCT FROM 'cancelled'
       AND start_datetime < :end
       AND start_datetime + (duration_minutes * INTERVAL '1 minute') > :start
       ${excludeAppointmentId === undefined ? "" : "AND id <> :excludeAppointmentId"}
     LIMIT 1`,
    { replacements: { companyId, scheduleId, start, end, excludeAppointmentId }, transaction, type: QueryTypes.SELECT }
  );
  if (conflicts.length) throw new AppError("Horário indisponível: existe outro compromisso.", 409);
};

export default lockAndCheckAppointmentSlot;
