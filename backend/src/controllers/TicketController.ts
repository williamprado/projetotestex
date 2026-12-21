// @ts-nocheck
import { Request, Response } from "express";
import { Op } from "sequelize";
import { getIO } from "../libs/socket";
import Ticket from "../models/Ticket";

import CreateTicketService from "../services/TicketServices/CreateTicketService";
import DeleteTicketService from "../services/TicketServices/DeleteTicketService";
import ListTicketsService from "../services/TicketServices/ListTicketsService";
import ShowTicketUUIDService from "../services/TicketServices/ShowTicketFromUUIDService";
import ShowTicketService from "../services/TicketServices/ShowTicketService";
import UpdateTicketService from "../services/TicketServices/UpdateTicketService";
import ListTicketsServiceKanban from "../services/TicketServices/ListTicketsServiceKanban";
import CleanupCompanyTicketsService from "../services/TicketServices/CleanupCompanyTicketsService";
import ReassignTicketsWhatsappService from "../services/TicketServices/ReassignTicketsWhatsappService";

import CreateLogTicketService from "../services/TicketServices/CreateLogTicketService";
import ShowLogTicketService from "../services/TicketServices/ShowLogTicketService";
import FindOrCreateATicketTrakingService from "../services/TicketServices/FindOrCreateATicketTrakingService";
import ListTicketsServiceReport from "../services/TicketServices/ListTicketsServiceReport";
import SetTicketMessagesAsRead from "../helpers/SetTicketMessagesAsRead";
import SetTicketMessagesAsUnRead from "../helpers/SetTicketMessagesAsUnRead";
import { Mutex } from "async-mutex";

type IndexQuery = {
  searchParam: string;
  pageNumber: string;
  status: string;
  date?: string;
  dateStart?: string;
  dateEnd?: string;
  updatedAt?: string;
  showAll: string;
  withUnreadMessages?: string;
  queueIds?: string;
  tags?: string;
  users?: string;
  whatsappIds?: string;
  statusFilter: string;
  isGroup?: string;
  sortTickets?: string;
  searchOnMessages?: string;
};

type IndexQueryReport = {
  searchParam: string;
  contactId: string;
  whatsappId: string;
  dateFrom: string;
  dateTo: string;
  status: string;
  queueIds: string;
  tags: string;
  users: string;
  page: string;
  pageSize: string;
  onlyRated: string;
};


interface TicketData {
  contactId: number;
  status: string;
  queueId: number;
  userId: number;
  sendFarewellMessage?: boolean;
  whatsappId?: string;
  leadValue?: number;
  pauseN8nForHours?: number;
  clearN8nPause?: boolean;
  setWebhookDisabled?: boolean;
  tabKey?: string;
  selectedQueueIds?: number[];
  ticketIds?: number[];
}

export const index = async (req: Request, res: Response): Promise<Response> => {
  const {
    pageNumber,
    status,
    date,
    dateStart,
    dateEnd,
    updatedAt,
    searchParam,
    showAll,
    queueIds: queueIdsStringified,
    tags: tagIdsStringified,
    users: userIdsStringified,
    withUnreadMessages,
    whatsappIds: whatsappIdsStringified,
    statusFilter: statusStringfied,
    sortTickets,
    searchOnMessages
  } = req.query as IndexQuery;

  const userId = Number(req.user.id);
  const { companyId } = req.user;

  let queueIds: number[] = [];
  let tagsIds: number[] = [];
  let usersIds: number[] = [];
  let whatsappIds: number[] = [];
  let statusFilters: string[] = [];

  if (queueIdsStringified) {
    queueIds = JSON.parse(queueIdsStringified);
  }

  if (tagIdsStringified) {
    tagsIds = JSON.parse(tagIdsStringified);
  }

  if (userIdsStringified) {
    usersIds = JSON.parse(userIdsStringified);
  }

  if (whatsappIdsStringified) {
    whatsappIds = JSON.parse(whatsappIdsStringified);
    console.log("📡 Controller recebeu whatsappIds:", whatsappIds);
  }

  if (statusStringfied) {
    try {
      const parsed = JSON.parse(statusStringfied);

      if (Array.isArray(parsed)) {
        statusFilters = parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
      } else if (typeof parsed === "string" && parsed.trim().length > 0) {
        statusFilters = [parsed.trim()];
      } else {
        statusFilters = [];
      }
    } catch (error) {
      console.error("⚠️ Não foi possível parsear statusFilter:", statusStringfied, error);
      statusFilters = [];
    }
  }

  const { tickets, count, hasMore } = await ListTicketsService({
    searchParam,
    tags: tagsIds,
    users: usersIds,
    pageNumber,
    status,
    date,
    dateStart,
    dateEnd,
    updatedAt,
    showAll,
    userId,
    queueIds,
    withUnreadMessages,
    whatsappIds,
    statusFilters,
    companyId,
    sortTickets,
    searchOnMessages
  });

  return res.status(200).json({ tickets, count, hasMore });
};

