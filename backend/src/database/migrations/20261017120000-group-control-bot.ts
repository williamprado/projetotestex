import { QueryInterface } from "sequelize";

export default {
  up: async (q: QueryInterface): Promise<void> => {
    await q.sequelize.transaction(async (transaction) => {
      await q.sequelize.query(
        `
        ALTER TABLE "GroupCampaignLogs" ALTER COLUMN "campaignId" DROP NOT NULL;
        CREATE TABLE group_control_settings (
          company_id INTEGER PRIMARY KEY REFERENCES "Companies"(id) ON DELETE CASCADE,
          whatsapp_id INTEGER NOT NULL REFERENCES "Whatsapps"(id) ON DELETE CASCADE,
          owner_id INTEGER REFERENCES "Users"(id) ON DELETE SET NULL,
          enabled BOOLEAN NOT NULL DEFAULT false,
          allowed_numbers JSONB NOT NULL DEFAULT '[]', group_ids JSONB NOT NULL DEFAULT '[]',
          allow_changes BOOLEAN NOT NULL DEFAULT false,
          welcome_text TEXT NOT NULL DEFAULT '', capture_leads BOOLEAN NOT NULL DEFAULT false,
          replies JSONB NOT NULL DEFAULT '[]', updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE group_control_events (
          event_key VARCHAR(64) PRIMARY KEY,
          company_id INTEGER NOT NULL REFERENCES "Companies"(id) ON DELETE CASCADE,
          whatsapp_id INTEGER NOT NULL REFERENCES "Whatsapps"(id) ON DELETE CASCADE,
          sender VARCHAR(30) NOT NULL,
          kind VARCHAR(20) NOT NULL,
          payload JSONB, token VARCHAR(20), consumed BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX group_control_events_lookup ON group_control_events(company_id, whatsapp_id, sender, created_at);
        CREATE INDEX group_control_events_retention ON group_control_events(company_id, created_at);
      `,
        { transaction }
      );
    });
  },
  down: async (q: QueryInterface): Promise<void> => {
    await q.sequelize.transaction(async (transaction) => {
      await q.sequelize.query(
        `DROP TABLE group_control_events; DROP TABLE group_control_settings;
        DELETE FROM "GroupCampaignLogs" WHERE "campaignId" IS NULL;
        ALTER TABLE "GroupCampaignLogs" ALTER COLUMN "campaignId" SET NOT NULL;`,
        { transaction }
      );
    });
  }
};
