import { Op } from "sequelize";
import moment from "moment";
import Ticket from "../../models/Ticket";
import Opportunity from "../../models/Opportunity";
import AiFollowUpRun from "../../models/AiFollowUpRun";
import AiFollowUpTask from "../../models/AiFollowUpTask";
import { getOrCreatePolicy, serializePolicy, startOfLocalDay } from "./AiFollowUpPolicyService";
import { ACTIVE_TASK_STATUSES } from "./AiFollowUpAnalysisService";

// Dashboard do follow-up autônomo.
export const getAiFollowUpOverview = async (companyId: number, days = 30) => {
  const since = moment().subtract(days, "days").toDate();
  const policy = await getOrCreatePolicy(companyId);
  const startOfToday = startOfLocalDay(policy.timezone);

  const [
    openTickets,
    needFollowUp,
    awaitingApproval,
    sentToday,
    sentPeriod,
    respondedPeriod,
    wonAfterFollowUp,
    dismissedPeriod,
    handoffPeriod,
    wonPeriod,
    lostPeriod,
    openOpportunities,
    lastRuns
  ] = await Promise.all([
    Ticket.count({ where: { companyId, status: { [Op.in]: ["open", "pending"] }, isGroup: false } }),
    AiFollowUpTask.count({ where: { companyId, status: { [Op.in]: ACTIVE_TASK_STATUSES } } }),
    AiFollowUpTask.count({ where: { companyId, status: "awaiting_approval" } }),
    AiFollowUpTask.count({
      where: { companyId, status: { [Op.in]: ["sent", "responded", "won"] }, sentAt: { [Op.gte]: startOfToday } }
    }),
    AiFollowUpTask.count({
      where: { companyId, status: { [Op.in]: ["sent", "responded", "won"] }, sentAt: { [Op.gte]: since } }
    }),
    AiFollowUpTask.count({
      where: { companyId, status: { [Op.in]: ["responded", "won"] }, sentAt: { [Op.gte]: since } }
    }),
    AiFollowUpTask.count({ where: { companyId, status: "won", sentAt: { [Op.gte]: since } } }),
    AiFollowUpTask.count({
      where: { companyId, status: "dismissed", decision: { [Op.in]: ["wait", "skip"] }, createdAt: { [Op.gte]: since } }
    }),
    AiFollowUpTask.count({ where: { companyId, decision: "handoff", createdAt: { [Op.gte]: since } } }),
    Opportunity.count({ where: { companyId, status: "WON", updatedAt: { [Op.gte]: since } } }).catch(() => 0),
    Opportunity.count({ where: { companyId, status: "LOST", updatedAt: { [Op.gte]: since } } }).catch(() => 0),
    Opportunity.count({ where: { companyId, status: "OPEN" } }).catch(() => 0),
    AiFollowUpRun.findAll({ where: { companyId }, order: [["startedAt", "DESC"]], limit: 6 })
  ]);

  const responseRate = sentPeriod ? Math.round((respondedPeriod / sentPeriod) * 100) : 0;

  return {
    periodDays: days,
    policy: serializePolicy(policy),
    cards: {
      openTickets,
      openOpportunities,
      needFollowUp,
      awaitingApproval,
      sentToday,
      sentPeriod,
      respondedPeriod,
      responseRate,
      wonAfterFollowUp,
      wonPeriod,
      lostPeriod,
      dismissedPeriod,
      handoffPeriod
    },
    lastRuns: lastRuns.map(run => ({
      id: run.id,
      kind: run.kind,
      trigger: run.trigger,
      status: run.status,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      scanned: run.scanned,
      analyzed: run.analyzed,
      created: run.created,
      sent: run.sent,
      skipped: run.skipped,
      failed: run.failed,
      summary: run.summary
    }))
  };
};
