import { QueryInterface, DataTypes } from "sequelize";

// Webhooks de entrada do Copiloto IA.
//
// Cada webhook é uma URL pública por empresa (token na URL) com instruções em
// linguagem natural: o que fazer com os dados que chegarem. Um formulário do
// site posta nome, e-mail e telefone; o Copiloto lê as instruções, cria o lead,
// move no funil e manda a mensagem de boas-vindas, sem ninguém clicar em nada.
//
// As entregas ficam registradas (payload, resposta, ações executadas) para o
// gestor auditar o que a IA fez com cada requisição.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();

    if (!tables.includes("AiCopilotWebhooks")) {
      await queryInterface.createTable("AiCopilotWebhooks", {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        companyId: {
          type: DataTypes.INTEGER,
          references: { model: "Companies", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
          allowNull: false
        },
        // Usuário dono: as ações executadas ficam em nome dele (mesmo desenho
        // das rotinas).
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
        name: { type: DataTypes.STRING(100), allowNull: false },
        // Token da URL pública: quem tem o token posta para esta empresa.
        token: { type: DataTypes.STRING(80), allowNull: false, unique: true },
        // Segredo adicional opcional (cabeçalho X-Webhook-Secret ou ?secret=).
        secret: { type: DataTypes.STRING(120), allowNull: true },
        // Instruções para o Copiloto: o que fazer com os dados recebidos.
        instructions: { type: DataTypes.TEXT, allowNull: false },
        // Ações que executam sem card de aprovação nesta entrada.
        allowedActionTypes: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
        // Conexão preferida para mensagens disparadas por este webhook.
        whatsappId: {
          type: DataTypes.INTEGER,
          references: { model: "Whatsapps", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
          allowNull: true
        },
        active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
        lastReceivedAt: { type: DataTypes.DATE, allowNull: true },
        lastStatus: { type: DataTypes.STRING, allowNull: true },
        receivedCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
      await queryInterface.addIndex("AiCopilotWebhooks", ["companyId"]);
      await queryInterface.addIndex("AiCopilotWebhooks", ["token"]);
    }

    if (!tables.includes("AiCopilotWebhookDeliveries")) {
      await queryInterface.createTable("AiCopilotWebhookDeliveries", {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        companyId: {
          type: DataTypes.INTEGER,
          references: { model: "Companies", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
          allowNull: false
        },
        webhookId: {
          type: DataTypes.INTEGER,
          references: { model: "AiCopilotWebhooks", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
          allowNull: false
        },
        payload: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
        // processing | success | error | rejected
        status: { type: DataTypes.STRING, allowNull: false, defaultValue: "processing" },
        reply: { type: DataTypes.TEXT, allowNull: true },
        actions: { type: DataTypes.JSONB, allowNull: true },
        error: { type: DataTypes.TEXT, allowNull: true },
        source: { type: DataTypes.STRING, allowNull: true },
        durationMs: { type: DataTypes.INTEGER, allowNull: true },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
      await queryInterface.addIndex("AiCopilotWebhookDeliveries", ["companyId", "webhookId"]);
    }
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("AiCopilotWebhookDeliveries").catch(() => undefined);
    await queryInterface.dropTable("AiCopilotWebhooks").catch(() => undefined);
  }
};
