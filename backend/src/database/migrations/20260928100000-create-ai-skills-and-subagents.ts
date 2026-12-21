import { QueryInterface, DataTypes } from "sequelize";

// Habilidades (pacotes de instruções reutilizáveis) e subagentes
// (especialistas: agendamento, mídia/catálogo, idioma, anti-alucinação e
// personalizados) para o Agente de IA Interno e para o Copiloto.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();

    if (!tables.includes("AiSkills")) {
      await queryInterface.createTable("AiSkills", {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        companyId: {
          type: DataTypes.INTEGER,
          references: { model: "Companies", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
          allowNull: false
        },
        key: { type: DataTypes.STRING(80), allowNull: false },
        templateKey: { type: DataTypes.STRING(80), allowNull: true },
        name: { type: DataTypes.STRING(120), allowNull: false },
        category: { type: DataTypes.STRING(40), allowNull: false, defaultValue: "custom" },
        description: { type: DataTypes.TEXT, allowNull: true },
        instructions: { type: DataTypes.TEXT, allowNull: false },
        examples: { type: DataTypes.TEXT, allowNull: true },
        toolNames: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
        scope: { type: DataTypes.JSONB, allowNull: false, defaultValue: ["agent", "copilot"] },
        active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
      await queryInterface.addIndex("AiSkills", ["companyId", "key"], { unique: true });
    }

    if (!tables.includes("AiSubagents")) {
      await queryInterface.createTable("AiSubagents", {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        companyId: {
          type: DataTypes.INTEGER,
          references: { model: "Companies", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
          allowNull: false
        },
        key: { type: DataTypes.STRING(80), allowNull: false },
        type: { type: DataTypes.STRING(30), allowNull: false }, // scheduling | media | language | fact_check | custom
        name: { type: DataTypes.STRING(120), allowNull: false },
        description: { type: DataTypes.TEXT, allowNull: true },
        instructions: { type: DataTypes.TEXT, allowNull: true },
        config: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
        toolNames: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
        scope: { type: DataTypes.JSONB, allowNull: false, defaultValue: ["agent", "copilot"] },
        active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
        order: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
      await queryInterface.addIndex("AiSubagents", ["companyId", "key"], { unique: true });
    }

    // Copiloto: habilidades, subagentes e guardas de resposta por empresa.
    const settings: any = await queryInterface.describeTable("AiCopilotSettings");
    const columns: Array<[string, any]> = [
      ["skillIds", { type: DataTypes.JSONB, allowNull: false, defaultValue: [] }],
      ["subagentIds", { type: DataTypes.JSONB, allowNull: false, defaultValue: [] }],
      ["languageGuard", { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false }],
      ["factCheck", { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false }]
    ];
    for (const [name, definition] of columns) {
      if (!settings[name]) {
        // eslint-disable-next-line no-await-in-loop
        await queryInterface.addColumn("AiCopilotSettings", name, definition);
      }
    }
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("AiSubagents");
    await queryInterface.dropTable("AiSkills");
    for (const name of ["skillIds", "subagentIds", "languageGuard", "factCheck"]) {
      // eslint-disable-next-line no-await-in-loop
      await queryInterface.removeColumn("AiCopilotSettings", name).catch(() => undefined);
    }
  }
};
