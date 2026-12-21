import { QueryInterface, Op } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.bulkUpdate(
        "CallProviderSettings",
        {
          defaultProvider: "sip",
          wavoipEnabled: false,
          updatedAt: new Date()
        },
        {
          [Op.or]: [
            { defaultProvider: "wavoip" },
            { wavoipEnabled: true }
          ]
        },
        { transaction }
      );
    });
  },

  // Legacy Wavoip data is intentionally retained, but an active provider cannot
  // be restored automatically during rollback.
  down: async () => undefined
};
