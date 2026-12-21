import { Request, Response } from "express";
import AppError from "../errors/AppError";
import {
  getRetention,
  setRetention,
  removeReports
} from "../services/GroupManagementServices/GroupRetentionService";
const admin = (req: Request) => {
  if (req.user.profile !== "admin")
    throw new AppError(
      "Somente administradores podem alterar retenção ou excluir relatórios.",
      403
    );
};
export const show = async (req: Request, res: Response) =>
  res.json(await getRetention(req.user.companyId));
export const save = async (req: Request, res: Response) => {
  admin(req);
  return res.json(await setRetention(req.user.companyId, req.body));
};
export const remove = async (req: Request, res: Response) => {
  admin(req);
  return res.json({
    deleted: await removeReports(req.user.companyId, req.body?.ids)
  });
};
