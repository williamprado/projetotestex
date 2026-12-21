import { Request, Response } from "express";
import { getAiAnalytics } from "../services/AIAnalyticsService/GetAiAnalyticsService";
import { getSuperAdminAiUsage } from "../services/AIAnalyticsService/GetSuperAdminAiUsageService";
import AppError from "../errors/AppError";

export const workspaceAnalytics = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { startDate, endDate } = req.query;

  const data = await getAiAnalytics({
    companyId,
    startDate: startDate ? String(startDate) : undefined,
    endDate: endDate ? String(endDate) : undefined
  });

  return res.status(200).json(data);
};

export const superAdminAnalytics = async (req: Request, res: Response): Promise<Response> => {
  const user = req.user as any;
  if (user?.profile !== "admin" && user?.super !== true) {
    throw new AppError("Acesso restrito ao Super Admin.", 403);
  }

  const { startDate, endDate } = req.query;

  const data = await getSuperAdminAiUsage({
    startDate: startDate ? String(startDate) : undefined,
    endDate: endDate ? String(endDate) : undefined
  });

  return res.status(200).json(data);
};
