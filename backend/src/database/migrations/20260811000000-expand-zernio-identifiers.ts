// sequelize-cli loads migrations as CommonJS modules.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DataTypes } = require("sequelize");

module.exports = {
  up: async (queryInterface: any) => {
    await queryInterface.changeColumn("Messages", "wid", {
      type: DataTypes.TEXT,
      allowNull: true
    });
    await queryInterface.changeColumn("Messages", "externalMessageId", {
      type: DataTypes.TEXT,
      allowNull: true
    });
    await queryInterface.changeColumn("zernio_webhook_events", "eventId", {
      type: DataTypes.TEXT,
      allowNull: false
    });
  },

  down: async () => {
    // Keep long provider identifiers intact during rollback as well.
  }
};
