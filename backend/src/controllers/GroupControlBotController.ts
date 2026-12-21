import { Request, Response } from "express";
import {
  readBot,
  saveBot,
  disableBot
} from "../services/GroupManagementServices/GroupControlBotService";
import AppError from "../errors/AppError";

const admin = (req: Request) => {
  if (req.user.profile !== "admin")
    throw new AppError("Somente administradores podem configurar o bot.", 403);
};
export const disable = async (req: Request, res: Response): Promise<Response> => {
  admin(req);
  return res.json(await disableBot(req.user.companyId, Number(req.body.whatsapp_id)));
};
export const show = async (req: Request, res: Response): Promise<Response> => {
  admin(req);
  return res.json(await readBot(req.user.companyId));
};
export const save = async (req: Request, res: Response): Promise<Response> => {
  admin(req);
  return res.json(
    await saveBot(req.user.companyId, Number(req.user.id), req.body)
  );
};
