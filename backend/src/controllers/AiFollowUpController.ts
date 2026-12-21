import { Request, Response } from "express";
import { Op } from "sequelize";
import AppError from "../errors/AppError";
import AiFollowUpTask from "../models/AiFollowUpTask";
import AiFollowUpRun from "../models/AiFollowUpRun";
import Ticket from "../models/Ticket";
import Contact from "../models/Contact";
import {
  getOrCreatePolicy,
  savePolicy,
  serializePolicy
} from "../services/AiFollowUpService/AiFollowUpPolicyService";
import { hasRunInFlight, runAiFollowUpAnalysis } from "../services/AiFollowUpService/AiFollowUpAnalysisService";
import logger from "../utils/logger";
import {
  approveTask,
  runAiFollowUpDispatch,
  sendTaskNow,
  skipTask,
  updateTaskMessage
} from "../services/AiFollowUpService/AiFollowUpDispatchService";
import { getAiFollowUpOverview } from "../services/AiFollowUpService/AiFollowUpOverviewService";

// Follow-up autônomo com IA (módulo Follow-ups).

const isAdminProfile = (req: Request): boolean => ["admin", "super"].includes(String(req.user.profile));

const ensureAdmin = (req: Request) => {
  if (!isAdminProfile(req)) {
    throw new AppError("Apenas administradores podem alterar o follow-up autônomo.", 403);
  }
};

// Erros brutos de provedor/SMTP/Baileys e o provedor/modelo em uso só para
// administradores; os demais veem um rótulo fixo.
const publicError = (error: string | null | undefined, admin: boolean): string | null => {
  if (!error) return null;
  return admin ? error : "Falha no envio. Fale com o administrador.";
};

const serializeTask = (task: AiFollowUpTask, admin = true) => {
  const ticket: any = (task as any).ticket;
  const contact: any = (task as any).contact;
  return {
    id: task.id,
    ticketId: task.ticketId,
    ticketUuid: ticket?.uuid || null,
    ticketStatus: ticket?.status || null,
    channel: ticket?.channel || task.metadata?.channel || null,
    contactId: task.contactId,
    contactName: contact?.name || task.metadata?.contactName || null,
    contactNumber: admin ? contact?.number || null : null,
    contactPic: contact?.profilePicUrl || null,
    opportunityId: task.opportunityId,
    opportunityValue: task.opportunityValue ? Number(task.opportunityValue) : null,
    stageName: task.stageName,
    pipelineName: task.pipelineName,
    leadStage: task.metadata?.leadStage || null,
    attempt: task.attempt,
    decision: task.decision,
    priority: task.priority,
    reason: task.reason,
    message: task.message,
    suggestedMessage: task.metadata?.suggestedMessage || null,
    status: task.status,
    minutesSilent: task.minutesSilent,
    scheduledFor: task.scheduledFor,
    sentAt: task.sentAt,
    respondedAt: task.respondedAt,
    wonAt: task.wonAt,
    error: task.status === "failed" ? publicError(task.error, admin) : task.error,
    provider: admin ? task.provider : null,
    model: admin ? task.model : null,
    createdAt: task.createdAt
  };
};

// Escapa curingas do ILIKE: "%" e "_" digitados viram literais.
const likeTerm = (value: string): string =>
  `%${value.trim().replace(/[\\%_]/g, char => `\\${char}`).slice(0, 100)}%`;

export const showPolicy = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const policy = await getOrCreatePolicy(companyId);
  return res.json(serializePolicy(policy));
};

export const updatePolicy = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const companyId = Number(req.user.companyId);
  const policy = await savePolicy(companyId, req.body || {});
  return res.json(serializePolicy(policy));
};

export const overview = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
  const data = await getAiFollowUpOverview(companyId, days);
  return res.json(data);
};

