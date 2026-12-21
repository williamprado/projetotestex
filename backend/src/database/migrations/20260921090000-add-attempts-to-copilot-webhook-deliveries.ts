import { QueryInterface } from "sequelize";

// Tentativas de processamento de uma entrega do webhook do Copiloto (fila com
// repetição em falha de provedor de IA).
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "AiCopilotWebhookDeliveries"
        ADD COLUMN IF NOT EXISTS "attempts" INTEGER NOT NULL DEFAULT 0;
    `);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "AiCopilotWebhookDeliveries"
        DROP COLUMN IF EXISTS "attempts";
    `);
  }
};
