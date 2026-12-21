import { QueryInterface, DataTypes } from "sequelize";

// Histórico de disparos de cobrança feitos pelo superadmin (Gestão SaaS):
// e-mail pelo SMTP do superadmin ou WhatsApp (link wa.me). Auditável por
// empresa e por fatura.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();
    if (tables.includes("SaasChargeDispatches")) return;

    await queryInterface.createTable("SaasChargeDispatches", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      companyId: {
        type: DataTypes.INTEGER,
        references: { model: "Companies", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
        allowNull: false
      },
      invoiceId: {
        type: DataTypes.INTEGER,
        references: { model: "Invoices", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
        allowNull: true
      },
      userId: {
        type: DataTypes.INTEGER,
        references: { model: "Users", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
        allowNull: true
      },
      channel: { type: DataTypes.STRING(20), allowNull: false }, // email | whatsapp
      target: { type: DataTypes.STRING, allowNull: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "sent" }, // sent | failed | link
      message: { type: DataTypes.TEXT, allowNull: true },
      error: { type: DataTypes.TEXT, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await queryInterface.addIndex("SaasChargeDispatches", ["companyId", "createdAt"]);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("SaasChargeDispatches");
  }
};
