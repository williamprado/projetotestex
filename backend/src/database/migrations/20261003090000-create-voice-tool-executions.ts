import { DataTypes, QueryInterface } from "sequelize";
module.exports = { up: async (queryInterface: QueryInterface) => {
  await queryInterface.createTable("VoiceToolExecutions", {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true }, companyId: { type: DataTypes.INTEGER, allowNull: false }, sipCallLogId: { type: DataTypes.INTEGER, allowNull: false }, voiceAgentId: { type: DataTypes.INTEGER, allowNull: false },
    toolName: { type: DataTypes.STRING(80), allowNull: false }, idempotencyKey: { type: DataTypes.STRING(180), allowNull: false }, status: { type: DataTypes.STRING(24), allowNull: false }, result: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
    createdAt: { type: DataTypes.DATE, allowNull: false }, updatedAt: { type: DataTypes.DATE, allowNull: false }
  });
  await queryInterface.addConstraint("VoiceToolExecutions", ["companyId", "idempotencyKey"], { type: "unique", name: "voice_tool_execution_idempotency_unique" });
  await queryInterface.addIndex("VoiceToolExecutions", ["companyId", "sipCallLogId"], { name: "voice_tool_execution_call" });
}, down: (queryInterface: QueryInterface) => queryInterface.dropTable("VoiceToolExecutions") };
