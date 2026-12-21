import { Request, Response } from "express";
import AppError from "../errors/AppError";
import {
  createComputerSession,
  listComputerSessions,
  getComputerSession,
  stopComputerSession
} from "../services/AiComputerService/AiComputerSessionService";

export const createSession = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId, id: userId } = req.user;
  const { agentKey } = req.body ?? {};

  const session = await createComputerSession({
    companyId,
    userId: Number(userId),
    agentKey: agentKey ? String(agentKey) : "geral"
  });

  return res.status(201).json(session);
};

export const listSessions = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const sessions = await listComputerSessions(companyId);
  return res.status(200).json(sessions);
};

export const showSession = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const sessionId = parseInt(req.params.sessionId, 10);
  const session = await getComputerSession(companyId, sessionId);
  return res.status(200).json(session);
};

export const stopSession = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const sessionId = parseInt(req.params.sessionId, 10);
  const session = await stopComputerSession(companyId, sessionId);
  return res.status(200).json(session);
};

// Fase 3: callback do worker dedicado para reportar o provisionamento da
// sessao (status, workerUrl, streamUrl). Protegido por WORKER_SECRET.
export const updateWorker = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const sessionId = parseInt(req.params.sessionId, 10);
  const { status, workerUrl, streamUrl } = req.body ?? {};

  const AiComputerSession = require("../models/AiComputerSession").default;
  const session = await AiComputerSession.findOne({
    where: { id: sessionId }
  });
  if (!session) {
    throw new AppError("Sessao nao encontrada", 404);
  }

  await session.update(
    {
      ...(status !== undefined ? { status } : {}),
      ...(workerUrl !== undefined ? { workerUrl } : {}),
      ...(streamUrl !== undefined ? { streamUrl } : {})
    } as any
  );

  return res.status(200).json(session);
};
