import * as Yup from "yup";
import AppError from "../../errors/AppError";
import sequelize from "../../database";
import { lockAndCheckAppointmentSlot } from "./LockAndCheckAppointmentSlot";
import Appointment from "../../models/Appointment";
import UserSchedule from "../../models/UserSchedule";
import User from "../../models/User";
import UserGoogleCalendarIntegration from "../../models/UserGoogleCalendarIntegration";
import { updateGoogleCalendarEvent } from "../../helpers/googleCalendarClient";
import { notifyAiExternalGroup } from "../AiExternalAgentServices/AiExternalNotificationService";
import { dispatchAppointmentFlowTrigger } from "../FlowBuilderService/FlowTriggerPayloads";

interface UpdateAppointmentData {
  id: string | number;
  title?: string;
  description?: string;
  startDatetime?: Date | string;
  durationMinutes?: number;
  status?: string;
  serviceId?: number | null;
  clientId?: number | null;
  contactId?: number | null;
  companyId: number;
  leadName?: string;
  leadPhone?: string;
  participantEmails?: string[];
  meetingLink?: string;
  operationalNote?: string;
  createdByUserId?: number | null;
}

const UpdateAppointmentService = async (
  data: UpdateAppointmentData
): Promise<Appointment> => {
  const schema = Yup.object().shape({
    title: Yup.string().max(200),
    description: Yup.string().nullable(),
    startDatetime: Yup.date(),
    durationMinutes: Yup.number().min(1),
    status: Yup.string().oneOf(["scheduled", "confirmed", "completed", "cancelled", "no_show"]),
    serviceId: Yup.number().nullable(),
    clientId: Yup.number().nullable(),
    contactId: Yup.number().nullable()
  });

  try {
    await schema.validate(data);
  } catch (err: any) {
    throw new AppError(err.message);
  }

  const initialAppointment = await Appointment.findOne({
    where: { id: data.id, companyId: data.companyId }, attributes: ["id", "scheduleId"]
  });

  if (!initialAppointment) {
    throw new AppError("Compromisso não encontrado", 404);
  }

  if (data.createdByUserId) {
    const createdByUser = await User.findOne({
      where: { id: data.createdByUserId, companyId: data.companyId },
      attributes: ["id"]
    });

    if (!createdByUser) {
      throw new AppError("Usuario responsavel nao encontrado nesta empresa", 404);
    }
  }

  const { appointment, previousStatus, oldStartDatetime, oldEndDatetime } = await sequelize.transaction(async transaction => {
  // Serialize changes on the same schedule before reading the current appointment.
  const lockedSchedule = await UserSchedule.findOne({
    where: { id: initialAppointment.scheduleId, companyId: data.companyId },
    transaction, lock: transaction.LOCK.UPDATE
  });
  if (!lockedSchedule) throw new AppError("Agenda não encontrada", 404);
  const appointment = await Appointment.findOne({
    where: { id: data.id, companyId: data.companyId, scheduleId: initialAppointment.scheduleId }, transaction
  });
  if (!appointment) throw new AppError("Compromisso não encontrado", 404);

  const reactivating = appointment.status === "cancelled" && data.status !== undefined && data.status !== "cancelled";
  if (data.startDatetime || data.durationMinutes || reactivating) {
    const schedule = await UserSchedule.findOne({
      where: { id: appointment.scheduleId, companyId: data.companyId },
      include: [{ model: User, as: "user" }], transaction
    });

    if (schedule) {
      const startDatetime = new Date(data.startDatetime || appointment.startDatetime);
      const durationMinutes = data.durationMinutes || appointment.durationMinutes;
      const endDatetime = new Date(startDatetime.getTime() + durationMinutes * 60000);

      const user = schedule.user;
      const userStartWork = user?.startWork || "00:00";
      const userEndWork = user?.endWork || "23:59";
      const userWorkDays = user?.workDays || "0,1,2,3,4,5,6";
      const userLunchStart = user?.lunchStart || null;
      const userLunchEnd = user?.lunchEnd || null;

      // Validar dia de trabalho
      const dayOfWeek = startDatetime.getDay();
      const workDaysArray = userWorkDays.split(",").map(d => parseInt(d.trim(), 10));
      
      if (!workDaysArray.includes(dayOfWeek)) {
        const dayNames = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
        throw new AppError(
          `O profissional não trabalha neste dia (${dayNames[dayOfWeek]}). Dias de trabalho: ${workDaysArray.map(d => dayNames[d]).join(", ")}`,
          400
        );
      }

      // Validar horário de trabalho
      const startTime = startDatetime.toTimeString().substring(0, 5);
      const endTime = endDatetime.toTimeString().substring(0, 5);

      if (startTime < userStartWork || endTime > userEndWork) {
        throw new AppError(
          `O compromisso deve estar dentro do horário de trabalho do profissional (${userStartWork} - ${userEndWork})`,
          400
        );
      }

      // Validar horário de almoço
      if (userLunchStart && userLunchEnd) {
        const lunchStartMinutes = parseInt(userLunchStart.split(":")[0], 10) * 60 + parseInt(userLunchStart.split(":")[1], 10);
        const lunchEndMinutes = parseInt(userLunchEnd.split(":")[0], 10) * 60 + parseInt(userLunchEnd.split(":")[1], 10);
        
        const appointmentStartMinutes = startDatetime.getHours() * 60 + startDatetime.getMinutes();
        const appointmentEndMinutes = endDatetime.getHours() * 60 + endDatetime.getMinutes();

        const overlapsLunch = (
          (appointmentStartMinutes >= lunchStartMinutes && appointmentStartMinutes < lunchEndMinutes) ||
          (appointmentEndMinutes > lunchStartMinutes && appointmentEndMinutes <= lunchEndMinutes) ||
          (appointmentStartMinutes <= lunchStartMinutes && appointmentEndMinutes >= lunchEndMinutes)
        );

        if (overlapsLunch) {
          throw new AppError(
            `O compromisso não pode ser agendado durante o horário de almoço do profissional (${userLunchStart} - ${userLunchEnd})`,
            400
          );
        }
      }

    }
  }

  const previousStatus = appointment.status;
  const oldStartDatetime = new Date(appointment.startDatetime);
  const oldEndDatetime = new Date(oldStartDatetime.getTime() + appointment.durationMinutes * 60000);

  const nextStatus = data.status ?? appointment.status;
  const changesSlot = data.startDatetime !== undefined || data.durationMinutes !== undefined;
  if (nextStatus !== "cancelled" && (changesSlot || reactivating)) {
    await lockAndCheckAppointmentSlot({
      companyId: data.companyId, scheduleId: appointment.scheduleId,
      startDatetime: data.startDatetime ?? appointment.startDatetime,
      durationMinutes: data.durationMinutes ?? appointment.durationMinutes,
      excludeAppointmentId: Number(appointment.id), transaction
    });
  }

  await appointment.update({
    title: data.title ?? appointment.title,
    description: data.description !== undefined ? data.description : appointment.description,
    startDatetime: data.startDatetime ? new Date(data.startDatetime) : appointment.startDatetime,
    durationMinutes: data.durationMinutes ?? appointment.durationMinutes,
    status: data.status ?? appointment.status,
    serviceId: data.serviceId !== undefined ? data.serviceId : appointment.serviceId,
    clientId: data.clientId !== undefined ? data.clientId : appointment.clientId,
    contactId: data.contactId !== undefined ? data.contactId : appointment.contactId,
    leadName: data.leadName !== undefined ? data.leadName : appointment.leadName,
    leadPhone: data.leadPhone !== undefined ? data.leadPhone : appointment.leadPhone,
    participantEmails: data.participantEmails !== undefined ? (data.participantEmails.length > 0 ? data.participantEmails : null) : appointment.participantEmails,
    meetingLink: data.meetingLink !== undefined ? data.meetingLink : appointment.meetingLink,
    operationalNote: data.operationalNote !== undefined ? data.operationalNote : appointment.operationalNote,
    createdByUserId: data.createdByUserId !== undefined ? data.createdByUserId : appointment.createdByUserId
  }, { transaction });
  return { appointment, previousStatus, oldStartDatetime, oldEndDatetime };
  });

  // Sincronizar com Google Calendar se tiver evento vinculado
  if (appointment.googleEventId) {
    try {
      // Determinar tipo de ação para log e comportamento correto
      const newStatus = appointment.status;
      const isCancellation = newStatus === 'cancelled';
      // Mudança de conteúdo = título, horário ou duração foi alterado nesta chamada
      const isContentChange = !!(data.title || data.startDatetime || data.durationMinutes || data.description);
      // Mudanças internas (confirmar, concluir, não comparecer) não precisam notificar convidados
      const sendUpdates: "all" | "none" = (isCancellation || isContentChange) ? "all" : "none";
      const actionType = isCancellation ? "cancellation" : isContentChange ? "content_update" : "status_change";

      console.log(`DEBUG - Atualizando evento no Google Calendar [${actionType}]:`, {
        appointmentId: appointment.id,
        googleEventId: appointment.googleEventId,
        previousStatus: data.status ? "changed" : "unchanged",
        newStatus,
        sendUpdates
      });

      const schedule = await UserSchedule.findOne({
        where: { id: appointment.scheduleId, companyId: data.companyId }
      });

      if (schedule?.userGoogleCalendarIntegrationId) {
        const integration = await UserGoogleCalendarIntegration.findOne({
          where: {
            id: schedule.userGoogleCalendarIntegrationId,
            companyId: data.companyId
          }
        });

        if (integration && integration.accessToken) {
          const newStartDatetime = new Date(appointment.startDatetime);
          const newEndDatetime = new Date(newStartDatetime.getTime() + appointment.durationMinutes * 60000);

          // Buscar informações adicionais para descrição completa
          let fullDescription = appointment.description || "";

          if (appointment.serviceId) {
            // TODO: Buscar informações do serviço
            fullDescription += fullDescription ? "\n\n" : "";
            fullDescription += `Serviço ID: ${appointment.serviceId}`;
          }

          if (appointment.clientId) {
            // TODO: Buscar informações do cliente
            fullDescription += fullDescription ? "\n\n" : "";
            fullDescription += `Cliente ID: ${appointment.clientId}`;
          }

          if (appointment.contactId) {
            // TODO: Buscar informações do contato
            fullDescription += fullDescription ? "\n\n" : "";
            fullDescription += `Contato ID: ${appointment.contactId}`;
          }

          fullDescription += fullDescription ? "\n\n" : "";
          fullDescription += `Status: ${newStatus}`;
          fullDescription += `\nAgendado via sistema em: ${appointment.createdAt.toLocaleDateString('pt-BR')}`;

          // Nota: usamos events.patch (não events.update) para preservar attendees e
          // conferenceData existentes. events.update (PUT completo) removeria todos os
          // campos não fornecidos, incluindo os convidados, causando e-mails de cancelamento.
          const calendarPayload: any = {
            summary: appointment.title,
            description: fullDescription,
            start: {
              dateTime: newStartDatetime.toISOString(),
              timeZone: 'America/Sao_Paulo'
            },
            end: {
              dateTime: newEndDatetime.toISOString(),
              timeZone: 'America/Sao_Paulo'
            },
            status: isCancellation ? 'cancelled' : 'confirmed'
          };

          console.log(`DEBUG - Payload Google Calendar [${actionType}]:`, {
            googleEventId: appointment.googleEventId,
            status: calendarPayload.status,
            sendUpdates
          });

          const googleEvent = await updateGoogleCalendarEvent(
            integration.accessToken,
            integration.refreshToken,
            appointment.googleEventId,
            calendarPayload,
            integration.calendarId,
            sendUpdates
          );

          if (googleEvent && googleEvent.id) {
            console.log(`DEBUG - Evento atualizado no Google Calendar [${actionType}]:`, googleEvent.id);
          }
        }
      }
    } catch (error) {
      console.error("ERROR - Falha ao atualizar evento no Google Calendar");
      // Não falhar a atualização do appointment se falhar no Google Calendar
    }
  }

  if (previousStatus !== "cancelled" && appointment.status === "cancelled") {
    notifyAiExternalGroup({
      companyId: data.companyId,
      eventType: "appointmentCancelled",
      appointment,
      cancellationReason: data.operationalNote || null
    }).catch(() => undefined);
  }

  const newStartDatetime = new Date(appointment.startDatetime);
  const newEndDatetime = new Date(newStartDatetime.getTime() + appointment.durationMinutes * 60000);
  const wasRescheduled =
    oldStartDatetime.getTime() !== newStartDatetime.getTime() ||
    oldEndDatetime.getTime() !== newEndDatetime.getTime();

  let flowEventType = "appointment_updated";
  if (previousStatus !== "cancelled" && appointment.status === "cancelled") {
    flowEventType = "appointment_cancelled";
  } else if (previousStatus !== "completed" && appointment.status === "completed") {
    flowEventType = "appointment_completed";
  } else if (wasRescheduled) {
    flowEventType = "appointment_rescheduled";
  }

  dispatchAppointmentFlowTrigger(flowEventType, appointment, {
    previousStatus,
    oldStartDatetime,
    oldEndDatetime
  });

  return appointment;
};

export default UpdateAppointmentService;
