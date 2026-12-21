import { Op } from "sequelize";
import AiExternalAppointment from "../../models/AiExternalAppointment";
import AiExternalReminder from "../../models/AiExternalReminder";
import Appointment from "../../models/Appointment";
import UserSchedule from "../../models/UserSchedule";
import CreateAppointmentService from "../AppointmentServices/CreateAppointmentService";
import DeleteAppointmentService from "../AppointmentServices/DeleteAppointmentService";
import GetOrCreateExternalAgentConfigService from "../AiExternalAgentServices/GetOrCreateExternalAgentConfigService";
import { notifyAiExternalGroup } from "../AiExternalAgentServices/AiExternalNotificationService";
import {
  buildReminderPayload,
  createReminder,
  getReminderSettings
} from "../AiExternalReminderServices/AiExternalReminderServices";
import logger from "../../utils/logger";

interface Request {
  companyId: number;
  userId?: number;
}

const normalizePhone = (value?: string | null): string =>
  String(value || "").replace(/\D/g, "");

const normalizeText = (value?: string | null): string =>
  String(value || "").trim().toLowerCase();

const buildDuplicateKey = (appointment: AiExternalAppointment): string => {
  const start = appointment.startDatetime
    ? new Date(appointment.startDatetime).getTime()
    : 0;
  const leadRef =
    normalizePhone(appointment.leadPhone) ||
    normalizeText(appointment.leadEmail) ||
    normalizeText(appointment.leadName);

  return [
    appointment.scheduleId || "schedule",
    start,
    normalizeText(appointment.title),
    leadRef || "lead"
  ].join("|");
};

const findExistingAppointment = async (
  aiAppointment: AiExternalAppointment,
  companyId: number
): Promise<Appointment | null> => {
  if (!aiAppointment.startDatetime || !aiAppointment.scheduleId) return null;

  const where: any = {
    companyId,
    scheduleId: aiAppointment.scheduleId,
    startDatetime: new Date(aiAppointment.startDatetime)
  };

  const phone = normalizePhone(aiAppointment.leadPhone);
  if (phone) {
    where.leadPhone = { [Op.like]: `%${phone}%` };
  } else if (aiAppointment.leadName) {
    where.leadName = aiAppointment.leadName;
  } else {
    where.title = aiAppointment.title;
  }

  return Appointment.findOne({ where });
};

const ensureOwnedActiveSchedule = async (
  aiAppointment: AiExternalAppointment,
  companyId: number
): Promise<boolean> => {
  const scheduleId = aiAppointment.scheduleId;
  const metadata = aiAppointment.metadata || {};

  const blockSync = async (reason: string) => {
    const previousBlock = (metadata as any).syncBlocked || {};
    const sameBlock =
      previousBlock.reason === reason &&
      Number(previousBlock.scheduleId || 0) === Number(scheduleId || 0);

    if (!sameBlock) {
      await aiAppointment.update({
        metadata: {
          ...metadata,
          syncBlocked: {
            reason,
            scheduleId: scheduleId || null,
            blockedAt: new Date().toISOString()
          }
        }
      });

      logger.warn(
        `[AI External Appointments] Sincronizacao bloqueada para agendamento IA ${aiAppointment.id}: ${reason}`
      );
    }
  };

  if (!scheduleId) {
    await blockSync("missing_schedule_id");
    return false;
  }

  const schedule = await UserSchedule.findOne({
    where: { id: scheduleId, companyId },
    attributes: ["id", "active"]
  });

  if (!schedule) {
    await blockSync("schedule_not_found_or_cross_tenant");
    return false;
  }

  if (!schedule.active) {
    await blockSync("inactive_schedule");
    return false;
  }

  return true;
};

const ensureCrmAppointment = async ({
  aiAppointment,
  companyId,
  userId
}: {
  aiAppointment: AiExternalAppointment;
  companyId: number;
  userId?: number;
}): Promise<{ appointment: Appointment | null; created: boolean }> => {
  if (aiAppointment.appointmentId) {
    const linkedAppointment = await Appointment.findOne({
      where: { id: aiAppointment.appointmentId, companyId }
    });

    if (linkedAppointment) return { appointment: linkedAppointment, created: false };
  }

  const existingAppointment = await findExistingAppointment(aiAppointment, companyId);
  if (existingAppointment) {
    await aiAppointment.update({ appointmentId: existingAppointment.id });
    return { appointment: existingAppointment, created: false };
  }

  const createdAppointment = await CreateAppointmentService({
    title: aiAppointment.title,
    description: aiAppointment.description,
    startDatetime: aiAppointment.startDatetime,
    durationMinutes: aiAppointment.durationMinutes || 60,
    status: aiAppointment.status || "scheduled",
    scheduleId: aiAppointment.scheduleId,
    serviceId: aiAppointment.serviceId || undefined,
    contactId: aiAppointment.contactId || undefined,
    companyId,
    clientEmail: aiAppointment.leadEmail || undefined,
    leadName: aiAppointment.leadName || undefined,
    leadPhone: aiAppointment.leadPhone || undefined,
    participantEmails: aiAppointment.leadEmail ? [aiAppointment.leadEmail] : undefined,
    operationalNote: "Sincronizado automaticamente pelo Agente IA",
    createdByUserId: aiAppointment.createdByUserId || userId,
    skipAiExternalGroupNotification: true,
    skipAvailabilityValidation: true
  });

  await aiAppointment.update({
    appointmentId: createdAppointment.id,
    metadata: {
      ...(aiAppointment.metadata || {}),
      syncedFromAiPanel: true,
      syncedAt: new Date().toISOString()
    }
  });

  return { appointment: createdAppointment, created: true };
};

