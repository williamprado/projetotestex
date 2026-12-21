import { QueryInterface, DataTypes } from "sequelize";

// Ajustes manuais de créditos de IA feitos pelo superadmin na loja de créditos
// (bônus, correção, estorno). Cada ajuste altera Companies.aiCreditsPurchased
// e fica auditado com quem fez, quanto, motivo e saldo antes/depois.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();
    if (tables.includes("AiCreditAdjustments")) return;

    await queryInterface.createTable("AiCreditAdjustments", {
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
      type: { type: DataTypes.STRING(20), allowNull: false }, // add | remove | set
      delta: { type: DataTypes.INTEGER, allowNull: false },
      balanceBefore: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      balanceAfter: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      reason: { type: DataTypes.TEXT, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await queryInterface.addIndex("AiCreditAdjustments", ["companyId", "createdAt"]);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("AiCreditAdjustments");
  }
};
