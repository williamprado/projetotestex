import { QueryInterface } from "sequelize";

// API Canais (hub Zernio): o superadmin cadastra POR EMPRESA a API key do
// Zernio (multitenant manual — uma conta Zernio por empresa, 2 canais free),
// os canais liberados (whatsapp/instagram/facebook) e o limite de contas.
// Plans.useApiCanais libera o recurso no plano da empresa.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS "company_channel_hub_settings" (
        id               SERIAL PRIMARY KEY,
        "companyId"      INTEGER NOT NULL UNIQUE REFERENCES "Companies"(id) ON DELETE CASCADE,
        "apiKey"         TEXT NOT NULL,
        channels         JSONB NOT NULL DEFAULT '[]',
        "accountLimit"   INTEGER NOT NULL DEFAULT 2,
        active           BOOLEAN NOT NULL DEFAULT TRUE,
        "zernioProfileId" VARCHAR(255),
        metadata         JSONB,
        "createdAt"      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt"      TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE "Plans"
        ADD COLUMN IF NOT EXISTS "useApiCanais" BOOLEAN NOT NULL DEFAULT FALSE;
    `);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "Plans" DROP COLUMN IF EXISTS "useApiCanais";
      DROP TABLE IF EXISTS "company_channel_hub_settings";
    `);
  }
};
