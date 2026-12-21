import { QueryInterface, DataTypes } from "sequelize";

// A tela de revisão de comprovantes (Gestor Financeiro IA) envia
// categoria_id ao aprovar, mas a tabela não tinha a coluna e a escolha era
// descartada em silêncio.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("GfIaAnalysisResults");
    if (!table.categoriaId) {
      await queryInterface.addColumn("GfIaAnalysisResults", "categoriaId", {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "GfCategorias", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL"
      });
    }
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("GfIaAnalysisResults", "categoriaId");
  }
};
