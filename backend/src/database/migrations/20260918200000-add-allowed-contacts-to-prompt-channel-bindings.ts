import { QueryInterface } from "sequelize";

// Filtro de contatos do agente por canal: quem o agente atende NESTE vínculo.
//
// Lista vazia ou nula mantém o comportamento de sempre (responde a todos). Com
// itens, o agente só responde a quem estiver na lista: telefone (WhatsApp),
// @usuario ou id da conta (Instagram, Facebook). É o mesmo desenho do filtro
// do Copiloto, que existe porque um agente ligado numa conexão de uso misto
// responderia cliente, fornecedor e o próprio dono sem distinção.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "PromptChannelBindings"
        ADD COLUMN IF NOT EXISTS "allowedContacts" JSONB NULL;
    `);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "PromptChannelBindings"
        DROP COLUMN IF EXISTS "allowedContacts";
    `);
  }
};
