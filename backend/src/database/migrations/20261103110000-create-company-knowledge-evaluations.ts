import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table = "CompanyKnowledgeEvaluationCases";
    const exists = await queryInterface.describeTable(table).then(() => true).catch(() => false);
    if (!exists) {
      await queryInterface.createTable(table, {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        companyId: {
          type: DataTypes.INTEGER, allowNull: false,
          references: { model: "Companies", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE"
        },
        title: { type: DataTypes.STRING(255), allowNull: false },
        question: { type: DataTypes.TEXT, allowNull: false },
        expectedSourceIds: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
    }
    const indexes = await queryInterface.showIndex(table).catch(() => []) as unknown as any[];
    if (!indexes.some((index: any) => index.name === "company_knowledge_eval_company_idx")) {
      await queryInterface.addIndex(table, ["companyId", "createdAt"], { name: "company_knowledge_eval_company_idx" });
    }
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("CompanyKnowledgeEvaluationCases").catch(() => undefined);
  }
};
