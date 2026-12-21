import { QueryInterface, DataTypes } from "sequelize";

// Canal de conversa do Copiloto: vincula uma conexão (WhatsApp, Instagram,
// Facebook, WhatsApp oficial) ao Copiloto para o gestor conversar com ele de
// fora da plataforma. Só os números liberados falam com o Copiloto — sem essa
// lista, qualquer pessoa que mandasse mensagem para a conexão teria acesso
// aos dados da operação.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.createTable("AiCopilotChannels", {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false
      },
      companyId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "Companies", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      whatsappId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "Whatsapps", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      userId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "Users", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      allowedNumbers: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: []
      },
      keyword: { type: DataTypes.STRING, allowNull: true },
      active: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
      },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });

    await queryInterface.addIndex("AiCopilotChannels", ["companyId", "whatsappId"], {
      unique: true,
      name: "ai_copilot_channels_company_whatsapp"
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("AiCopilotChannels");
  }
};
