import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tableExists = await queryInterface.showAllTables();
    if (!tableExists.includes("ConversationAnalyses")) {
      await queryInterface.createTable("ConversationAnalyses", {
        id: {
          type: DataTypes.INTEGER,
          autoIncrement: true,
          primaryKey: true,
          allowNull: false
        },
        ticketId: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: "Tickets", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE"
        },
        contactId: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: "Contacts", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE"
        },
        companyId: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: "Companies", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE"
        },
        lastMessageId: {
          type: DataTypes.STRING,
          allowNull: true
        },
        score: {
          type: DataTypes.INTEGER,
          allowNull: true,
          defaultValue: 0
        },
        classification: {
          type: DataTypes.STRING,
          allowNull: true,
          defaultValue: "warm"
        },
        sentiment: {
          type: DataTypes.STRING,
          allowNull: true,
          defaultValue: "neutral"
        },
        summary: {
          type: DataTypes.TEXT,
          allowNull: true
        },
        primaryIntent: {
          type: DataTypes.TEXT,
          allowNull: true
        },
        nextAction: {
          type: DataTypes.TEXT,
          allowNull: true
        },
        interests: {
          type: DataTypes.JSONB,
          allowNull: true,
          defaultValue: []
        },
        objections: {
          type: DataTypes.JSONB,
          allowNull: true,
          defaultValue: []
        },
        suggestedTags: {
          type: DataTypes.JSONB,
          allowNull: true,
          defaultValue: []
        },
        providerUsed: {
          type: DataTypes.STRING,
          allowNull: true
        },
        modelUsed: {
          type: DataTypes.STRING,
          allowNull: true
        },
        tokensUsed: {
          type: DataTypes.INTEGER,
          allowNull: true,
          defaultValue: 0
        },
        creditsConsumed: {
          type: DataTypes.INTEGER,
          allowNull: true,
          defaultValue: 0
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

      await queryInterface.addIndex("ConversationAnalyses", ["ticketId"]);
      await queryInterface.addIndex("ConversationAnalyses", ["contactId"]);
      await queryInterface.addIndex("ConversationAnalyses", ["companyId"]);
    }
  },

  down: async (queryInterface: QueryInterface) => {
    const tableExists = await queryInterface.showAllTables();
    if (tableExists.includes("ConversationAnalyses")) {
      await queryInterface.dropTable("ConversationAnalyses");
    }
  }
};
