import { Op } from "sequelize";
import AppError from "../../errors/AppError";
import Appointment from "../../models/Appointment";
import Contact from "../../models/Contact";
import Prompt from "../../models/Prompt";
import Ticket from "../../models/Ticket";
import UserSchedule from "../../models/UserSchedule";
import User from "../../models/User";
import Servico from "../../models/Servico";
import CreateAppointmentService from "../AppointmentServices/CreateAppointmentService";

export interface ListAgentAgendasArgs {
  only_active?: unknown;
}

export interface ListAgentAppointmentsArgs {
  start_date?: unknown;
  end_date?: unknown;
  schedule_id?: unknown;
  contact_id?: unknown;
  status?: unknown;
  limit?: unknown;
}

export interface CreateAgentAppointmentArgs {
  title?: unknown;
  start_datetime?: unknown;
  duration_minutes?: unknown;
  schedule_id?: unknown;
  description?: unknown;
  client_email?: unknown;
  participant_emails?: unknown;
  service_id?: unknown;
  operational_note?: unknown;
  _idempotencySuffix?: unknown;
}

/**
 * Política de agendas configurada no agente (Prompt.config): quais agendas o
 * agente pode operar e qual é a padrão. Ausente/vazio = todas as agendas da
 * empresa (retrocompatível).
 */
export interface AgentAgendaPolicy {
  allowedScheduleIds: number[] | null;
  defaultScheduleId: number | null;
}

const asString = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

