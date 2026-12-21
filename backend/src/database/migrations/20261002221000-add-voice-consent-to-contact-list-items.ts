import { DataTypes, QueryInterface } from "sequelize";
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("ContactListItems", "voiceConsentAt", { type: DataTypes.DATE, allowNull: true });
    await queryInterface.addColumn("ContactListItems", "voiceBlockedAt", { type: DataTypes.DATE, allowNull: true });
    await queryInterface.addColumn("ContactListItems", "voiceConsentSource", { type: DataTypes.STRING(80), allowNull: true });
    await queryInterface.addIndex("ContactListItems", ["companyId", "contactListId", "voiceConsentAt", "voiceBlockedAt"], { name: "contact_list_items_voice_eligibility" });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeIndex("ContactListItems", "contact_list_items_voice_eligibility");
    for (const column of ["voiceConsentSource", "voiceBlockedAt", "voiceConsentAt"]) await queryInterface.removeColumn("ContactListItems", column);
  }
};
