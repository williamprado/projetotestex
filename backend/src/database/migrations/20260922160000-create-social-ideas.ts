import { QueryInterface, DataTypes } from "sequelize";

// Ideias de conteúdo do módulo Postagens: banco de ideias com trecho, texto
// elaborado (com apoio da IA), links de referência, plataformas alvo e um
// fluxo de etapas (em elaboração, em execução, postada) exibido em lista e
// em Kanban. Escopo por empresa; a ideia pode apontar para a publicação
// criada a partir dela.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();
    if (tables.includes("social_ideas")) return;

    await queryInterface.createTable("social_ideas", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      companyId: {
        type: DataTypes.INTEGER,
        references: { model: "Companies", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
        allowNull: false
      },
      userId: {
        type: DataTypes.INTEGER,
        references: { model: "Users", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
        allowNull: true
      },
      title: { type: DataTypes.STRING(200), allowNull: false },
      summary: { type: DataTypes.TEXT, allowNull: false, defaultValue: "" },
      content: { type: DataTypes.TEXT, allowNull: false, defaultValue: "" },
      platforms: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
      contentFormat: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "post" },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "elaboracao" },
      links: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
      tags: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
      order: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      aiGenerated: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      socialPostId: {
        type: DataTypes.INTEGER,
        references: { model: "social_posts", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
        allowNull: true
      },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });

    await queryInterface.addIndex("social_ideas", ["companyId", "status", "order"], {
      name: "social_ideas_company_status_order_idx"
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("social_ideas");
  }
};
