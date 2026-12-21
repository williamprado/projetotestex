import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table = await queryInterface.describeTable("CompanyKnowledgeSources").catch(() => null);
    if (table && !table.metadata) {
      await queryInterface.addColumn("CompanyKnowledgeSources", "metadata", {
        type: DataTypes.JSONB,
        allowNull: true
      });
    }
  },

  down: async (queryInterface: QueryInterface) => {
    const table = await queryInterface.describeTable("CompanyKnowledgeSources").catch(() => null);
    if (table?.metadata) await queryInterface.removeColumn("CompanyKnowledgeSources", "metadata");
  }
};