const ensureAutomaticReminder = async ({
  aiAppointment,
  companyId,
  userId
}: {
  aiAppointment: AiExternalAppointment;
  companyId: number;
  userId?: number;
}): Promise<void> => {
  if (!aiAppointment.startDatetime) return;

  const existingReminder = await AiExternalReminder.findOne({
    where: {
      companyId,
      aiAppointmentId: aiAppointment.id,
      status: { [Op.ne]: "cancelled" }
    }
  });

  if (existingReminder) return;

  const config = await GetOrCreateExternalAgentConfigService({ companyId, userId });
  const settings = getReminderSettings(config.metadata);
  if (!settings.enabled) return;

  const startDatetime = new Date(aiAppointment.startDatetime);
  const scheduledAt = new Date(
    startDatetime.getTime() - settings.hoursBefore * 60 * 60 * 1000
  );
  const safeScheduledAt =
    scheduledAt.getTime() > Date.now() ? scheduledAt : new Date();
  const interactivePayload = buildReminderPayload({
    settings,
    leadName: aiAppointment.leadName,
    leadPhone: aiAppointment.leadPhone,
    appointmentDate: startDatetime
  });

  await createReminder({
    companyId,
    userId,
    aiAppointmentId: aiAppointment.id,
    contactId: aiAppointment.contactId || undefined,
    ticketId: aiAppointment.ticketId || undefined,
    leadName: aiAppointment.leadName || undefined,
    leadPhone: aiAppointment.leadPhone || undefined,
    message: interactivePayload.text,
    scheduledAt: safeScheduledAt,
    n8nSessionId: aiAppointment.n8nSessionId || undefined,
    metadata: {
      automatic: true,
      appointmentId: aiAppointment.appointmentId,
      aiAppointmentId: aiAppointment.id,
      hoursBefore: settings.hoursBefore,
      interactivePayload
    }
  });
};

const removeDuplicateAiAppointment = async ({
  duplicate,
  keepAppointmentId,
  companyId
}: {
  duplicate: AiExternalAppointment;
  keepAppointmentId?: number | null;
  companyId: number;
}): Promise<void> => {
  const duplicateAppointmentId = duplicate.appointmentId;

  await duplicate.destroy();

  if (duplicateAppointmentId && duplicateAppointmentId !== keepAppointmentId) {
    await DeleteAppointmentService(duplicateAppointmentId, companyId).catch(error => {
      logger.warn(
        `[AI External Appointments] Nao foi possivel excluir compromisso duplicado ${duplicateAppointmentId}: ${error?.message || error}`
      );
    });
  }
};

const SyncAiExternalAppointmentsService = async ({
  companyId,
  userId
}: Request): Promise<void> => {
  const aiAppointments = await AiExternalAppointment.findAll({
    where: { companyId },
    order: [["id", "ASC"]]
  });

  const groups = new Map<string, AiExternalAppointment[]>();

  for (const aiAppointment of aiAppointments) {
    const key = buildDuplicateKey(aiAppointment);
    const current = groups.get(key) || [];
    current.push(aiAppointment);
    groups.set(key, current);
  }

  for (const group of groups.values()) {
    const sorted = [...group].sort((a, b) => {
      if (a.appointmentId && !b.appointmentId) return -1;
      if (!a.appointmentId && b.appointmentId) return 1;
      return a.id - b.id;
    });

    const keeper = sorted[0];

    try {
      const hasValidSchedule = await ensureOwnedActiveSchedule(keeper, companyId);
      if (!hasValidSchedule) continue;

      const syncResult = await ensureCrmAppointment({ aiAppointment: keeper, companyId, userId });
      await keeper.reload();
      const hasAppointmentJourney = Array.isArray((keeper.metadata || {}).journeyEvents) &&
        (keeper.metadata || {}).journeyEvents.some((event: any) => event?.type === "appointment_created");
      if (!hasAppointmentJourney) {
        const { registerAiAppointmentCreatedJourney } = await import("../AiExternalAgentServices/AiExternalJourneyService");
        await registerAiAppointmentCreatedJourney({
          aiAppointment: keeper,
          metadata: (await GetOrCreateExternalAgentConfigService({ companyId, userId })).metadata
        }).catch(() => undefined);
        await keeper.reload();
      }
      await ensureAutomaticReminder({ aiAppointment: keeper, companyId, userId });

      if (
        syncResult.created &&
        !(keeper.metadata || {}).appointmentCreatedGroupNotifiedAt
      ) {
        const groupNotified = await notifyAiExternalGroup({
          companyId,
          eventType: "appointmentCreated",
          appointment: syncResult.appointment,
          aiAppointment: keeper
        });

        if (groupNotified) {
          await keeper.update({
            metadata: {
              ...(keeper.metadata || {}),
              appointmentCreatedGroupNotifiedAt: new Date().toISOString()
            }
          });
        }
      }
    } catch (error) {
      logger.warn(
        `[AI External Appointments] Falha ao sincronizar agendamento IA ${keeper.id}: ${error?.message || error}`
      );
      continue;
    }

    for (const duplicate of sorted.slice(1)) {
      await removeDuplicateAiAppointment({
        duplicate,
        keepAppointmentId: keeper.appointmentId,
        companyId
      });
    }
  }
};

export default SyncAiExternalAppointmentsService;
