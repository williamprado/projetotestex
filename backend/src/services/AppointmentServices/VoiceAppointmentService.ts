import { Op, Transaction } from "sequelize";
import AppError from "../../errors/AppError";
import sequelize from "../../database";
import Appointment from "../../models/Appointment";
import FindVoiceAgentService from "../VoiceAgentService/FindVoiceAgentService";
import SipCallLog from "../../models/SipCallLog";
import UserSchedule from "../../models/UserSchedule";
import User from "../../models/User";
import Contact from "../../models/Contact";
import CreateAppointmentService from "./CreateAppointmentService";
import UpdateAppointmentService from "./UpdateAppointmentService";
import { lockAndCheckAppointmentSlot } from "./LockAndCheckAppointmentSlot";
import { assertVoiceActionNotCancelled } from "../VoiceAgentService/AssertVoiceActionNotCancelled";

export interface VoiceAppointmentInput {
  title: string; description?: string; startDatetime: string; durationMinutes: number;
  scheduleId: number; voiceAgentId: number; voiceCallId?: number; idempotencyKey: string;
  contactId?: number; leadName?: string; leadPhone?: string; operationalNote?: string;
}

export const assertScheduleAccess = async (companyId: number, userId: number, profile: string, scheduleId: number, transaction?: Transaction) => {
  const schedule = await UserSchedule.findOne({ where: { id: scheduleId, companyId }, include: ["admin", "super"].includes(profile) ? [] : [{ model: User, as: "users", where: { id: userId }, required: true }], transaction, lock: transaction ? transaction.LOCK.UPDATE : undefined });
  if (!schedule) throw new AppError("Agenda não encontrada ou sem permissão", 404);
  return schedule;
};

const assertReferences = async (companyId: number, agentId: number, callId?: number) => {
  const agent = await FindVoiceAgentService(companyId, agentId);
  if (!agent) throw new AppError("Agente de voz não encontrado", 404);
  if (callId) {
    const call = await SipCallLog.findOne({ where: { id: callId, companyId } });
    if (!call) throw new AppError("Chamada não encontrada", 404);
  }
};

const assertContact = async (companyId: number, contactId?: number) => {
  if (contactId != null && (!Number.isSafeInteger(Number(contactId)) || Number(contactId) <= 0 || !await Contact.findOne({ where: { id: Number(contactId), companyId } }))) throw new AppError("Contato não encontrado nesta empresa.", 404);
};

const findConflict = async (companyId: number, scheduleId: number, start: Date, duration: number, excludeId?: number) => {
  const windowStart = new Date(start.getTime() - 24 * 60 * 60 * 1000);
  const windowEnd = new Date(start.getTime() + (duration + 24 * 60) * 60000);
  const candidates = await Appointment.findAll({ where: { companyId, scheduleId, status: { [Op.notIn]: ["cancelled"] }, startDatetime: { [Op.between]: [windowStart.getTime(), windowEnd.getTime()] }, ...(excludeId ? { id: { [Op.ne]: excludeId } } : {}) } });
  const end = start.getTime() + duration * 60000;
  return candidates.find(item => new Date(item.startDatetime).getTime() < end && new Date(item.startDatetime).getTime() + item.durationMinutes * 60000 > start.getTime());
};

export const checkVoiceAvailability = async (companyId: number, userId: number, profile: string, input: any) => {
  const start = new Date(input.startDatetime);
  const duration = Number(input.durationMinutes);
  const scheduleId = Number(input.scheduleId);
  if (!Number.isSafeInteger(scheduleId) || scheduleId <= 0 || !Number.isFinite(start.getTime()) || !Number.isInteger(duration) || duration < 1 || duration > 1440) throw new AppError("Informe agenda, data e duração válida (1 a 1440 minutos).", 400);
  await assertScheduleAccess(companyId, userId, profile, scheduleId);
  const excludeId = input.excludeId ? Number(input.excludeId) : undefined;
  if (excludeId !== undefined && (!Number.isSafeInteger(excludeId) || excludeId <= 0)) throw new AppError("Compromisso inválido.", 400);
  if (excludeId && !await Appointment.findOne({ where: { id: excludeId, companyId, scheduleId, source: "voice_agent" } })) throw new AppError("Compromisso não encontrado nesta agenda.", 404);
  return { available: !await findConflict(companyId, scheduleId, start, duration, excludeId) };
};

export const createVoiceAppointment = async (companyId: number, userId: number, profile: string, data: VoiceAppointmentInput, signal?: AbortSignal) => {
  assertVoiceActionNotCancelled(signal);
  if (!Number.isInteger(Number(data.durationMinutes)) || Number(data.durationMinutes) < 1 || Number(data.durationMinutes) > 1440) throw new AppError("Duração inválida (1 a 1440 minutos).", 400);
  if (!data.idempotencyKey || data.idempotencyKey.length > 120) throw new AppError("Chave de idempotência obrigatória", 400);
  await assertReferences(companyId, data.voiceAgentId, data.voiceCallId);
  await assertContact(companyId, data.contactId);
  return sequelize.transaction(async transaction => {
    await assertScheduleAccess(companyId, userId, profile, data.scheduleId, transaction);
    const existing = await Appointment.findOne({ where: { companyId, source: "voice_agent", idempotencyKey: data.idempotencyKey }, transaction });
    if (existing) return existing;
    const start = new Date(data.startDatetime);
    if (Number.isNaN(start.getTime())) throw new AppError("Data/hora inválida", 400);
    await lockAndCheckAppointmentSlot({ companyId, scheduleId: data.scheduleId, startDatetime: start, durationMinutes: Number(data.durationMinutes), transaction });
    assertVoiceActionNotCancelled(signal);
    return CreateAppointmentService({
      ...data,
      companyId,
      createdByUserId: userId,
      source: "voice_agent",
      signal,
      transaction
    });
  });
};

export const updateVoiceAppointment = async (companyId: number, userId: number, profile: string, id: number, data: any) => {
  const appointment = await Appointment.findOne({ where: { id, companyId, source: "voice_agent" } });
  if (!appointment) throw new AppError("Compromisso de voz não encontrado", 404);
  await assertContact(companyId, data.contactId);
  if (data.scheduleId !== undefined && Number(data.scheduleId) !== appointment.scheduleId) throw new AppError("Para outra agenda, cancele e crie um novo compromisso.", 400);
  await assertScheduleAccess(companyId, userId, profile, appointment.scheduleId);
  const start = new Date(data.startDatetime !== undefined ? data.startDatetime : appointment.startDatetime); const duration = Number(data.durationMinutes !== undefined ? data.durationMinutes : appointment.durationMinutes);
  if (!Number.isFinite(start.getTime()) || !Number.isInteger(duration) || duration < 1 || duration > 1440) throw new AppError("Data ou duração inválida.", 400);
  if (data.status !== "cancelled" && await findConflict(companyId, appointment.scheduleId, start, duration, appointment.id)) throw new AppError("Horário indisponível: existe outro compromisso", 409);
  const allowed = ["title", "description", "startDatetime", "durationMinutes", "status", "contactId", "leadName", "leadPhone", "operationalNote"];
  const safe = allowed.reduce((result: any, key) => { if (data[key] !== undefined) result[key] = data[key]; return result; }, {});
  return UpdateAppointmentService({ ...safe, id, companyId });
};
