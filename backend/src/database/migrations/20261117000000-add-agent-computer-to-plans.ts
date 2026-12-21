import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("Plans");
    if (!table.useAgentComputer) {
      await queryInterface.addColumn("Plans", "useAgentComputer", {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
        allowNull: false
      });
    }
  },

  down: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("Plans");
    if (table.useAgentComputer) {
      await queryInterface.removeColumn("Plans", "useAgentComputer");
    }
  }
};
