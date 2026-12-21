import { QueryInterface, DataTypes } from "sequelize";

// Gateway de pagamento usado nas faturas da assinatura de cada plano:
// auto | asaas | mercadopago | infinitepay | stripe | efi. "auto" = primeiro
// gateway configurado nas Configurações do superadmin. Permite contingência:
// o superadmin troca o gateway do plano e as próximas cobranças já saem nele.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("Plans");
    if (table.paymentProvider) return;
    await queryInterface.addColumn("Plans", "paymentProvider", {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: "auto"
    });
  },

  down: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("Plans");
    if (!table.paymentProvider) return;
    await queryInterface.removeColumn("Plans", "paymentProvider");
  }
};
