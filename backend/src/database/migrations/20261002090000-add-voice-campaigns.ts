import { DataTypes, QueryInterface } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("Campaigns", "voiceAgentId", { type: DataTypes.INTEGER, allowNull: true });
    await queryInterface.addColumn("Campaigns", "voiceConcurrency", { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 });
    await queryInterface.addColumn("Campaigns", "voiceMaxAttempts", { type: DataTypes.INTEGER, allowNull: false, defaultValue: 2 });
    await queryInterface.addColumn("Campaigns", "voiceTimezone", { type: DataTypes.STRING(64), allowNull: false, defaultValue: "America/Sao_Paulo" });
    await queryInterface.addColumn("Campaigns", "voiceWindowStart", { type: DataTypes.STRING(5), allowNull: false, defaultValue: "09:00" });
    await queryInterface.addColumn("Campaigns", "voiceWindowEnd", { type: DataTypes.STRING(5), allowNull: false, defaultValue: "18:00" });

    await queryInterface.createTable("VoiceCampaignCalls", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      companyId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Companies", key: "id" }, onDelete: "CASCADE" },
      campaignId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Campaigns", key: "id" }, onDelete: "CASCADE" },
      contactListItemId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "ContactListItems", key: "id" }, onDelete: "CASCADE" },
      contactId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Contacts", key: "id" }, onDelete: "SET NULL" },
      sipCallLogId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "SipCallLogs", key: "id" }, onDelete: "SET NULL" },
      status: { type: DataTypes.STRING(32), allowNull: false, defaultValue: "pending" },
      attempt: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      idempotencyKey: { type: DataTypes.STRING(160), allowNull: false },
      nextAttemptAt: { type: DataTypes.DATE, allowNull: true },
      lastErrorCode: { type: DataTypes.STRING(64), allowNull: true },
      providerCallId: { type: DataTypes.STRING, allowNull: true },
      result: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await queryInterface.addConstraint("VoiceCampaignCalls", ["companyId", "idempotencyKey"], { type: "unique", name: "voice_campaign_calls_company_idempotency_unique" });
    await queryInterface.addIndex("VoiceCampaignCalls", ["companyId", "campaignId", "status"], { name: "voice_campaign_calls_scope_status" });
    await queryInterface.addIndex("VoiceCampaignCalls", ["status", "nextAttemptAt"], { name: "voice_campaign_calls_retry" });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("VoiceCampaignCalls");
    for (const column of ["voiceWindowEnd", "voiceWindowStart", "voiceTimezone", "voiceMaxAttempts", "voiceConcurrency", "voiceAgentId"]) {
      await queryInterface.removeColumn("Campaigns", column);
    }
  }
};
