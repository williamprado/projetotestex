import { QueryInterface } from "sequelize";

// Loja de créditos de IA (modelo de negócio por compra de créditos):
// - AiCreditPackages: pacotes cadastrados pelo superadmin (nome, créditos, preço)
// - AiCreditPurchases: compras dos tenants (pending -> paid via webhook do gateway)
// - Companies.aiCreditsPurchased: saldo comprado ACUMULÁVEL (não zera à meia-noite,
//   diferente da cota diária aiCreditsUsed/aiDailyCredits do plano)
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS "AiCreditPackages" (
        id           SERIAL PRIMARY KEY,
        name         VARCHAR(120) NOT NULL,
        description  TEXT,
        credits      INTEGER NOT NULL DEFAULT 0,
        price        NUMERIC(10,2) NOT NULL DEFAULT 0,
        active       BOOLEAN NOT NULL DEFAULT TRUE,
        highlight    BOOLEAN NOT NULL DEFAULT FALSE,
        "sortOrder"  INTEGER NOT NULL DEFAULT 0,
        "createdAt"  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt"  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "AiCreditPurchases" (
        id                    SERIAL PRIMARY KEY,
        "companyId"           INTEGER NOT NULL REFERENCES "Companies"(id) ON DELETE CASCADE,
        "packageId"           INTEGER REFERENCES "AiCreditPackages"(id) ON DELETE SET NULL,
        "userId"              INTEGER,
        credits               INTEGER NOT NULL DEFAULT 0,
        value                 NUMERIC(10,2) NOT NULL DEFAULT 0,
        status                VARCHAR(20) NOT NULL DEFAULT 'pending',
        provider              VARCHAR(30),
        "paymentLink"         TEXT,
        "paymentExternalId"   VARCHAR(255),
        "externalReference"   VARCHAR(120) UNIQUE,
        "paidAt"              TIMESTAMPTZ,
        metadata              JSONB,
        "createdAt"           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt"           TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_ai_credit_purchases_company
        ON "AiCreditPurchases" ("companyId", status);

      ALTER TABLE "Companies"
        ADD COLUMN IF NOT EXISTS "aiCreditsPurchased" INTEGER NOT NULL DEFAULT 0;
    `);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "Companies" DROP COLUMN IF EXISTS "aiCreditsPurchased";
      DROP TABLE IF EXISTS "AiCreditPurchases";
      DROP TABLE IF EXISTS "AiCreditPackages";
    `);
  }
};
