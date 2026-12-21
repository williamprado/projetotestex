import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table = await queryInterface.describeTable("CompanyKnowledgeSources").catch(() => null);
    if (!table) {
      await queryInterface.createTable("CompanyKnowledgeSources", {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        companyId: {
          type: DataTypes.INTEGER, allowNull: false,
          references: { model: "Companies", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE"
        },
        type: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "text" },
        title: { type: DataTypes.STRING(255), allowNull: false },
        content: { type: DataTypes.TEXT, allowNull: true },
        url: { type: DataTypes.STRING(2048), allowNull: true },
        active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
    }

    const indexResult = await queryInterface.showIndex("CompanyKnowledgeSources").catch(() => []);
    const indexes = Array.isArray(indexResult) ? indexResult : [];
    if (!indexes.some(index => index.name === "company_knowledge_sources_company_idx")) {
      await queryInterface.addIndex("CompanyKnowledgeSources", ["companyId", "active"], {
        name: "company_knowledge_sources_company_idx"
      });
    }

    const prompt = await queryInterface.describeTable("Prompts").catch(() => null);
    if (prompt && !prompt.knowledgeSourceMode) {
      await queryInterface.addColumn("Prompts", "knowledgeSourceMode", {
        type: DataTypes.STRING(12), allowNull: false, defaultValue: "private"
      });
    }
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Prompts", "knowledgeSourceMode").catch(() => undefined);
    await queryInterface.dropTable("CompanyKnowledgeSources").catch(() => undefined);
  }
};
