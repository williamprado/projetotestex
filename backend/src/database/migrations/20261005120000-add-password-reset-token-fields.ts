import { QueryInterface, DataTypes } from "sequelize";

const TABLE_NAME = "Users";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();
    const usersTableExists = tables.some((table: any) =>
      String(typeof table === "string" ? table : table.tableName).toLowerCase() === "users"
    );
    if (!usersTableExists) return;

    const columns = await queryInterface.describeTable(TABLE_NAME) as Record<string, unknown>;
    if (!columns.passwordResetTokenHash) {
      await queryInterface.addColumn(TABLE_NAME, "passwordResetTokenHash", {
        type: DataTypes.STRING(64),
        allowNull: true
      });
    }
    if (!columns.passwordResetExpiresAt) {
      await queryInterface.addColumn(TABLE_NAME, "passwordResetExpiresAt", {
        type: DataTypes.DATE,
        allowNull: true
      });
    }
  },

  down: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();
    const usersTableExists = tables.some((table: any) =>
      String(typeof table === "string" ? table : table.tableName).toLowerCase() === "users"
    );
    if (!usersTableExists) return;

    const columns = await queryInterface.describeTable(TABLE_NAME) as Record<string, unknown>;
    if (columns.passwordResetExpiresAt) {
      await queryInterface.removeColumn(TABLE_NAME, "passwordResetExpiresAt");
    }
    if (columns.passwordResetTokenHash) {
      await queryInterface.removeColumn(TABLE_NAME, "passwordResetTokenHash");
    }
  }
};
