import { Request, Response, NextFunction } from "express";
import Company from "../models/Company";
import Plan from "../models/Plan";
import AppError from "../errors/AppError";

const requireCopilotoPlan = async (
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  const { companyId } = req.user;

  if (req.user.profile === "super" || req.user.super) {
    return next();
  }

  const company = await Company.findByPk(companyId, {
    include: [{ model: Plan, as: "plan", attributes: ["id", "useCopiloto"] }]
  });

  if (!company?.plan?.useCopiloto) {
    throw new AppError("ERR_COPILOTO_PLAN_NOT_ALLOWED", 403);
  }

  return next();
};

export default requireCopilotoPlan;
