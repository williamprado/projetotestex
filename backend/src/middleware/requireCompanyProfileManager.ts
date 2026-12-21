import { Request, Response, NextFunction } from "express";
import User from "../models/User";
import AppError from "../errors/AppError";

const requireCompanyProfileManager = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  const actor = await User.findOne({ where: { id: req.user.id, companyId: req.user.companyId }, attributes: ["id", "profile", "super"] });
  if (!actor || (actor.super !== true && !["admin", "super"].includes(actor.profile))) throw new AppError("Apenas administradores podem configurar a operação da empresa.", 403);
  next();
};
export default requireCompanyProfileManager;