const asNumber = (value: unknown): number | null => {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

const emailFromText = (text: string): string =>
  EMAIL_RE.exec(text || "")?.[0]?.toLowerCase() || "";

/** Lê e valida a política de agendas do agente (Prompt.config). */
export const loadAgentAgendaPolicy = async (
  companyId: number,
  promptId?: number | null
): Promise<AgentAgendaPolicy> => {
  if (!promptId) return { allowedScheduleIds: null, defaultScheduleId: null };
  const agent = await Prompt.findOne({
    where: { id: promptId, companyId },
    attributes: ["config"]
  });
  const config: any = agent?.config || {};
  const allowedScheduleIds =
    Array.isArray(config.agentScheduleIds) && config.agentScheduleIds.length
      ? [...new Set(config.agentScheduleIds.map(asNumber).filter(Boolean) as number[])]
      : null;
  const defaultScheduleId = asNumber(config.defaultScheduleId);
  return {
    allowedScheduleIds,
    defaultScheduleId:
      defaultScheduleId &&
      (!allowedScheduleIds || allowedScheduleIds.includes(defaultScheduleId))
        ? defaultScheduleId
        : null
  };
};

const serializeAppointment = (appointment: Appointment) => ({
  id: appointment.id,
  title: appointment.title,
  startDatetime: appointment.startDatetime,
  durationMinutes: appointment.durationMinutes,
  status: appointment.status,
  scheduleId: appointment.scheduleId,
  meetLink: appointment.meetingLink || appointment.googleMeetLink || null,
  participantEmails: appointment.participantEmails || [],
  contactId: appointment.contactId ?? null,
  leadName: appointment.leadName ?? null,
  leadPhone: appointment.leadPhone ?? null
});

/** Agendas (UserSchedule) da empresa — fonte do schedule_id do compromisso. */
export const listAgentAgendas = async (
  companyId: number,
  args: ListAgentAgendasArgs = {},
  policy?: AgentAgendaPolicy | null
) => {
  const onlyActive = args.only_active === true || args.only_active === "true";
  const allowed = policy?.allowedScheduleIds;
  if (allowed && allowed.length === 0) {
    return { success: true, agendas: [], total: 0 };
  }
  const schedules = await UserSchedule.findAll({
    where: {
      companyId,
      ...(onlyActive ? { active: true } : {}),
      ...(allowed ? { id: { [Op.in]: allowed } } : {})
    },
    include: [{ model: User, as: "user", attributes: ["id", "name"] }],
    order: [["id", "ASC"]]
  });

  const agendas = schedules.map(schedule => ({
    id: schedule.id,
    nome: schedule.name,
    ativa: schedule.active,
    responsavel: schedule.user?.name || null,
    // Agenda com Google Calendar conectado gera Meet + convite por e-mail;
    // preferir estas ao agendar compromissos com reunião.
    googleLinked: Boolean(schedule.userGoogleCalendarIntegrationId)
  }));

  return { success: true, agendas, total: agendas.length };
};

/** Consulta de compromissos/ocupação da agenda em um intervalo. */
export const listAgentAppointments = async (
  companyId: number,
  args: ListAgentAppointmentsArgs,
  policy?: AgentAgendaPolicy | null
) => {
  const startDate = asString(args.start_date);
  const endDate = asString(args.end_date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    throw new AppError("start_date inválida (use AAAA-MM-DD).", 400);
  }
  const safeEnd = /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? endDate : startDate;

  const scheduleId = asNumber(args.schedule_id);
  const contactId = asNumber(args.contact_id);
  const status = asString(args.status);
  const limit = Math.min(Math.max(Number(args.limit) || 50, 1), 100);

  const allowed = policy?.allowedScheduleIds;
  if (scheduleId && allowed && !allowed.includes(scheduleId)) {
    throw new AppError("Agenda fora do escopo configurado para este agente.", 403);
  }

  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${safeEnd}T23:59:59`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    throw new AppError("Intervalo de datas inválido.", 400);
  }

  const where: any = {
    companyId,
    startDatetime: { [Op.between]: [start, end] },
    status: status || { [Op.ne]: "cancelled" }
  };
  if (scheduleId) where.scheduleId = scheduleId;
  else if (allowed) where.scheduleId = { [Op.in]: allowed };
  if (contactId) where.contactId = contactId;

  const appointments = await Appointment.findAll({
    where,
    include: [{ model: UserSchedule, as: "schedule", attributes: ["id", "name"] }],
    order: [["startDatetime", "ASC"]],
    limit
  });

  return {
    success: true,
    compromissos: appointments.map(serializeAppointment),
    total: appointments.length,
    intervalo: { start: startDate, end: safeEnd }
  };
};

/** Contexto de agendas para a instrução do prompt (ids reais autorizados). */
export const getAgentAgendaContext = async (companyId: number, promptId?: number | null) => {
  if (!promptId) return null;
  const policy = await loadAgentAgendaPolicy(companyId, promptId);
  const result = await listAgentAgendas(companyId, { only_active: true }, policy);
  return {
    defaultScheduleId: policy.defaultScheduleId,
    agendas: (result as any).agendas as {
      id: number;
      nome: string | null;
      responsavel: string | null;
      googleLinked: boolean;
    }[]
  };
};

/** Resolução do schedule_id: explícito → padrão → única agenda ativa → erro. */const resolveScheduleId = async (
  companyId: number,
  scheduleIdArg: number | null,
  policy?: AgentAgendaPolicy | null
): Promise<number> => {
  const allowed = policy?.allowedScheduleIds;
  if (scheduleIdArg) {
    if (allowed && !allowed.includes(scheduleIdArg)) {
      throw new AppError("Agenda fora do escopo configurado para este agente.", 403);
    }
    return scheduleIdArg;
  }

  if (policy?.defaultScheduleId) return policy.defaultScheduleId;

  // Sem agenda informada: usa a única agenda ativa (de preferência com Google
  // conectado, que gera Meet + convite), senão pede para consultar list_agendas.
  const active = await UserSchedule.findAll({
    where: { companyId, active: true, ...(allowed ? { id: { [Op.in]: allowed } } : {}) }
  });
  const googleLinked = active.filter(s => s.userGoogleCalendarIntegrationId);
  if (active.length === 1) return active[0].id;
  if (googleLinked.length === 1) return googleLinked[0].id;

  throw new AppError(
    "schedule_id obrigatório: chame list_agendas e escolha a agenda do compromisso (prefira uma com googleLinked=true).",
    400
  );
};

/**
 * Cria um compromisso REAL na agenda a partir do agente de IA. Herda toda a
 * validação do CreateAppointmentService (conflito de horário com lock,
 * jornada do profissional, Google Meet/convite por e-mail) e usa chave de
 * idempotência para não duplicar o mesmo pedido.
 */
export const createAgentAppointment = async ({
  companyId,
  ticket,
  contact,
  args,
  policy
}: {
  companyId: number;
  ticket: Ticket;
  contact: Contact;
  args: CreateAgentAppointmentArgs;
  policy?: AgentAgendaPolicy | null;
}) => {
  const title = asString(args.title);
  const startDatetime = asString(args.start_datetime);
  const description = asString(args.description);
  if (!title) throw new AppError("Título do compromisso é obrigatório.", 400);
  if (!startDatetime) throw new AppError("start_datetime é obrigatório.", 400);

  const scheduleId = await resolveScheduleId(companyId, asNumber(args.schedule_id), policy);

  const durationMinutes = (() => {
    const n = Number(args.duration_minutes);
    return Number.isFinite(n) && n >= 5 && n <= 600 ? Math.round(n) : 60;
  })();

  const serviceId = asNumber(args.service_id);
  if (serviceId) {
    const service = await Servico.findOne({ where: { id: serviceId, companyId } });
    if (!service) throw new AppError("Serviço não encontrado nesta empresa.", 404);
  }

  // E-mail do cliente: informado pela ferramenta OU capturado na conversa
  // (descrição) OU já registrado no contato. É o que garante o convite do
  // Google Meet — o gargalo do agendamento sem e-mail na conversa.
  const clientEmail =
    emailFromText(asString(args.client_email)) ||
    emailFromText(description) ||
    emailFromText((contact as any)?.email || "");

  const participantEmails = Array.from(
    new Set(
      [
        ...(clientEmail ? [clientEmail] : []),
        ...(Array.isArray(args.participant_emails)
          ? args.participant_emails.filter(e => typeof e === "string" && e.includes("@")).map(e => e.trim().toLowerCase())
          : [])
      ].slice(0, 10)
    )
  );

  const isoLike = /Z$|[+-]\d{2}:\d{2}$/.test(startDatetime) ? startDatetime : `${startDatetime}`;
  // Coluna idempotency_key é VARCHAR(120): mantém a chave dentro do limite.
  const idempotencyKey =
    `ai_agent:${companyId}:${ticket.id}:${contact.id}:${scheduleId}:${isoLike}`.slice(0, 120) +
    asString(args._idempotencySuffix);

  // Pre-check de idempotência (mesmo padrão do VoiceAppointmentService): dupla
  // chamada do modelo ou re-marcação não pode virar "erro" para o cliente
  // quando o compromisso já existe.
  const existing = await Appointment.findOne({
    where: { companyId, source: "ai_agent", idempotencyKey }
  });
  if (existing && existing.status !== "cancelled") {
    return {
      success: true,
      compromisso: serializeAppointment(existing),
      message: "Este compromisso já estava registrado na agenda."
    };
  }
  if (existing && existing.status === "cancelled") {
    // Re-marcação do MESMO slot cancelado: desambigua a chave e refaz.
    const rebookCount = await Appointment.count({
      where: {
        companyId,
        source: "ai_agent",
        idempotencyKey: { [Op.like]: `${idempotencyKey}:rebook%` }
      }
    });
    return createAgentAppointment({
      companyId,
      ticket,
      contact,
      args: { ...args, _idempotencySuffix: `:rebook${rebookCount + 1}` },
      policy
    });
  }

  let appointment: Appointment;
  try {
    appointment = await CreateAppointmentService({
      title,
      description: description || undefined,
      startDatetime: isoLike,
      durationMinutes,
      scheduleId,
      serviceId: serviceId ?? undefined,
      contactId: contact.id,
      companyId,
      clientEmail: clientEmail || undefined,
      participantEmails: participantEmails.length ? participantEmails : undefined,
      leadName: contact.name || undefined,
      leadPhone: contact.number || undefined,
      operationalNote: asString(args.operational_note) || undefined,
      source: "ai_agent",
      idempotencyKey
    });
  } catch (error: any) {
    // Corrida concorrente: outro processo inseriu primeiro com a mesma chave.
    if (error?.name === "SequelizeUniqueConstraintError") {
      const existing = await Appointment.findOne({
        where: { companyId, source: "ai_agent", idempotencyKey }
      });
      if (existing && existing.status !== "cancelled") {
        return {
          success: true,
          compromisso: serializeAppointment(existing),
          message: "Este compromisso já estava registrado na agenda."
        };
      }
    }
    throw error;
  }

  return {
    success: true,
    compromisso: serializeAppointment(appointment),
    message: appointment.googleMeetLink
      ? "Compromisso criado com sucesso na agenda; link do Google Meet enviado por e-mail."
      : "Compromisso criado com sucesso na agenda."
  };
};
