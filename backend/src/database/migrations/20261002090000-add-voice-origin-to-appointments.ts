import { QueryInterface, DataTypes } from "sequelize";

export default {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.addColumn("appointments", "voice_agent_id", { type: DataTypes.INTEGER, allowNull: true });
    await queryInterface.addColumn("appointments", "voice_call_id", { type: DataTypes.INTEGER, allowNull: true });
    await queryInterface.addColumn("appointments", "idempotency_key", { type: DataTypes.STRING(120), allowNull: true });
    await queryInterface.addIndex("appointments", ["company_id", "source", "idempotency_key"], { unique: true, name: "appointments_voice_idempotency_unique" });
    await queryInterface.addIndex("appointments", ["company_id", "source", "start_datetime"], { name: "appointments_voice_calendar_filter" });
  },
  down: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.removeIndex("appointments", "appointments_voice_calendar_filter");
    await queryInterface.removeIndex("appointments", "appointments_voice_idempotency_unique");
    await queryInterface.removeColumn("appointments", "idempotency_key");
    await queryInterface.removeColumn("appointments", "voice_call_id");
    await queryInterface.removeColumn("appointments", "voice_agent_id");
  }
};
