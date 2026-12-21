import { QueryInterface } from "sequelize";

// crm_leads.phone nasceu como varchar(30). Identificadores de contato de canal
// do hub ("zernio:instagram:<id>") passam de 30 caracteres e derrubavam a
// criação do lead. O código deixou de gravar esses identificadores como
// telefone; a coluna fica mais larga como proteção para qualquer outro valor
// longo (número com máscara, DDI incomum).
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "crm_leads"
        ALTER COLUMN "phone" TYPE VARCHAR(64);
    `);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "crm_leads"
        ALTER COLUMN "phone" TYPE VARCHAR(30);
    `);
  }
};
