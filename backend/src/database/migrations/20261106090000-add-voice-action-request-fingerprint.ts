import { DataTypes, QueryInterface } from "sequelize";

module.exports = {
  up: (queryInterface: QueryInterface) => queryInterface.addColumn("VoiceToolExecutions", "requestFingerprint", { type: DataTypes.STRING(64), allowNull: true }),
  down: (queryInterface: QueryInterface) => queryInterface.removeColumn("VoiceToolExecutions", "requestFingerprint")
};
