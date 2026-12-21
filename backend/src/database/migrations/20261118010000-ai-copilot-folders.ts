import { QueryInterface, DataTypes } from "sequelize";

// Organização de conversas do Copiloto: pastas do projeto, fixar e arquivar.
// Idempotente: se a tabela/colunas já existirem (ambiente recriado ou deploy
// repetido) a migração não falha e não apaga dados.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables: any[] = await queryInterface.showAllTables().catch(() => []);
    const hasFolders = tables
      .map(table => (typeof table === "string" ? table : (table as any).tableName))
      .includes("AiCopilotFolders");

    if (!hasFolders) {
      await queryInterface.createTable("AiCopilotFolders", {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
          allowNull: false
        },
        companyId: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: "Companies", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE"
        },
        userId: {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: "Users", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "SET NULL"
        },
        name: { type: DataTypes.STRING(80), allowNull: false },
        sortOrder: {
          type: DataTypes.INTEGER,
          allowNull: false,
          defaultValue: 0
        },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
    }

    // Índices fora do bloco de criação: se uma execução anterior criou a
    // tabela e parou antes dos índices, esta rodada completa o serviço.
    await queryInterface
      .addIndex("AiCopilotFolders", ["companyId", "name"])
      .catch(() => undefined);

    // Nome único por empresa ignorando maiúsculas/minúsculas. Se já existirem
    // duplicatas de uma execução antiga, o índice é ignorado e a checagem da
    // aplicação continua valendo.
    await queryInterface.sequelize
      .query(
        `CREATE UNIQUE INDEX IF NOT EXISTS ai_copilot_folders_company_lower_name
           ON "AiCopilotFolders" ("companyId", lower(name))`
      )
      .catch(() => undefined);

    const conversations: any = await queryInterface
      .describeTable("AiCopilotConversations")
      .catch(() => ({}));

    if (!conversations.isPinned) {
      await queryInterface.addColumn("AiCopilotConversations", "isPinned", {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
      });
    }

    if (!conversations.isArchived) {
      await queryInterface.addColumn("AiCopilotConversations", "isArchived", {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
      });
    }

    if (!conversations.folderId) {
      await queryInterface.addColumn("AiCopilotConversations", "folderId", {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "AiCopilotFolders", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL"
      });
    }

    // Usado ao listar/filtrar por pasta e ao esvaziar uma pasta excluída.
    await queryInterface
      .addIndex("AiCopilotConversations", ["companyId", "folderId"])
      .catch(() => undefined);
  },

  down: async (queryInterface: QueryInterface) => {
    const conversations: any = await queryInterface
      .describeTable("AiCopilotConversations")
      .catch(() => ({}));

    if (conversations.folderId) {
      await queryInterface.removeColumn("AiCopilotConversations", "folderId");
    }
    if (conversations.isArchived) {
      await queryInterface.removeColumn("AiCopilotConversations", "isArchived");
    }
    if (conversations.isPinned) {
      await queryInterface.removeColumn("AiCopilotConversations", "isPinned");
    }

    await queryInterface.dropTable("AiCopilotFolders").catch(() => undefined);
  }
};
