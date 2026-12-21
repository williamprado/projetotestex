import { QueryInterface } from "sequelize";

// Limite de contas POR CANAL do hub (ex.: {"instagram":2,"whatsapp":1}).
// Antes existia só o teto global accountLimit, que continua valendo como
// limite total da empresa; canal sem limite próprio segue usando o teto.
// Assim o superadmin libera canal a canal conforme o cliente contrata.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "company_channel_hub_settings"
        ADD COLUMN IF NOT EXISTS "channelLimits" JSONB NOT NULL DEFAULT '{}'::jsonb;
    `);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "company_channel_hub_settings" DROP COLUMN IF EXISTS "channelLimits";
    `);
  }
};
