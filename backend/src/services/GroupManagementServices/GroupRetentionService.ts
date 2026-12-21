import { QueryTypes } from "sequelize";
import sequelize from "../../database";
import AppError from "../../errors/AppError";
const FINISHED = "('SENT','FAILED','CANCELED')";
export const retentionInput = (body: any) => {
  if (
    !["history", "report"].includes(body?.kind) ||
    ![30, 90, 180].includes(body?.days)
  )
    throw new AppError(
      "Selecione histórico ou relatórios e um prazo de 30, 90 ou 180 dias.",
      400
    );
  return { kind: body.kind as "history" | "report", days: body.days as number };
};
export const getRetention = async (companyId: number) => {
  const result: any[] = await sequelize.query(
    "SELECT report_days,history_days FROM group_retention_settings WHERE company_id=:companyId",
    { replacements: { companyId }, type: QueryTypes.SELECT }
  );
  return result[0] || { report_days: 30, history_days: 30 };
};
export const setRetention = async (companyId: number, body: any) => {
  const { kind, days } = retentionInput(body);
  const column = kind === "history" ? "history_days" : "report_days";
  await sequelize.query(
    `INSERT INTO group_retention_settings(company_id,${column}) VALUES (:companyId,:days)
    ON CONFLICT(company_id) DO UPDATE SET ${column}=EXCLUDED.${column}`,
    { replacements: { companyId, days } }
  );
  return getRetention(companyId);
};
export const removeReports = async (companyId: number, ids: unknown) => {
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 500 ||
    ids.some((id) => !Number.isSafeInteger(id) || id <= 0)
  )
    throw new AppError("Selecione de 1 a 500 relatórios válidos.", 400);
  const result: any[] = await sequelize.query(
    `UPDATE "GroupCampaigns" SET "reportDeletedAt"=now()
    WHERE "companyId"=:companyId AND id IN (:ids) AND status IN ${FINISHED}
    AND NOT (status='SENT' AND COALESCE("recurrenceRule",'none') IN ('daily','weekly'))
    AND "reportDeletedAt" IS NULL RETURNING id`,
    { replacements: { companyId, ids }, type: QueryTypes.SELECT }
  );
  return result.length;
};

// Global maintenance: tenant-specific policies, bounded batches, no provider calls.
export const sweepGroupRetention = async () => {
  return sequelize.transaction(async (transaction) => {
    const options = { transaction, type: QueryTypes.SELECT };
    const locked: any[] = await sequelize.query(
      "SELECT pg_try_advisory_xact_lock(17018, 30180) AS locked",
      options
    );
    if (!locked[0]?.locked) return;
    await sequelize.query(
      `WITH expired AS (
      SELECT c.id FROM "GroupCampaigns" c LEFT JOIN group_retention_settings s ON s.company_id=c."companyId"
      WHERE c.status IN ${FINISHED} AND c."reportDeletedAt" IS NULL
      AND NOT (c.status='SENT' AND COALESCE(c."recurrenceRule",'none') IN ('daily','weekly'))
      AND COALESCE(c."completedAt",c."updatedAt") < now()-COALESCE(s.report_days,30)*interval '1 day'
      ORDER BY c.id LIMIT 100 FOR UPDATE OF c SKIP LOCKED
    ) UPDATE "GroupCampaigns" c SET "reportDeletedAt"=now() FROM expired e WHERE c.id=e.id RETURNING c.id`,
      options
    );
    await sequelize.query(
      `WITH expired AS (
      SELECT t.id FROM "GroupCampaignTargets" t JOIN "GroupCampaigns" c ON c.id=t."campaignId" AND c."companyId"=t."companyId"
      WHERE c."reportDeletedAt" IS NOT NULL AND c.status IN ${FINISHED}
      AND NOT (c.status='SENT' AND COALESCE(c."recurrenceRule",'none') IN ('daily','weekly'))
      ORDER BY t.id LIMIT 500 FOR UPDATE OF t SKIP LOCKED
    ) DELETE FROM "GroupCampaignTargets" t USING expired e WHERE t.id=e.id RETURNING t.id`,
      options
    );
    await sequelize.query(
      `WITH expired AS (
      SELECT l.id FROM "GroupCampaignLogs" l LEFT JOIN group_retention_settings s ON s.company_id=l."companyId"
      WHERE l."createdAt" < now()-COALESCE(s.history_days,30)*interval '1 day'
      ORDER BY l."createdAt",l.id LIMIT 500 FOR UPDATE OF l SKIP LOCKED
    ) DELETE FROM "GroupCampaignLogs" l USING expired e WHERE l.id=e.id RETURNING l.id`,
      options
    );
  });
};
