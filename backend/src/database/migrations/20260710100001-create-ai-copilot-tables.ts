import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();

    if (!tables.includes("AiCopilotConversations")) {
      await queryInterface.createTable("AiCopilotConversations", {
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
        title: {
          type: DataTypes.STRING,
          allowNull: true
        },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
      await queryInterface.addIndex("AiCopilotConversations", ["companyId", "userId"]);
    }

    if (!tables.includes("AiCopilotMessages")) {
      await queryInterface.createTable("AiCopilotMessages", {
        id: {
          type: DataTypes.INTEGER,
          autoIncrement: true,
          primaryKey: true,
          allowNull: false
        },
        conversationId: {
          type: DataTypes.INTEGER,
          references: { model: "AiCopilotConversations", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
          allowNull: false
        },
        companyId: {
          type: DataTypes.INTEGER,
          references: { model: "Companies", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
          allowNull: false
        },
        role: {
          type: DataTypes.STRING,
          allowNull: false
        },
        content: {
          type: DataTypes.TEXT,
          allowNull: false
        },
        toolCalls: {
          type: DataTypes.JSONB,
          allowNull: true
        },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
      await queryInterface.addIndex("AiCopilotMessages", ["conversationId"]);
    }
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("AiCopilotMessages").catch(() => undefined);
    await queryInterface.dropTable("AiCopilotConversations").catch(() => undefined);
  }
};
