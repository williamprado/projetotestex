import { QueryInterface, DataTypes, Op } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    const table: any = await queryInterface.describeTable("Whatsapps");
    if (!table.wacallsSessionId) {
      await queryInterface.addColumn("Whatsapps", "wacallsSessionId", {
        type: DataTypes.STRING,
        allowNull: true
      });
    }
    const indexes = await queryInterface.showIndex("Whatsapps") as unknown as any[];
    if (!indexes.some(index => index.name === "whatsapps_wacalls_session_id_unique")) {
      await queryInterface.addIndex("Whatsapps", ["wacallsSessionId"], {
        name: "whatsapps_wacalls_session_id_unique",
        unique: true,
        where: { wacallsSessionId: { [Op.ne]: null } }
      });
    }
  },
  down: async (queryInterface: QueryInterface): Promise<void> => {
    const indexes = await queryInterface.showIndex("Whatsapps") as unknown as any[];
    if (indexes.some(index => index.name === "whatsapps_wacalls_session_id_unique")) {
      await queryInterface.removeIndex("Whatsapps", "whatsapps_wacalls_session_id_unique");
    }
    const table: any = await queryInterface.describeTable("Whatsapps");
    if (table.wacallsSessionId) await queryInterface.removeColumn("Whatsapps", "wacallsSessionId");
  }
};