export const listTasks = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const { status, search } = req.query as Record<string, string>;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(5, Number(req.query.limit) || 25));

  const where: Record<string, any> = { companyId };
  const statusFilter = String(status || "").trim();
  if (statusFilter === "pending") {
    where.status = { [Op.in]: ["scheduled", "awaiting_approval", "approved", "sending"] };
  } else if (statusFilter === "sent") {
    where.status = { [Op.in]: ["sent", "responded", "won"] };
  } else if (statusFilter === "closed") {
    where.status = { [Op.in]: ["skipped", "cancelled", "failed", "dismissed"] };
  } else if (statusFilter && statusFilter !== "all") {
    where.status = statusFilter;
  }

  const contactWhere: Record<string, any> = {};
  if (search && search.trim()) {
    contactWhere[Op.or as any] = [
      { name: { [Op.iLike]: likeTerm(search) } },
      { number: { [Op.iLike]: likeTerm(search) } }
    ];
  }

  const { rows, count } = await AiFollowUpTask.findAndCountAll({
    where,
    include: [
      { model: Ticket, as: "ticket", attributes: ["id", "uuid", "status", "channel"] },
      {
        model: Contact,
        as: "contact",
        attributes: ["id", "name", "number", "profilePicUrl"],
        where: Object.keys(contactWhere).length ? contactWhere : undefined,
        required: Object.keys(contactWhere).length > 0
      }
    ],
    order: [["createdAt", "DESC"]],
    limit,
    offset: (page - 1) * limit
  });

  const admin = isAdminProfile(req);
  return res.json({
    tasks: rows.map(task => serializeTask(task, admin)),
    count,
    page,
    hasMore: page * limit < count
  });
};

export const listRuns = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const limit = Math.min(100, Math.max(5, Number(req.query.limit) || 20));
  const runs = await AiFollowUpRun.findAll({ where: { companyId }, order: [["startedAt", "DESC"]], limit });
  const admin = isAdminProfile(req);
  return res.json({
    runs: runs.map(run => ({
      id: run.id,
      kind: run.kind,
      trigger: run.trigger,
      status: run.status,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      scanned: run.scanned,
      analyzed: run.analyzed,
      created: run.created,
      sent: run.sent,
      skipped: run.skipped,
      failed: run.failed,
      summary: run.status === "failed" && !admin ? "Execução falhou. Fale com o administrador." : run.summary
    }))
  });
};

export const runNow = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const companyId = Number(req.user.companyId);
  const kind = String(req.body?.kind || "analysis");
  if (!["analysis", "dispatch"].includes(kind)) {
    throw new AppError("Tipo inválido: use analysis ou dispatch.", 400);
  }
  // Assíncrono: a análise pode levar minutos (uma chamada de IA por
  // conversa) e um proxy derrubaria a requisição, levando o gestor a clicar
  // de novo. A tela acompanha pelo bloco "Últimas execuções".
  if (kind === "analysis") {
    if (await hasRunInFlight(companyId, "analysis")) {
      throw new AppError("Já existe uma análise em andamento para esta empresa.", 409);
    }
    runAiFollowUpAnalysis(companyId, { trigger: "manual", userId: Number(req.user.id) }).catch(err =>
      logger.error(`[AiFollowUp] análise manual falhou companyId=${companyId}: ${err?.message}`)
    );
  } else {
    if (await hasRunInFlight(companyId, "dispatch")) {
      throw new AppError("Já existe um disparo em andamento para esta empresa.", 409);
    }
    runAiFollowUpDispatch(companyId, {
      trigger: "manual",
      userId: Number(req.user.id),
      force: Boolean(req.body?.force)
    }).catch(err => logger.error(`[AiFollowUp] disparo manual falhou companyId=${companyId}: ${err?.message}`));
  }
  return res.status(202).json({ started: true, kind });
};

export const approve = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const companyId = Number(req.user.companyId);
  const task = await approveTask(companyId, Number(req.params.id), Number(req.user.id), req.body?.message);
  return res.json({ task: serializeTask(task) });
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const companyId = Number(req.user.companyId);
  const task = await updateTaskMessage(companyId, Number(req.params.id), String(req.body?.message || ""));
  return res.json({ task: serializeTask(task) });
};

export const skip = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const companyId = Number(req.user.companyId);
  const task = await skipTask(companyId, Number(req.params.id), Number(req.user.id), req.body?.reason);
  return res.json({ task: serializeTask(task) });
};

export const sendNow = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const companyId = Number(req.user.companyId);
  const { task, run } = await sendTaskNow(companyId, Number(req.params.id), Number(req.user.id), req.body?.message);
  return res.json({ task: serializeTask(task), run });
};