export const report = async (req: Request, res: Response): Promise<Response> => {
  const {
    searchParam,
    contactId,
    whatsappId: whatsappIdsStringified,
    dateFrom,
    dateTo,
    status: statusStringified,
    queueIds: queueIdsStringified,
    tags: tagIdsStringified,
    users: userIdsStringified,
    page: pageNumber,
    pageSize,
    onlyRated
  } = req.query as IndexQueryReport;


  const userId = req.user.id;
  const { companyId } = req.user;

  let queueIds: number[] = [];
  let whatsappIds: string[] = [];
  let tagsIds: number[] = [];
  let usersIds: number[] = [];
  let statusIds: string[] = [];


  if (statusStringified) {
    statusIds = JSON.parse(statusStringified);
  }

  if (whatsappIdsStringified) {
    whatsappIds = JSON.parse(whatsappIdsStringified);
  }

  if (queueIdsStringified) {
    queueIds = JSON.parse(queueIdsStringified);
  }

  if (tagIdsStringified) {
    tagsIds = JSON.parse(tagIdsStringified);
  }

  if (userIdsStringified) {
    usersIds = JSON.parse(userIdsStringified);
  }

  const { tickets, totalTickets } = await ListTicketsServiceReport(
    companyId,
    {
      searchParam,
      queueIds,
      tags: tagsIds,
      users: usersIds,
      status: statusIds,
      dateFrom,
      dateTo,
      userId,
      contactId,
      whatsappId: whatsappIds,
      onlyRated: onlyRated
    },
    +pageNumber,

    +pageSize
  );

  return res.status(200).json({ tickets, totalTickets });
};

export const kanban = async (req: Request, res: Response): Promise<Response> => {
  const {
    pageNumber,
    status,
    date,
    dateStart,
    dateEnd,
    updatedAt,
    searchParam,
    showAll,
    queueIds: queueIdsStringified,
    tags: tagIdsStringified,
    users: userIdsStringified,
    withUnreadMessages
  } = req.query as IndexQuery;


  const userId = req.user.id;
  const { companyId } = req.user;

  let queueIds: number[] = [];
  let tagsIds: number[] = [];
  let usersIds: number[] = [];

  if (queueIdsStringified) {
    queueIds = JSON.parse(queueIdsStringified);
  }

  if (tagIdsStringified) {
    tagsIds = JSON.parse(tagIdsStringified);
  }

  if (userIdsStringified) {
    usersIds = JSON.parse(userIdsStringified);
  }

  const { tickets, count, hasMore } = await ListTicketsServiceKanban({
    searchParam,
    tags: tagsIds,
    users: usersIds,
    pageNumber,
    status,
    date,
    dateStart,
    dateEnd,
    updatedAt,
    showAll,
    userId,
    queueIds,
    withUnreadMessages,
    companyId

  });

  return res.status(200).json({ tickets, count, hasMore });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { contactId, status, userId, queueId, whatsappId }: TicketData = req.body;
  const { companyId } = req.user;

  const ticket = await CreateTicketService({
    contactId,
    status,
    userId,
    companyId,
    queueId,
    whatsappId
  });

  const io = getIO();
  io.of(String(companyId))
    // .to(ticket.status)
    .emit(`company-${companyId}-ticket`, {
      action: "update",
      ticket
    });

  return res.status(200).json(ticket);
};

