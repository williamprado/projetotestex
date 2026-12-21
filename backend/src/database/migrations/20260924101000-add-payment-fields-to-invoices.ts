import { QueryInterface, DataTypes } from "sequelize";

// Faturas da assinatura SaaS (Invoices): dados da cobrança gerada no gateway
// (provedor, link, id externo, Pix e histórico) para o cliente pagar, emitir
// 2ª via e acompanhar no "Meu Plano". txid/stripe_id já eram usados pelos
// webhooks; ficam garantidos aqui caso a base não tenha as colunas.
const columns: Array<{ name: string; def: any }> = [
  { name: "paymentProvider", def: { type: DataTypes.STRING(30), allowNull: true } },
  { name: "paymentLink", def: { type: DataTypes.TEXT, allowNull: true } },
  { name: "paymentExternalId", def: { type: DataTypes.TEXT, allowNull: true } },
  { name: "paymentMeta", def: { type: DataTypes.JSONB, allowNull: true } },
  { name: "paidAt", def: { type: DataTypes.DATE, allowNull: true } },
  { name: "txid", def: { type: DataTypes.STRING, allowNull: true } },
  { name: "stripe_id", def: { type: DataTypes.STRING, allowNull: true } }
];

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("Invoices");
    for (const column of columns) {
      if (table[column.name]) continue;
      await queryInterface.addColumn("Invoices", column.name, column.def);
    }
  },

  down: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("Invoices");
    for (const column of ["paymentProvider", "paymentLink", "paymentExternalId", "paymentMeta", "paidAt"]) {
      if (!table[column]) continue;
      await queryInterface.removeColumn("Invoices", column);
    }
  }
};
