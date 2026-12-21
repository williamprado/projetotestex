import { QueryInterface } from "sequelize";

// Publish the existing Super Admin support channel requested for the installed
// system. Record only the changed ID so rollback preserves pre-existing flags.
module.exports = {
  up: async (queryInterface: QueryInterface) =>
    queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.sequelize.query(
        'CREATE TABLE "SupportWidgetPublicationBackup" ("channelId" INTEGER PRIMARY KEY)',
        { transaction }
      );
      await queryInterface.sequelize.query(
        `
      INSERT INTO "SupportWidgetPublicationBackup" ("channelId")
      SELECT sc.id FROM "SupportChannels" sc
      WHERE sc.enabled=true AND sc."internalGlobal"=false
      AND EXISTS(SELECT 1 FROM "Users" u WHERE u."companyId"=sc."companyId" AND u.super=true)
      AND NOT EXISTS(SELECT 1 FROM "SupportChannels" existing WHERE existing.enabled=true AND existing."internalGlobal"=true)
      ORDER BY sc.id LIMIT 1`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        'UPDATE "SupportChannels" SET "internalGlobal"=true,"updatedAt"=NOW() WHERE id IN (SELECT "channelId" FROM "SupportWidgetPublicationBackup")',
        { transaction }
      );
    }),
  down: async (queryInterface: QueryInterface) =>
    queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.sequelize.query(
        'UPDATE "SupportChannels" SET "internalGlobal"=false,"updatedAt"=NOW() WHERE id IN (SELECT "channelId" FROM "SupportWidgetPublicationBackup")',
        { transaction }
      );
      await queryInterface.sequelize.query(
        'DROP TABLE "SupportWidgetPublicationBackup"',
        { transaction }
      );
    })
};
