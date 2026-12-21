import { QueryInterface, DataTypes } from "sequelize";

// Fase 3: sessoes de navegador do Computador do Agente (live screen).
// O worker dedicado consome a fila Bull "agentComputerSessionQueue" para
// provisionar/destruir containers Chromium e preencher workerUrl/streamUrl.
//
// Idempotente: verifica se a tabela e os indices ja existem antes de criar,
// pois a tabela pode ter sido criada manualmente em ambiente de producao.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tableExists = await queryInterface
      .describeTable("AiComputerSessions")
      .catch(() => null);

    if (!tableExists) {
      await queryInterface.createTable("AiComputerSessions", {
        id: {
          type: DataTypes.INTEGER,
          autoIncrement: true,
          primaryKey: true,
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
          allowNull: false,
          references: { model: "Users", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE"
        },
        agentKey: {
          type: DataTypes.STRING(64),
          allowNull: false,
          defaultValue: "geral"
        },
        status: {
          type: DataTypes.STRING(32),
          allowNull: false,
          defaultValue: "starting"
        },
        workerUrl: {
          type: DataTypes.TEXT,
          allowNull: true
        },
        streamUrl: {
          type: DataTypes.TEXT,
          allowNull: true
        },
        expiresAt: {
          type: DataTypes.DATE,
          allowNull: true
        },
        createdAt: {
          type: DataTypes.DATE,
          allowNull: false
        },
        updatedAt: {
          type: DataTypes.DATE,
          allowNull: false
        }
      });
    }

    const existingIndexes: any[] = (await queryInterface
      .showIndex("AiComputerSessions")
      .catch(() => [])) as any[];

    const hasCompanyStatusIdx = existingIndexes.some(
      (idx: any) => idx.name === "ai_computer_sessions_company_status_idx"
    );
    if (!hasCompanyStatusIdx) {
      await queryInterface.addIndex("AiComputerSessions", {
        fields: ["companyId", "status"],
        name: "ai_computer_sessions_company_status_idx"
      });
    }

    const hasUserIdx = existingIndexes.some(
      (idx: any) => idx.name === "ai_computer_sessions_user_idx"
    );
    if (!hasUserIdx) {
      await queryInterface.addIndex("AiComputerSessions", {
        fields: ["userId"],
        name: "ai_computer_sessions_user_idx"
      });
    }
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("AiComputerSessions");
  }
};
