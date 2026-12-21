import { QueryInterface } from "sequelize";
export default {
  up: async (q: QueryInterface): Promise<void> => {
    await q.sequelize.transaction(async (transaction) => {
      await q.sequelize.query(
        `
        ALTER TABLE "GroupCampaigns" ADD COLUMN "reportDeletedAt" TIMESTAMPTZ;
        CREATE TABLE group_retention_settings (
          company_id INTEGER PRIMARY KEY REFERENCES "Companies"(id) ON DELETE CASCADE,
          report_days INTEGER NOT NULL DEFAULT 30 CHECK (report_days IN (30,90,180)),
          history_days INTEGER NOT NULL DEFAULT 30 CHECK (history_days IN (30,90,180))
        );
        CREATE INDEX group_logs_retention ON "GroupCampaignLogs" ("createdAt",id);
        CREATE INDEX group_reports_retention ON "GroupCampaigns" (status,"completedAt",id);
      `,
        { transaction }
      );
    });
  },
  down: async (q: QueryInterface): Promise<void> => {
    await q.sequelize.transaction(async (transaction) => {
      await q.sequelize.query(
        `DROP TABLE group_retention_settings;
        DROP INDEX group_logs_retention; DROP INDEX group_reports_retention;
        ALTER TABLE "GroupCampaigns" DROP COLUMN "reportDeletedAt";`,
        { transaction }
      );
    });
  }
};
