import { QueryInterface, DataTypes } from "sequelize";

// Flag premium do módulo de chamadas VoIP nativas da engine WhatsMeow.
// Liberada pelo super admin no plano. Default false — nenhuma empresa ganha
// acesso automaticamente. A chamada real fica atrás de flag de runtime
// separado (whatsmeowVoipEnabled em CallProviderSettings) até o áudio existir.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("Plans");
    if (!table.useWhatsmeowVoip) {
      await queryInterface.addColumn("Plans", "useWhatsmeowVoip", {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
        allowNull: false
      });
    }
  },

  down: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("Plans");
    if (table.useWhatsmeowVoip) {
      await queryInterface.removeColumn("Plans", "useWhatsmeowVoip");
    }
  }
};
