import { Request, Response, NextFunction } from "express";
import Company from "../models/Company";
import Plan from "../models/Plan";
import AppError from "../errors/AppError";

// Computador do Agente (live screen) é um módulo premium liberado por plano
// pelo super admin — em produção inicial só a empresa própria tem o toggle
// ligado. Super admin sempre passa (bypass), padrão do requireCopilotoPlan.
const requireAgentComputerPlan = async (
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  const { companyId } = req.user;

  if (req.user.profile === "super" || req.user.super) {
    return next();
  }

  const company = await Company.findByPk(companyId, {
    include: [{ model: Plan, as: "plan", attributes: ["id", "useAgentComputer"] }]
  });

  if (!company?.plan?.useAgentComputer) {
    throw new AppError("ERR_AGENT_COMPUTER_PLAN_NOT_ALLOWED", 403);
  }

  return next();
};

export default requireAgentComputerPlan;