export const setunredmsg = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;
  const { id: userId, companyId } = req.user;

  const ticket = await ShowTicketService(ticketId, companyId);

  if (ticket.channel === "whatsapp" && ticket.whatsappId) {
    SetTicketMessagesAsUnRead(ticket);
  }


  return res.status(200).json(ticket);
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;
  const { id: userId, companyId } = req.user;

  const contact = await ShowTicketService(ticketId, companyId);

  await CreateLogTicketService({
    userId,
    ticketId,
    type: "access"
  });

  return res.status(200).json(contact);
};

export const showLog = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;
  const { id: userId, companyId } = req.user;

  const log = await ShowLogTicketService({ ticketId, companyId });

  return res.status(200).json(log);
};

export const showFromUUID = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { uuid } = req.params;
  const { id: userId, companyId } = req.user;


  const ticket: Ticket = await ShowTicketUUIDService(uuid, companyId);

  if (ticket.channel === "whatsapp" && ticket.whatsappId && ticket.unreadMessages > 0) {
    SetTicketMessagesAsRead(ticket);
  }
  await CreateLogTicketService({
    userId,
    ticketId: ticket.id,
    type: "access"
  });

  return res.status(200).json(ticket);
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { ticketId } = req.params;
  const ticketData: TicketData = req.body;
  const { companyId } = req.user;

  const mutex = new Mutex();
  const result = await mutex.runExclusive(async () => {
    const ticketResult = await UpdateTicketService({
      ticketData,
      ticketId,
      companyId
    });
    return ticketResult;
  });
  
  const { ticket } = result || {};

  return res.status(200).json(ticket);
};

// Pausa/retoma a IA (webhook/N8N) SÓ nesta conversa, com endpoint próprio:
// o update genérico do ticket reaproveita o status atual, registra log de
// "reabertura" e tem retornos antecipados que devolviam o ticket antes da
// gravação, e o toggle na tela voltava ao valor antigo. Aqui gravamos,
// recarregamos e devolvemos exatamente o que ficou no banco.
export const toggleAiPause = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { ticketId } = req.params;
  const { companyId } = req.user;
  const paused = Boolean(req.body?.paused);
  const requestedHours = Number(req.body?.hours);
  const hours = Number.isFinite(requestedHours) && requestedHours > 0 ? Math.min(requestedHours, 72) : 2;

  const ticket = await Ticket.findOne({ where: { id: Number(ticketId), companyId } });
  if (!ticket) {
    return res.status(404).json({ error: "ERR_NO_TICKET_FOUND" });
  }

  const webhookPausedUntil = paused ? new Date(Date.now() + hours * 60 * 60 * 1000) : null;
  await ticket.update(
    paused ? { webhookPausedUntil, webhookDisabled: false } : { webhookPausedUntil },
    { silent: true }
  );
  await ticket.reload();

  // Mesmo evento do update comum, com o ticket completo (includes) para as
  // listas da tela continuarem consistentes.
  try {
    const fullTicket = await ShowTicketService(ticket.id, companyId);
    getIO()
      .of(String(companyId))
      .emit(`company-${companyId}-ticket`, { action: "update", ticket: fullTicket });
  } catch (err) {
    // O socket é só conveniência; a resposta abaixo já carrega o estado real.
  }

  return res.status(200).json({
    id: ticket.id,
    webhookPausedUntil: ticket.webhookPausedUntil,
    webhookDisabled: Boolean(ticket.webhookDisabled)
  });
};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { ticketId } = req.params;
  const { id: userId, companyId } = req.user;

  // await ShowTicketService(ticketId, companyId);

  const ticket = await DeleteTicketService(ticketId, userId, companyId);

  const io = getIO();

  io.of(String(companyId))
    // .to(ticket.status)
    // .to(ticketId)
    // .to("notification")
    .emit(`company-${companyId}-ticket`, {
      action: "delete",
      ticketId: +ticketId
    });

  return res.status(200).json({ message: "ticket deleted" });
};

