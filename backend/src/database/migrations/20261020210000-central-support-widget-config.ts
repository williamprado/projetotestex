import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) =>
    queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.addColumn(
        "SupportChannels",
        "widgetConfig",
        {
          type: DataTypes.JSONB,
          allowNull: false,
          defaultValue: {}
        },
        { transaction }
      );
      await queryInterface.sequelize.query(
        'CREATE TABLE "CentralSupportPublicationBackup" ("channelId" INTEGER PRIMARY KEY)',
        { transaction }
      );
      // Older installs could have published a tenant channel. Such a channel
      // must not prevent the legitimate Super Admin channel from being available.
      await queryInterface.sequelize.query(
        `
        INSERT INTO "CentralSupportPublicationBackup" ("channelId")
        SELECT sc.id FROM "SupportChannels" sc
        WHERE sc.enabled=true AND sc."internalGlobal"=false
        AND EXISTS(SELECT 1 FROM "Users" u WHERE u."companyId"=sc."companyId" AND u.super=true)
        AND NOT EXISTS(SELECT 1 FROM "SupportChannels" current
          WHERE current.enabled=true AND current."internalGlobal"=true
          AND EXISTS(SELECT 1 FROM "Users" u WHERE u."companyId"=current."companyId" AND u.super=true))
        ORDER BY sc.id LIMIT 1`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        'UPDATE "SupportChannels" SET "internalGlobal"=true,"updatedAt"=NOW() WHERE id IN (SELECT "channelId" FROM "CentralSupportPublicationBackup")',
        { transaction }
      );
    }),
  down: async (queryInterface: QueryInterface) =>
    queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.sequelize.query(
        'UPDATE "SupportChannels" SET "internalGlobal"=false,"updatedAt"=NOW() WHERE id IN (SELECT "channelId" FROM "CentralSupportPublicationBackup")',
        { transaction }
      );
      await queryInterface.sequelize.query(
        'DROP TABLE "CentralSupportPublicationBackup"',
        { transaction }
      );
      await queryInterface.removeColumn("SupportChannels", "widgetConfig", {
        transaction
      });
    })
};
