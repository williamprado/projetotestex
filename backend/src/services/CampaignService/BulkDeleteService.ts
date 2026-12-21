import Campaign from "../../models/Campaign";

export interface BulkDeleteResult {
  deleted: number[];
  skipped: { id: number; reason: string }[];
}

// Exclusão em massa de campanhas. Cada id é avaliado por conta própria: uma
// campanha em andamento (ou de outra empresa) é apenas pulada, com o motivo,
// em vez de derrubar a operação inteira — o usuário recebe o resumo do que
// saiu e do que ficou.
const BulkDeleteService = async (
  ids: number[],
  companyId: number | string
): Promise<BulkDeleteResult> => {
  const uniqueIds = Array.from(
    new Set(ids.map(id => Number(id)).filter(id => Number.isInteger(id) && id > 0))
  );

  const result: BulkDeleteResult = { deleted: [], skipped: [] };
  if (!uniqueIds.length) return result;

  const records = await Campaign.findAll({
    where: { id: uniqueIds, companyId }
  });

  const found = new Map(records.map(record => [Number(record.id), record]));

  for (const id of uniqueIds) {
    const record = found.get(id);

    if (!record) {
      result.skipped.push({ id, reason: "Campanha não encontrada." });
      continue;
    }

    if (record.status === "EM_ANDAMENTO") {
      result.skipped.push({ id, reason: "Campanha em andamento." });
      continue;
    }

    // eslint-disable-next-line no-await-in-loop
    await record.destroy();
    result.deleted.push(id);
  }

  return result;
};

export default BulkDeleteService;
