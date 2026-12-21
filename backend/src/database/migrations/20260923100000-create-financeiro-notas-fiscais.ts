import { QueryInterface, DataTypes } from "sequelize";

// Notas fiscais (NFS-e) anexadas às faturas do Gestor Financeiro IA. Por
// enquanto a emissão é feita no site do emissor (gov.br) e o usuário anexa
// aqui o PDF/XML gerado, vinculado à fatura e ao cliente/lead. Escopo por
// empresa.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();
    if (tables.includes("financeiro_notas_fiscais")) return;

    await queryInterface.createTable("financeiro_notas_fiscais", {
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
      fatura_id: {
        type: DataTypes.INTEGER,
        references: { model: "financeiro_faturas", key: "id" },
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
      numero: { type: DataTypes.STRING(60), allowNull: false, defaultValue: "" },
      chave_acesso: { type: DataTypes.STRING(80), allowNull: true },
      tomador: { type: DataTypes.STRING(255), allowNull: false, defaultValue: "" },
      tomador_documento: { type: DataTypes.STRING(40), allowNull: true },
      descricao: { type: DataTypes.TEXT, allowNull: true },
      valor: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      data_emissao: { type: DataTypes.DATEONLY, allowNull: true },
      pdf_filename: { type: DataTypes.STRING(255), allowNull: true },
      pdf_original_name: { type: DataTypes.STRING(255), allowNull: true },
      xml_filename: { type: DataTypes.STRING(255), allowNull: true },
      xml_original_name: { type: DataTypes.STRING(255), allowNull: true },
      observacoes: { type: DataTypes.TEXT, allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
      updated_at: { type: DataTypes.DATE, allowNull: false }
    });

    await queryInterface.addIndex("financeiro_notas_fiscais", ["company_id", "fatura_id"], {
      name: "financeiro_notas_fiscais_company_fatura_idx"
    });
    await queryInterface.addIndex("financeiro_notas_fiscais", ["company_id", "data_emissao"], {
      name: "financeiro_notas_fiscais_company_emissao_idx"
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("financeiro_notas_fiscais");
  }
};
