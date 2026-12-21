import { Request, Response } from "express";
import { analyzeConversation, getLatestAnalysis } from "../services/ConversationAnalysisService/ConversationAnalysisService";
import AppError from "../errors/AppError";
import Ticket from "../models/Ticket";
import User from "../models/User";
import Queue from "../models/Queue";

export const authorizeTicket = async (ticketId: number, req: Request): Promise<void> => {
  const ticket = await Ticket.findOne({ where: { id: ticketId, companyId: req.user.companyId }, attributes: ["id", "userId", "queueId"] });
  if (!ticket) throw new AppError("Atendimento não encontrado.", 404);
  if (req.user.profile === "admin" || req.user.profile === "super" || Number(ticket.userId) === Number(req.user.id)) return;
  const user = await User.findOne({ where: { id: req.user.id, companyId: req.user.companyId }, attributes: ["id"], include: [{ model: Queue, as: "queues", attributes: ["id"], through: { attributes: [] } }] });
  const queueIds = (user?.queues || []).map(queue => Number(queue.id));
  if (ticket.queueId && queueIds.includes(Number(ticket.queueId))) return;
  throw new AppError("Sem permissão para analisar este atendimento.", 403);
};

export const analyze = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;
  const { companyId } = req.user;
  const { forceReanalysis } = req.body;

  if (!ticketId) {
    throw new AppError("ID do ticket é obrigatório.", 400);
  }

  const numericTicketId = Number(ticketId);
  if (!Number.isInteger(numericTicketId) || numericTicketId <= 0) throw new AppError("ID do ticket inválido.", 400);
  await authorizeTicket(numericTicketId, req);
  const analysis = await analyzeConversation(
    numericTicketId,
    companyId,
    Boolean(forceReanalysis)
  );

  return res.status(200).json(analysis);
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;
  const { companyId } = req.user;

  if (!ticketId) {
    throw new AppError("ID do ticket é obrigatório.", 400);
  }

  const numericTicketId = Number(ticketId);
  if (!Number.isInteger(numericTicketId) || numericTicketId <= 0) throw new AppError("ID do ticket inválido.", 400);
  await authorizeTicket(numericTicketId, req);
  const analysis = await getLatestAnalysis(numericTicketId, companyId);
  return res.status(200).json(analysis || null);
};
