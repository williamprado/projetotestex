import { QueryInterface, DataTypes } from "sequelize";

// Flag de runtime da chamada WhatsMeow VoIP por empresa. Separada da flag de
// plano: mesmo empresa com o módulo liberado só liga a chamada real aqui —
// e só deve ser ligada quando o áudio (PR de media da whatsmeow) existir e
// for validado. Default false.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("CallProviderSettings");
    if (!table.whatsmeowVoipEnabled) {
      await queryInterface.addColumn("CallProviderSettings", "whatsmeowVoipEnabled", {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
        allowNull: false
      });
    }
  },

  down: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("CallProviderSettings");
    if (table.whatsmeowVoipEnabled) {
      await queryInterface.removeColumn("CallProviderSettings", "whatsmeowVoipEnabled");
    }
  }
};
