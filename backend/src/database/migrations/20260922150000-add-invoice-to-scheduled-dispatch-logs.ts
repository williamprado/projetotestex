import { QueryInterface, DataTypes } from "sequelize";

// Cobranças de fatura: o log de disparos passa a saber QUAL fatura foi
// cobrada (dedupe por fatura, histórico na tela de faturas) e de onde veio o
// envio (automação ou envio manual pelo gestor). dispatcher_id vira opcional
// porque o envio manual não pertence a nenhuma automação.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("scheduled_dispatch_logs", "invoice_id", {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: "financeiro_faturas", key: "id" },
      onUpdate: "CASCADE",
      onDelete: "SET NULL"
    });
    await queryInterface.addColumn("scheduled_dispatch_logs", "origin", {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: "dispatcher"
    });
    await queryInterface.changeColumn("scheduled_dispatch_logs", "dispatcher_id", {
      type: DataTypes.INTEGER,
      allowNull: true
    });
    await queryInterface.addIndex("scheduled_dispatch_logs", ["invoice_id"], {
      name: "scheduled_dispatch_logs_invoice_id_idx"
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeIndex("scheduled_dispatch_logs", "scheduled_dispatch_logs_invoice_id_idx");
    await queryInterface.removeColumn("scheduled_dispatch_logs", "origin");
    await queryInterface.removeColumn("scheduled_dispatch_logs", "invoice_id");
    await queryInterface.changeColumn("scheduled_dispatch_logs", "dispatcher_id", {
      type: DataTypes.INTEGER,
      allowNull: false
    });
  }
};
