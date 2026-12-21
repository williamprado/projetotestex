import { Request, Response } from "express";
import AppError from "../errors/AppError";
import logger from "../utils/logger";
import { changeGroupLifecycle, joinGroupLifecycle } from "../services/GroupManagementServices/GroupLifecycleService";

const admin = (req: Request) => {
  if (req.user.profile !== "admin") throw new AppError("Somente administradores da empresa podem gerenciar entrada, saída e nome de grupos.", 403);
};
const safe = async (action: () => Promise<any>) => {
  try { return await action(); }
  catch (error: any) {
    if (error instanceof AppError) throw error;
    logger.warn({ event: "group_lifecycle_failed", status: error?.response?.status || error?.statusCode });
    throw new AppError("O WhatsApp não confirmou a operação. Pode haver alterações parciais; atualize os grupos antes de tentar novamente.", 502);
  }
};
export const rename = async (req: Request, res: Response) => {
  admin(req);
  return res.json(await safe(() => changeGroupLifecycle(req.user.companyId, Number(req.user.id), req.body.whatsappId, req.params.jid, "rename", req.body)));
};
export const leave = async (req: Request, res: Response) => {
  admin(req);
  return res.json(await safe(() => changeGroupLifecycle(req.user.companyId, Number(req.user.id), req.body.whatsappId, req.params.jid, "leave", req.body)));
};
export const close = async (req: Request, res: Response) => {
  admin(req);
  return res.json(await safe(() => changeGroupLifecycle(req.user.companyId, Number(req.user.id), req.body.whatsappId, req.params.jid, "close", req.body)));
};
export const join = async (req: Request, res: Response) => {
  admin(req);
  return res.json(await safe(() => joinGroupLifecycle(req.user.companyId, Number(req.user.id), req.body.whatsappId, req.body.link)));
};