export const closeAll = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { status, tabKey, selectedQueueIds = [], ticketIds = [] }: TicketData = req.body;
  const io = getIO();

  const where: any = {
    companyId,
    status
  };

  if (Array.isArray(selectedQueueIds) && selectedQueueIds.length > 0) {
    where.queueId = { [Op.in]: selectedQueueIds };
  }

  if (tabKey === "pending") {
    where.isGroup = false;
    // inclui todos os pending: com fila, sem fila, com usuário, sem usuário
    if (Array.isArray(selectedQueueIds) && selectedQueueIds.length > 0) {
      where[Op.or] = [
        { userId: { [Op.not]: null }, queueId: { [Op.in]: selectedQueueIds } },
        { queueId: { [Op.in]: selectedQueueIds } },
        { userId: null, queueId: null }
      ];
    }
  } else if (tabKey === "open") {
    where.isGroup = false;
  }

  if (Array.isArray(ticketIds) && ticketIds.length > 0) {
    where.id = { [Op.in]: ticketIds };
  }

  const { rows: tickets } = await Ticket.findAndCountAll({
    where,
    order: [["updatedAt", "DESC"]]
  });

  tickets.forEach(async ticket => {

    const ticketData = {
      status: "closed",
      userId: ticket.userId || null,
      queueId: ticket.queueId || null,
      unreadMessages: 0,
      amountUsedBotQueues: 0,
      sendFarewellMessage: false
    };

    await UpdateTicketService({ ticketData, ticketId: ticket.id, companyId })

  });

  return res.status(200).json();
};

const normalizeOptionalId = (value: unknown): number | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const numeric = Number(value);
  return Number.isInteger(numeric) && numeric > 0 ? numeric : null;
};

const normalizeSourceWhatsappId = (value: unknown): number | null | undefined => {
  // null/"null" => tickets com whatsappId NULL; undefined => nao informado.
  if (value === undefined) return undefined;
  if (value === null || value === "" || value === "null") return null;
  const numeric = Number(value);
  return Number.isInteger(numeric) && numeric > 0 ? numeric : null;
};

export const reassignWhatsappPreview = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId, id: actorUserId } = req.user;
  const { targetWhatsappId, sourceWhatsappId, status, ticketIds } = req.body;

  const result = await ReassignTicketsWhatsappService({
    companyId,
    actorUserId,
    targetWhatsappId: Number(targetWhatsappId),
    sourceWhatsappId: normalizeSourceWhatsappId(sourceWhatsappId),
    status,
    ticketIds,
    dryRun: true
  });

  return res.status(200).json(result);
};

export const reassignWhatsapp = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId, id: actorUserId } = req.user;
  const { targetWhatsappId, sourceWhatsappId, status, ticketIds, queueId, userId } =
    req.body;

  const result = await ReassignTicketsWhatsappService({
    companyId,
    actorUserId,
    targetWhatsappId: Number(targetWhatsappId),
    sourceWhatsappId: normalizeSourceWhatsappId(sourceWhatsappId),
    status,
    ticketIds,
    queueId: normalizeOptionalId(queueId),
    userId: normalizeOptionalId(userId),
    dryRun: false
  });

  return res.status(200).json(result);
};

export const cleanupAll = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;

  await CleanupCompanyTicketsService({ companyId });

  const io = getIO();
  io.of(String(companyId)).emit(`company-${companyId}-ticket`, {
    action: "cleanup"
  });

  return res.status(200).json({ message: "All tickets for this company have been deleted" });
};
