import BullQueues from "../../libs/queue";
import CompanyKnowledgeSource from "../../models/CompanyKnowledgeSource";
import AppError from "../../errors/AppError";
import sequelize from "../../database";
import { QueryTypes } from "sequelize";
import logger from "../../utils/logger";

export const enqueueCompanyKnowledgeIndex = async (source: CompanyKnowledgeSource, enqueueKey = "auto"): Promise<boolean> => {
  const companyId = Number(source.companyId);
  const sourceId = Number(source.id);
  const sourceUpdatedAt = new Date(source.updatedAt).toISOString();
  try {
    await BullQueues.add("companyKnowledgeIndexQueue", { companyId, sourceId, sourceUpdatedAt }, {
      jobId: `ck_${companyId}_${sourceId}_${new Date(source.updatedAt).getTime()}_${enqueueKey}`,
      attempts: 3,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: true,
      removeOnFail: false
    });
    return true;
  } catch (error: any) {
    await CompanyKnowledgeSource.update({
      knowledgeIndexStatus: "failed",
      knowledgeIndexError: "Fila de indexação indisponível. Use Reindexar para tentar novamente."
    }, { where: { id: sourceId, companyId, updatedAt: source.updatedAt } }).catch(() => undefined);
    logger.warn(`[CompanyKnowledge] não foi possível enfileirar a fonte ${sourceId} da empresa ${companyId}: ${error?.message || "erro na fila"}`);
    return false;
  }
};

const KNOWLEDGE_BACKFILL_BATCH_SIZE = 10;

export const requestCompanyKnowledgeBackfill = async (companyId: number) => {
  const candidates: Array<{ id: number }> = await sequelize.query(`
    SELECT s.id
    FROM "CompanyKnowledgeSources" s
    WHERE s."companyId" = :companyId AND s.active = true
      AND s."knowledgeIndexStatus" IN ('not_indexed', 'ready')
      AND NOT EXISTS (
        SELECT 1 FROM company_knowledge_chunks c
        WHERE c.company_id = s."companyId" AND c.source_id = s.id
          AND c.source_updated_at = s."updatedAt"
      )
    ORDER BY s."createdAt" ASC, s.id ASC
    LIMIT :limit`, {
    replacements: { companyId, limit: KNOWLEDGE_BACKFILL_BATCH_SIZE + 1 },
    type: QueryTypes.SELECT
  });

  const hasMore = candidates.length > KNOWLEDGE_BACKFILL_BATCH_SIZE;
  const batch = candidates.slice(0, KNOWLEDGE_BACKFILL_BATCH_SIZE);
  let queued = 0;
  let skipped = 0;
  let queueUnavailable = false;

  for (const candidate of batch) {
    const source = await CompanyKnowledgeSource.findOne({ where: { id: candidate.id, companyId, active: true } });
    if (!source || !["not_indexed", "ready"].includes(source.knowledgeIndexStatus)) {
      skipped += 1;
      continue;
    }
    const previousStatus = source.knowledgeIndexStatus;
    const [claimed] = await CompanyKnowledgeSource.update({ knowledgeIndexStatus: "pending", knowledgeIndexError: null }, {
      where: { id: source.id, companyId, active: true, updatedAt: source.updatedAt, knowledgeIndexStatus: previousStatus },
      silent: true
    });
    if (!claimed) {
      skipped += 1;
      continue;
    }
    await source.reload();
    if (!(await enqueueCompanyKnowledgeIndex(source))) {
      queueUnavailable = true;
      break;
    }
    queued += 1;
  }

  const remaining: Array<{ count: number }> = await sequelize.query(`
    SELECT COUNT(*)::int AS count
    FROM "CompanyKnowledgeSources" s
    WHERE s."companyId" = :companyId AND s.active = true
      AND s."knowledgeIndexStatus" IN ('not_indexed', 'ready')
      AND NOT EXISTS (
        SELECT 1 FROM company_knowledge_chunks c
        WHERE c.company_id = s."companyId" AND c.source_id = s.id
          AND c.source_updated_at = s."updatedAt"
      )`, { replacements: { companyId }, type: QueryTypes.SELECT });

  return { queued, skipped, hasMore: Number(remaining[0]?.count || 0) > 0, queueUnavailable, batchSize: KNOWLEDGE_BACKFILL_BATCH_SIZE };
};

export const requestCompanyKnowledgeReindex = async (companyId: number, sourceId: number) => {
  const source = await CompanyKnowledgeSource.findOne({ where: { id: sourceId, companyId, active: true } });
  if (!source) throw new AppError("Fonte ativa não encontrada nesta empresa.", 404);
  if (source.knowledgeIndexStatus === "pending" || source.knowledgeIndexStatus === "processing") {
    return { sourceId, indexStatus: source.knowledgeIndexStatus, indexedChunks: 0 };
  }
  const [updated] = await CompanyKnowledgeSource.update({ knowledgeIndexStatus: "pending", knowledgeIndexError: null }, {
    where: {
      id: sourceId, companyId, active: true, updatedAt: source.updatedAt,
      knowledgeIndexStatus: source.knowledgeIndexStatus
    },
    silent: true
  });
  if (!updated) {
    await source.reload();
    return { sourceId, indexStatus: source.knowledgeIndexStatus, indexedChunks: 0 };
  }
  await source.reload();
  // A unique manual key permits retrying a failed Bull job whose stable
  // automatic jobId is retained in Redis (removeOnFail=false).
  await enqueueCompanyKnowledgeIndex(source, `manual_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  await source.reload();
  if (source.knowledgeIndexStatus === "failed") {
    throw new AppError(source.knowledgeIndexError || "Não foi possível adicionar a fonte à fila de indexação.", 503);
  }
  return {
    sourceId,
    indexStatus: source.knowledgeIndexStatus,
    indexedChunks: 0
  };
};
