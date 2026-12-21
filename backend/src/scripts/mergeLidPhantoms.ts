import "../bootstrap";
import "../database";

import MergeLidPhantomContactsService from "../services/ContactServices/MergeLidPhantomContactsService";
import logger from "../utils/logger";

/**
 * Consolida contatos duplicados criados por endereçamento LID.
 *
 * Uso:
 *   node dist/scripts/mergeLidPhantoms.js                      # simulação (dry-run)
 *   LID_MERGE_APPLY=true node dist/scripts/mergeLidPhantoms.js # aplica
 *
 * Variáveis opcionais:
 *   LID_MERGE_APPLY       "true" para aplicar (qualquer outro valor = dry-run)
 *   LID_MERGE_COMPANY_ID  limita a uma empresa
 *   LID_MERGE_LID         limita a um LID específico
 *   LID_MERGE_LIMIT_GROUPS limite de grupos processados (nunca corta um grupo)
 *
 * A consolidação sempre respeita a empresa de cada contato: grupos são
 * formados por (companyId, LID), então nunca move dados entre tenants.
 */
const parsePositiveInt = (name: string, value?: string): number | undefined => {
  if (value === undefined || value.trim() === "") return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} deve ser um inteiro positivo (recebido: "${value}")`);
  }
  return parsed;
};

const run = async (): Promise<void> => {
  const apply = String(process.env.LID_MERGE_APPLY || "").toLowerCase() === "true";
  const companyId = parsePositiveInt(
    "LID_MERGE_COMPANY_ID",
    process.env.LID_MERGE_COMPANY_ID
  );
  const limitGroups = parsePositiveInt(
    "LID_MERGE_LIMIT_GROUPS",
    process.env.LID_MERGE_LIMIT_GROUPS
  );
  const lid = process.env.LID_MERGE_LID || undefined;

  logger.info(
    `[mergeLidPhantoms] Iniciando (${apply ? "APLICANDO" : "dry-run"}) companyId=${companyId ?? "todas"} lid=${lid ?? "todos"} limitGroups=${limitGroups ?? "sem limite"}`
  );

  const report = await MergeLidPhantomContactsService({
    companyId,
    lid,
    limitGroups,
    dryRun: !apply
  });

  const resumo = {
    modo: report.dryRun ? "dry-run" : "aplicado",
    contatosAnalisados: report.scannedContacts,
    gruposLid: report.scannedGroups,
    gruposConsolidados: report.mergedGroups,
    contatosRemovidos: report.deletedContacts,
    referenciasMovidas: report.movedReferences,
    ignorados: report.skipped.length
  };

  console.log(
    JSON.stringify(
      { resumo, entries: report.entries, skipped: report.skipped },
      null,
      2
    )
  );

  if (report.dryRun && report.mergedGroups > 0) {
    console.log(
      "\nSimulação apenas — nenhum dado foi alterado. Rode com LID_MERGE_APPLY=true para aplicar."
    );
  }
};

run()
  .then(() => process.exit(0))
  .catch(error => {
    logger.error("[mergeLidPhantoms] Erro ao consolidar contatos", error);
    process.exit(1);
  });
