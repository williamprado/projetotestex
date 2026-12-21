import { DataTypes, QueryInterface } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => queryInterface.addColumn("GoogleCalendarScheduleCursors", "revision", { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }),
  down: async (queryInterface: QueryInterface) => queryInterface.removeColumn("GoogleCalendarScheduleCursors", "revision")
};
