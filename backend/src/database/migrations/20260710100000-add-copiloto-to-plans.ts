import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("Plans");
    if (!table.useCopiloto) {
      await queryInterface.addColumn("Plans", "useCopiloto", {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
        allowNull: false
      });
    }
  },

  down: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("Plans");
    if (table.useCopiloto) {
      await queryInterface.removeColumn("Plans", "useCopiloto");
    }
  }
};
