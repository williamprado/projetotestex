import { QueryInterface, DataTypes } from "sequelize";

// Agendamento da rotina do Copiloto além do "todo dia no mesmo horário":
// - monthDay: dia do mês, para relatório mensal.
// - runDate: data única, para o envio pontual ("personalizado").
// Nulos nas duas colunas mantêm as rotinas existentes exatamente como estão.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "AiCopilotRoutines"
        ADD COLUMN IF NOT EXISTS "monthDay" INTEGER NULL,
        ADD COLUMN IF NOT EXISTS "runDate" DATE NULL;
    `);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "AiCopilotRoutines"
        DROP COLUMN IF EXISTS "monthDay",
        DROP COLUMN IF EXISTS "runDate";
    `);
  }
};
