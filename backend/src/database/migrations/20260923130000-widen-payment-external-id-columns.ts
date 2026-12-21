import { QueryInterface, DataTypes } from "sequelize";

// Ids externos de gateways de pagamento podem passar de 255 caracteres
// (ex.: InfinitePay). Alarga as colunas para TEXT em faturas do financeiro e
// compras de créditos de IA, evitando o erro 22001 (string_data_right_truncation).
const targets: Array<{ table: string; column: string }> = [
  { table: "financeiro_faturas", column: "payment_external_id" },
  { table: "AiCreditPurchases", column: "paymentExternalId" }
];

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();
    for (const target of targets) {
      if (!tables.includes(target.table)) continue;
      const desc: any = await queryInterface.describeTable(target.table);
      if (!desc[target.column]) continue;
      await queryInterface.changeColumn(target.table, target.column, {
        type: DataTypes.TEXT,
        allowNull: true
      });
    }
  },

  down: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();
    for (const target of targets) {
      if (!tables.includes(target.table)) continue;
      const desc: any = await queryInterface.describeTable(target.table);
      if (!desc[target.column]) continue;
      await queryInterface.changeColumn(target.table, target.column, {
        type: DataTypes.STRING(255),
        allowNull: true
      });
    }
  }
};
