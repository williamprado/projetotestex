import { QueryInterface } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.sequelize.query(`
        ALTER TABLE "company_channel_hub_settings"
          DROP CONSTRAINT IF EXISTS "company_channel_hub_settings_companyId_key";
        CREATE INDEX IF NOT EXISTS "hub_settings_company_idx"
          ON "company_channel_hub_settings" ("companyId");
        ALTER TABLE "Whatsapps" ADD COLUMN IF NOT EXISTS "channelHubSettingId" INTEGER
          REFERENCES "company_channel_hub_settings" (id) ON DELETE SET NULL;
        UPDATE "Whatsapps" w SET "channelHubSettingId" = s.id
          FROM "company_channel_hub_settings" s
          WHERE w."companyId" = s."companyId" AND w."zernioAccountId" IS NOT NULL
          AND w."channelHubSettingId" IS NULL
          AND (SELECT COUNT(*) FROM "company_channel_hub_settings" x WHERE x."companyId" = s."companyId") = 1;
      `, { transaction });
    });
  },
  down: async (queryInterface: QueryInterface) => {
    // Restoring uniqueness fails safely if multiple credentials exist; never discard them.
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.sequelize.query(`
        ALTER TABLE "company_channel_hub_settings" ADD CONSTRAINT
          "company_channel_hub_settings_companyId_key" UNIQUE ("companyId");
        ALTER TABLE "Whatsapps" DROP COLUMN IF EXISTS "channelHubSettingId";
        DROP INDEX IF EXISTS "hub_settings_company_idx";
      `, { transaction });
    });
  }
};
