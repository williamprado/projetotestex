import { QueryInterface, DataTypes } from "sequelize";

// Mapeia empresa -> sessão WaCalls (número de voz próprio). Cada empresa pareia
// o seu chip de voz self-service; guardamos aqui o sessionId retornado pela
// WaCalls (POST /api/sessions). Nullable: empresa sem VoIP pareado.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("CallProviderSettings");
    if (!table.wacallsSessionId) {
      await queryInterface.addColumn("CallProviderSettings", "wacallsSessionId", {
        type: DataTypes.STRING,
        allowNull: true
      });
    }
  },

  down: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("CallProviderSettings");
    if (table.wacallsSessionId) {
      await queryInterface.removeColumn("CallProviderSettings", "wacallsSessionId");
    }
  }
};
