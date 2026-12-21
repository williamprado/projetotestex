import Opportunity from "../../models/Opportunity";
import PipelineStage from "../../models/PipelineStage";
import AppError from "../../errors/AppError";
import MoveOpportunityService from "./MoveOpportunityService";
import logger from "../../utils/logger";

interface Request {
  companyId: number;
  userId: number;
  profile: string;
  fromStageId: number;
  toStageId: number;
  ownerUserId?: number;
  viewMode?: string;
}

export default async function BulkMoveOpportunitiesService({
  companyId, userId, profile, fromStageId, toStageId, ownerUserId, viewMode
}: Request): Promise<{ total: number; moved: number; failed: number }> {
  if (![fromStageId, toStageId].every(id => Number.isSafeInteger(id) && id > 0) || fromStageId === toStageId) {
    throw new AppError("Escolha uma etapa de destino diferente da origem.", 400);
  }
  if (ownerUserId !== undefined && (!Number.isSafeInteger(ownerUserId) || ownerUserId <= 0)) {
    throw new AppError("Responsável inválido.", 400);
  }
  const source = await PipelineStage.findOne({ where: { id: fromStageId, companyId } });
  if (!source) throw new AppError("Etapa de origem não encontrada.", 404);
  const destination = await PipelineStage.findOne({
    where: { id: toStageId, companyId, pipelineId: source.pipelineId }
  });
  if (!destination) throw new AppError("Etapa de destino não encontrada neste funil.", 404);

  const where: any = { companyId, pipelineId: source.pipelineId, stageId: fromStageId, status: "OPEN" };
  if (profile !== "admin") where.assignedUserId = userId;
  else if (ownerUserId) where.assignedUserId = ownerUserId;
  else if (viewMode === "personal") where.assignedUserId = userId;

  // Snapshot all IDs, including cards not loaded by the paginated board.
  // Each movement retains the existing history, lead sync and automation flow.
  const opportunities = await Opportunity.findAll({ where, attributes: ["id"], order: [["id", "ASC"]] });
  let moved = 0;
  let failed = 0;
  for (const opportunity of opportunities) {
    try {
      await MoveOpportunityService({
        opportunityId: opportunity.id, companyId, toStageId,
        expectedFromStageId: fromStageId, movedBy: "USER", reason: "Movimentação em massa"
      });
      moved++;
    } catch (_) {
      // Preserve successes and report partial failures; a retry selects only
      // records still in the source stage, avoiding repeated automations.
      failed++;
      logger.warn(`[BulkMoveOpportunities] Movement not completed: company=${companyId} opportunity=${opportunity.id} from=${fromStageId} to=${toStageId}`);
    }
  }
  return { total: opportunities.length, moved, failed };
}
