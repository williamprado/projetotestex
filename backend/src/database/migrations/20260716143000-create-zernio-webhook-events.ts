import { QueryInterface } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS "zernio_webhook_events" (
        id SERIAL PRIMARY KEY,
        "eventId" VARCHAR(255) NOT NULL UNIQUE,
        event VARCHAR(120) NOT NULL,
        "profileId" VARCHAR(255),
        "accountId" VARCHAR(255),
        status VARCHAR(40) NOT NULL DEFAULT 'received',
        payload JSONB NOT NULL,
        "errorMessage" TEXT,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS "zernio_webhook_events_status_idx"
        ON "zernio_webhook_events" (status);

      ALTER TABLE "Whatsapps"
        ADD COLUMN IF NOT EXISTS "zernioAccountId" VARCHAR(255);

      CREATE INDEX IF NOT EXISTS "whatsapps_zernio_account_idx"
        ON "Whatsapps" ("zernioAccountId", "companyId");
    `);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      DROP TABLE IF EXISTS "zernio_webhook_events";
    `);
  }
};
