import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => queryInterface.sequelize.transaction(async transaction => {
    await queryInterface.addColumn("Plans", "firstMonthAmount", { type: DataTypes.DECIMAL(12, 2), allowNull: true }, { transaction });
    await queryInterface.addColumn("Companies", "saasIntroOffer", { type: DataTypes.JSONB, allowNull: true }, { transaction });
  }),
  down: async (queryInterface: QueryInterface) => queryInterface.sequelize.transaction(async transaction => {
    await queryInterface.removeColumn("Companies", "saasIntroOffer", { transaction });
    await queryInterface.removeColumn("Plans", "firstMonthAmount", { transaction });
  })
};
