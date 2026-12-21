import { QueryInterface, DataTypes } from "sequelize";

// Contratos do Gestor Financeiro IA: gerados a partir de campos (partes,
// objeto, valor, prazo, cláusulas, signatários), com o HTML do documento e o
// vínculo com o documento enviado para assinatura eletrônica no Autentique.
// Escopo por empresa.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();
    if (tables.includes("financeiro_contratos")) return;

    await queryInterface.createTable("financeiro_contratos", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      company_id: {
        type: DataTypes.INTEGER,
        references: { model: "Companies", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
        allowNull: false
      },
      user_id: {
        type: DataTypes.INTEGER,
        references: { model: "Users", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
        allowNull: true
      },
      client_id: {
        type: DataTypes.INTEGER,
        references: { model: "crm_clients", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
        allowNull: true
      },
      lead_id: {
        type: DataTypes.INTEGER,
        references: { model: "crm_leads", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
        allowNull: true
      },
      fatura_id: {
        type: DataTypes.INTEGER,
        references: { model: "financeiro_faturas", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
        allowNull: true
      },
      titulo: { type: DataTypes.STRING(200), allowNull: false },
      tipo: { type: DataTypes.STRING(120), allowNull: true },
      status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "rascunho" },
      objeto: { type: DataTypes.TEXT, allowNull: true },
      valor: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      forma_pagamento: { type: DataTypes.STRING(255), allowNull: true },
      vigencia_inicio: { type: DataTypes.DATEONLY, allowNull: true },
      vigencia_fim: { type: DataTypes.DATEONLY, allowNull: true },
      prazo_descricao: { type: DataTypes.STRING(255), allowNull: true },
      foro: { type: DataTypes.STRING(160), allowNull: true },
      cidade: { type: DataTypes.STRING(160), allowNull: true },
      data_documento: { type: DataTypes.DATEONLY, allowNull: true },
      observacoes: { type: DataTypes.TEXT, allowNull: true },
      contratante: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
      contratada: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
      clausulas: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
      signatarios: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
      html_content: { type: DataTypes.TEXT, allowNull: true },
      mensagem_assinatura: { type: DataTypes.TEXT, allowNull: true },
      autentique_document_id: { type: DataTypes.STRING(120), allowNull: true },
      autentique_sandbox: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      autentique_files: { type: DataTypes.JSONB, allowNull: true },
      sent_at: { type: DataTypes.DATE, allowNull: true },
      signed_at: { type: DataTypes.DATE, allowNull: true },
      last_sync_at: { type: DataTypes.DATE, allowNull: true },
      last_error: { type: DataTypes.TEXT, allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
      updated_at: { type: DataTypes.DATE, allowNull: false }
    });

    await queryInterface.addIndex("financeiro_contratos", ["company_id", "status"], {
      name: "financeiro_contratos_company_status_idx"
    });
    await queryInterface.addIndex("financeiro_contratos", ["autentique_document_id"], {
      name: "financeiro_contratos_autentique_doc_idx"
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("financeiro_contratos");
  }
};
