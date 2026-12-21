import { DataTypes, QueryInterface } from "sequelize";
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.createTable("VoiceCallMetrics", {
      id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
      companyId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Companies", key: "id" }, onDelete: "CASCADE" },
      sipCallLogId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "SipCallLogs", key: "id" }, onDelete: "CASCADE" },
      voiceAgentId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Prompts", key: "id" }, onDelete: "CASCADE" },
      callId: { type: DataTypes.STRING, allowNull: false }, generation: { type: DataTypes.INTEGER, allowNull: false },
      sttMs: { type: DataTypes.INTEGER }, llmTtsMs: { type: DataTypes.INTEGER }, firstAudioMs: { type: DataTypes.INTEGER }, turnMs: { type: DataTypes.INTEGER },
      audioProvider: { type: DataTypes.STRING(80) }, fallbackIndex: { type: DataTypes.INTEGER }, outcome: { type: DataTypes.STRING(32), allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false }, updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await queryInterface.addConstraint("VoiceCallMetrics", ["companyId", "callId", "generation"], { type: "unique", name: "voice_call_metrics_turn_unique" });
    await queryInterface.addIndex("VoiceCallMetrics", ["companyId", "createdAt"], { name: "voice_call_metrics_company_time" });
  },
  down: (queryInterface: QueryInterface) => queryInterface.dropTable("VoiceCallMetrics")
};
