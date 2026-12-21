import { QueryInterface, DataTypes, Op } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.addColumn("SipDidRoutes", "voiceAgentId", {
      type: DataTypes.INTEGER, allowNull: true,
      references: { model: "Prompts", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL"
    });
    await queryInterface.addColumn("SipCallLogs", "inboundVoiceIdempotencyKey", { type: DataTypes.STRING(180), allowNull: true });
    await queryInterface.addIndex("SipCallLogs", ["inboundVoiceIdempotencyKey"], {
      name: "idx_sip_logs_inbound_voice_idempotency_unique", unique: true,
      where: { inboundVoiceIdempotencyKey: { [Op.ne]: null } }
    });
  },
  down: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.removeIndex("SipCallLogs", "idx_sip_logs_inbound_voice_idempotency_unique");
    await queryInterface.removeColumn("SipCallLogs", "inboundVoiceIdempotencyKey");
    await queryInterface.removeColumn("SipDidRoutes", "voiceAgentId");
  }
};
