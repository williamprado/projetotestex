import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();
    if (tables.includes("AiCopilotRoutines")) return;

    await queryInterface.createTable("AiCopilotRoutines", {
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
        onDelete: "SET NULL",
        allowNull: true
      },
      name: {
        type: DataTypes.STRING,
        allowNull: false
      },
      template: {
        // morning_briefing | eod_summary | weekly_summary | custom
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: "morning_briefing"
      },
      prompt: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      time: {
        // HH:MM (horário de Brasília)
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: "07:30"
      },
      frequency: {
        // daily | weekdays | weekly
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: "daily"
      },
      weekday: {
        // 0 (domingo) a 6 (sábado) — usado quando frequency = weekly
        type: DataTypes.INTEGER,
        allowNull: true
      },
      deliveryChannel: {
        // whatsapp | none (só grava na conversa)
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: "whatsapp"
      },
      whatsappNumber: {
        type: DataTypes.STRING,
        allowNull: true
      },
      active: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
      },
      lastRunAt: {
        type: DataTypes.DATE,
        allowNull: true
      },
      lastStatus: {
        type: DataTypes.STRING,
        allowNull: true
      },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });

    await queryInterface.addIndex("AiCopilotRoutines", ["companyId"]);
    await queryInterface.addIndex("AiCopilotRoutines", ["active", "time"]);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("AiCopilotRoutines").catch(() => undefined);
  }
};
