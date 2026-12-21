import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table = await queryInterface.describeTable("CompanyKnowledgeSources").catch(() => null);
    if (!table) return;
    if (!table.knowledgeIndexStatus) await queryInterface.addColumn("CompanyKnowledgeSources", "knowledgeIndexStatus", {
      type: DataTypes.STRING(20), allowNull: false, defaultValue: "not_indexed"
    });
    if (!table.knowledgeIndexError) await queryInterface.addColumn("CompanyKnowledgeSources", "knowledgeIndexError", {
      type: DataTypes.TEXT, allowNull: true
    });
    if (!table.knowledgeIndexedAt) await queryInterface.addColumn("CompanyKnowledgeSources", "knowledgeIndexedAt", {
      type: DataTypes.DATE, allowNull: true
    });
  },
  down: async (queryInterface: QueryInterface) => {
    const table = await queryInterface.describeTable("CompanyKnowledgeSources").catch(() => null);
    if (table?.knowledgeIndexedAt) await queryInterface.removeColumn("CompanyKnowledgeSources", "knowledgeIndexedAt");
    if (table?.knowledgeIndexError) await queryInterface.removeColumn("CompanyKnowledgeSources", "knowledgeIndexError");
    if (table?.knowledgeIndexStatus) await queryInterface.removeColumn("CompanyKnowledgeSources", "knowledgeIndexStatus");
  }
};
