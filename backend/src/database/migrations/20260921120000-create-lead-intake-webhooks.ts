import { QueryInterface, DataTypes } from "sequelize";

// Webhooks de cadastro de lead (sem IA): URL pública por empresa que recebe
// os campos de um formulário/site/ERP, mapeia para o lead do CRM e cria o
// card na etapa do funil escolhida. Irmão do webhook do Copiloto, só que
// determinístico: o mapeamento de campos é fixo, não há modelo decidindo.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();

    if (!tables.includes("LeadIntakeWebhooks")) {
      await queryInterface.createTable("LeadIntakeWebhooks", {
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
        name: { type: DataTypes.STRING(100), allowNull: false },
        token: { type: DataTypes.STRING(80), allowNull: false, unique: true },
        secret: { type: DataTypes.STRING(120), allowNull: true },
        pipelineId: {
          type: DataTypes.INTEGER,
          references: { model: "Pipelines", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
          allowNull: true
        },
        stageId: {
          type: DataTypes.INTEGER,
          references: { model: "PipelineStages", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
          allowNull: true
        },
        // { campoDoLead: "chave.no.payload" }. Campo sem mapeamento é
        // detectado por sinônimos (nome/name, telefone/phone/celular...).
        fieldMap: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
        defaultSource: { type: DataTypes.STRING(80), allowNull: true },
        tagId: {
          type: DataTypes.INTEGER,
          references: { model: "Tags", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
          allowNull: true
        },
        active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
        receivedCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        lastReceivedAt: { type: DataTypes.DATE, allowNull: true },
        lastStatus: { type: DataTypes.STRING, allowNull: true },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
      await queryInterface.addIndex("LeadIntakeWebhooks", ["companyId"]);
      await queryInterface.addIndex("LeadIntakeWebhooks", ["token"]);
    }

    if (!tables.includes("LeadIntakeDeliveries")) {
      await queryInterface.createTable("LeadIntakeDeliveries", {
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
          references: { model: "LeadIntakeWebhooks", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
          allowNull: false
        },
        payload: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
        mapped: { type: DataTypes.JSONB, allowNull: true },
        status: { type: DataTypes.STRING, allowNull: false, defaultValue: "processing" },
        leadId: { type: DataTypes.INTEGER, allowNull: true },
        opportunityId: { type: DataTypes.INTEGER, allowNull: true },
        error: { type: DataTypes.TEXT, allowNull: true },
        source: { type: DataTypes.STRING, allowNull: true },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
      await queryInterface.addIndex("LeadIntakeDeliveries", ["companyId", "webhookId"]);
    }
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("LeadIntakeDeliveries").catch(() => undefined);
    await queryInterface.dropTable("LeadIntakeWebhooks").catch(() => undefined);
  }
};
