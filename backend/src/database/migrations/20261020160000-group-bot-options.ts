import { QueryInterface } from "sequelize";

export default {
  up: async (query: QueryInterface): Promise<void> => {
    await query.sequelize.transaction(async transaction => {
      await query.sequelize.query(`
        ALTER TABLE group_control_settings ADD COLUMN options JSONB NOT NULL DEFAULT '{}';
        CREATE TABLE group_bot_violations (
          company_id INTEGER NOT NULL REFERENCES "Companies"(id) ON DELETE CASCADE,
          whatsapp_id INTEGER NOT NULL REFERENCES "Whatsapps"(id) ON DELETE CASCADE,
          group_id INTEGER NOT NULL REFERENCES "GroupDirectories"(id) ON DELETE CASCADE,
          participant VARCHAR(80) NOT NULL,
          rule VARCHAR(24) NOT NULL,
          total INTEGER NOT NULL DEFAULT 0 CHECK (total >= 0),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY(company_id, whatsapp_id, group_id, participant, rule)
        );`, { transaction });
    });
  },
  down: async (query: QueryInterface): Promise<void> => {
    await query.sequelize.transaction(async transaction => {
      await query.sequelize.query(`DROP TABLE group_bot_violations;
        ALTER TABLE group_control_settings DROP COLUMN options;`, { transaction });
    });
  }
};
