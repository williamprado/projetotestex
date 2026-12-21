import { QueryInterface } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "Whatsapps"
        ADD COLUMN IF NOT EXISTS "zernioAccountId" VARCHAR(255);

      CREATE INDEX IF NOT EXISTS "whatsapps_zernio_account_idx"
        ON "Whatsapps" ("zernioAccountId", "companyId");
    `);
  },

  down: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.query(`
      DROP INDEX IF EXISTS "whatsapps_zernio_account_idx";

      ALTER TABLE "Whatsapps"
        DROP COLUMN IF EXISTS "zernioAccountId";
    `);
  }
};
