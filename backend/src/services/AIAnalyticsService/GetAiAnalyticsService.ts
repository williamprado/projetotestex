import ConversationAnalysis from "../../models/ConversationAnalysis";
import AIUsageLog from "../../models/AIUsageLog";
import Ticket from "../../models/Ticket";
import Contact from "../../models/Contact";
import { Op } from "sequelize";

interface GetAiAnalyticsParams {
  companyId: number;
  startDate?: string;
  endDate?: string;
}

export const getAiAnalytics = async ({
  companyId,
  startDate,
  endDate
}: GetAiAnalyticsParams) => {
  const whereCondition: any = { companyId };

  if (startDate && endDate) {
    whereCondition.createdAt = {
      [Op.between]: [new Date(startDate), new Date(endDate)]
    };
  }

  const analyses = await ConversationAnalysis.findAll({
    where: whereCondition,
    include: [
      {
        model: Ticket,
        as: "ticket",
        attributes: ["id", "status", "userId"],
        include: [{ model: Contact, as: "contact", attributes: ["id", "name", "number"] }]
      }
    ],
    order: [["createdAt", "DESC"]]
  });

  const totalAnalyses = analyses.length;
  let scoreSum = 0;
  let hotLeadsCount = 0;
  let warmLeadsCount = 0;
  let coldLeadsCount = 0;
  const sentimentDistribution = { positive: 0, neutral: 0, negative: 0, mixed: 0 };

  analyses.forEach(item => {
    scoreSum += item.score || 0;
    if (item.classification === "hot") hotLeadsCount++;
    else if (item.classification === "warm") warmLeadsCount++;
    else coldLeadsCount++;

    if (item.sentiment && sentimentDistribution[item.sentiment as keyof typeof sentimentDistribution] !== undefined) {
      sentimentDistribution[item.sentiment as keyof typeof sentimentDistribution]++;
    }
  });

  const avgScore = totalAnalyses > 0 ? Math.round(scoreSum / totalAnalyses) : 0;

  // AI Usage Log metrics for this company
  const usageLogs = await AIUsageLog.findAll({
    where: whereCondition
  });

  const totalCredits = usageLogs.reduce((acc, log) => acc + (log.creditsConsumed || 0), 0);

  return {
    totalAnalyses,
    avgScore,
    leadDistribution: {
      hot: hotLeadsCount,
      warm: warmLeadsCount,
      cold: coldLeadsCount
    },
    sentimentDistribution,
    totalCredits,
    recentAnalyses: analyses.slice(0, 15)
  };
};
