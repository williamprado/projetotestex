/* eslint-disable import/no-import-module-exports */
import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const companies = (await queryInterface.describeTable(
      "Companies"
    )) as Record<string, unknown>;
    if (!companies.superAdminEnabled) {
      await queryInterface.addColumn("Companies", "superAdminEnabled", {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
      });
    }

    const users = (await queryInterface.describeTable(
      "Users"
    )) as Record<string, unknown>;
    if (!users.companySuperAdminGrant) {
      await queryInterface.addColumn("Users", "companySuperAdminGrant", {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
      });
    }

    await queryInterface.bulkUpdate(
      "Companies",
      { superAdminEnabled: true },
      { id: 1 }
    );
  },

  down: async (queryInterface: QueryInterface) => {
    const users = (await queryInterface.describeTable(
      "Users"
    )) as Record<string, unknown>;
    if (users.companySuperAdminGrant) {
      await queryInterface.removeColumn("Users", "companySuperAdminGrant");
    }

    const companies = (await queryInterface.describeTable(
      "Companies"
    )) as Record<string, unknown>;
    if (companies.superAdminEnabled) {
      await queryInterface.removeColumn("Companies", "superAdminEnabled");
    }
  }
};
