import { QueryInterface } from "sequelize";

// Canal de envio da rotina do Copiloto. Antes o relatório saía sempre pela
// conexão padrão da empresa: quem tem três WhatsApps não escolhia por qual
// deles o relatório chegava. Nulo mantém o comportamento antigo (conexão
// padrão), então rotinas já criadas continuam funcionando sem migração de
// dados.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "AiCopilotRoutines"
        ADD COLUMN IF NOT EXISTS "whatsappId" INTEGER NULL
        REFERENCES "Whatsapps" ("id") ON UPDATE CASCADE ON DELETE SET NULL;
    `);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "AiCopilotRoutines" DROP COLUMN IF EXISTS "whatsappId";
    `);
  }
};
