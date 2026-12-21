import { QueryInterface } from "sequelize";

// Fatura universal:
// - lead_id: fatura pode ser gerada para LEAD (não só cliente convertido)
// - forma_pagamento: pix | cartao | boleto
// - auto_gerar: recorrência automática (cron gera o próximo ciclo 3 dias
//   antes do vencimento); proxima_gerada marca ciclos já renovados
// - client_id deixa de ser obrigatório (lead OU cliente)
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "financeiro_faturas"
        ADD COLUMN IF NOT EXISTS "lead_id" BIGINT NULL REFERENCES "crm_leads"(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS "forma_pagamento" VARCHAR(20) NULL,
        ADD COLUMN IF NOT EXISTS "auto_gerar" BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS "proxima_gerada" BOOLEAN NOT NULL DEFAULT FALSE;

      ALTER TABLE "financeiro_faturas" ALTER COLUMN "client_id" DROP NOT NULL;

      CREATE INDEX IF NOT EXISTS idx_financeiro_faturas_lead
        ON "financeiro_faturas" ("lead_id");
    `);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "financeiro_faturas"
        DROP COLUMN IF EXISTS "proxima_gerada",
        DROP COLUMN IF EXISTS "auto_gerar",
        DROP COLUMN IF EXISTS "forma_pagamento",
        DROP COLUMN IF EXISTS "lead_id";
    `);
  }
};
