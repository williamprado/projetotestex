import { QueryInterface, DataTypes } from "sequelize";

// Loja de créditos de IA: o superadmin escolhe, por pacote, qual gateway do
// sistema cobra o cliente (asaas, mercadopago, infinitepay, stripe, efi).
// "auto" mantém o comportamento anterior: primeiro gateway configurado.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("AiCreditPackages");
    if (table.paymentProvider) return;

    await queryInterface.addColumn("AiCreditPackages", "paymentProvider", {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: "auto"
    });
  },

  down: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("AiCreditPackages");
    if (!table.paymentProvider) return;
    await queryInterface.removeColumn("AiCreditPackages", "paymentProvider");
  }
};
