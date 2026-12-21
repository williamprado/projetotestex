import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();

    if (!tables.includes("AiCopilotActions")) {
      await queryInterface.createTable("AiCopilotActions", {
        id: {
          type: DataTypes.INTEGER,
          autoIncrement: true,
          primaryKey: true,
          allowNull: false
        },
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
          onDelete: "CASCADE",
          allowNull: false
        },
        conversationId: {
          type: DataTypes.INTEGER,
          references: { model: "AiCopilotConversations", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
          allowNull: false
        },
        type: {
          // move_lead | add_lead_note | mark_lead_won | mark_lead_lost
          type: DataTypes.STRING,
          allowNull: false
        },
        summary: {
          type: DataTypes.STRING,
          allowNull: false
        },
        payload: {
          type: DataTypes.JSONB,
          allowNull: false,
          defaultValue: {}
        },
        status: {
          // pending | executed | rejected | failed
          type: DataTypes.STRING,
          allowNull: false,
          defaultValue: "pending"
        },
        result: {
          type: DataTypes.JSONB,
          allowNull: true
        },
        resolvedAt: {
          type: DataTypes.DATE,
          allowNull: true
        },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
      await queryInterface.addIndex("AiCopilotActions", ["companyId", "conversationId"]);
      await queryInterface.addIndex("AiCopilotActions", ["companyId", "status"]);
    }

    if (!tables.includes("AiCopilotMcpServers")) {
      await queryInterface.createTable("AiCopilotMcpServers", {
        id: {
          type: DataTypes.INTEGER,
          autoIncrement: true,
          primaryKey: true,
          allowNull: false
        },
        companyId: {
          type: DataTypes.INTEGER,
          references: { model: "Companies", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
          allowNull: false
        },
        name: {
          type: DataTypes.STRING,
          allowNull: false
        },
        url: {
          type: DataTypes.STRING,
          allowNull: false
        },
        authToken: {
          type: DataTypes.TEXT,
          allowNull: true
        },
        active: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: true
        },
        lastStatus: {
          type: DataTypes.STRING,
          allowNull: true
        },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
      await queryInterface.addIndex("AiCopilotMcpServers", ["companyId"]);
    }
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("AiCopilotActions").catch(() => undefined);
    await queryInterface.dropTable("AiCopilotMcpServers").catch(() => undefined);
  }
};
