import AIUsageLog from "../../models/AIUsageLog";
import Company from "../../models/Company";
import Plan from "../../models/Plan";
import { Op, Sequelize } from "sequelize";

interface GetSuperAdminAiUsageParams {
  startDate?: string;
  endDate?: string;
}

export const getSuperAdminAiUsage = async ({
  startDate,
  endDate
}: GetSuperAdminAiUsageParams = {}) => {
  const whereCondition: any = {};

  if (startDate && endDate) {
    whereCondition.createdAt = {
      [Op.between]: [new Date(startDate), new Date(endDate)]
    };
  }

  const logs = await AIUsageLog.findAll({
    where: whereCondition,
    include: [
      {
        model: Company,
        as: "company",
        attributes: ["id", "name"],
        include: [{ model: Plan, as: "plan", attributes: ["id", "name"] }]
      }
    ],
    order: [["createdAt", "DESC"]]
  });

  const totalCalls = logs.length;
  let successCalls = 0;
  let errorCalls = 0;
  let totalCreditsConsumed = 0;

  const providerBreakdown: Record<string, { calls: number; credits: number }> = {};
  const requestTypeBreakdown: Record<string, number> = {};
  const companyUsageMap: Record<number, { companyName: string; planName: string; calls: number; credits: number }> = {};

  logs.forEach(log => {
    if (log.status === "success") successCalls++;
    else errorCalls++;

    const credits = log.creditsConsumed || 0;
    totalCreditsConsumed += credits;

    // Provider breakdown
    const p = log.provider || "unknown";
    if (!providerBreakdown[p]) {
      providerBreakdown[p] = { calls: 0, credits: 0 };
    }
    providerBreakdown[p].calls++;
    providerBreakdown[p].credits += credits;

    // RequestType breakdown
    const rt = log.requestType || "general";
    requestTypeBreakdown[rt] = (requestTypeBreakdown[rt] || 0) + 1;

    // Company breakdown
    const cId = log.companyId;
    if (cId) {
      if (!companyUsageMap[cId]) {
        companyUsageMap[cId] = {
          companyName: log.company?.name || `Empresa ${cId}`,
          planName: log.company?.plan?.name || "Sem plano",
          calls: 0,
          credits: 0
        };
      }
      companyUsageMap[cId].calls++;
      companyUsageMap[cId].credits += credits;
    }
  });

  const topCompanies = Object.values(companyUsageMap)
    .sort((a, b) => b.credits - a.credits)
    .slice(0, 10);

  return {
    totalCalls,
    successCalls,
    errorCalls,
    successRate: totalCalls > 0 ? Math.round((successCalls / totalCalls) * 100) : 100,
    totalCreditsConsumed,
    providerBreakdown,
    requestTypeBreakdown,
    topCompanies,
    recentLogs: logs.slice(0, 50)
  };
};
