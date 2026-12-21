import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.createTable("SupportChannels", {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      publicId: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      companyId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "Companies", key: "id" },
        onDelete: "CASCADE"
      },
      whatsappId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "Whatsapps", key: "id" },
        onDelete: "CASCADE"
      },
      name: { type: DataTypes.STRING(100), allowNull: false },
      enabled: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
      },
      allowedOrigins: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: []
      },
      knowledgeUrls: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: []
      },
      welcomeMessage: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: "Olá! Como podemos ajudar?"
      },
      promptId: { type: DataTypes.INTEGER, allowNull: true },
      queueId: { type: DataTypes.INTEGER, allowNull: true },
      internalGlobal: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
      },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await queryInterface.addIndex("SupportChannels", ["companyId"]);
    await queryInterface.createTable("SupportSessions", {
      id: { type: DataTypes.STRING(64), primaryKey: true },
      channelId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "SupportChannels", key: "id" },
        onDelete: "CASCADE"
      },
      companyId: { type: DataTypes.INTEGER, allowNull: false },
      ticketId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "Tickets", key: "id" },
        onDelete: "CASCADE"
      },
      tokenHash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      origin: { type: DataTypes.STRING(300), allowNull: false },
      internal: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
      },
      handoff: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
      },
      lastMessageWid: { type: DataTypes.STRING(100), allowNull: true },
      originCompanyId: { type: DataTypes.INTEGER, allowNull: true },
      originUserId: { type: DataTypes.INTEGER, allowNull: true },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await queryInterface.addIndex("SupportSessions", ["expiresAt"]);
    await queryInterface.createTable("SupportRateLimits", {
      key: { type: DataTypes.STRING(64), primaryKey: true },
      count: { type: DataTypes.INTEGER, allowNull: false },
      expiresAt: { type: DataTypes.DATE, allowNull: false }
    });
    await queryInterface.createTable("SupportMessageClaims", {
      key: { type: DataTypes.STRING(64), primaryKey: true },
      sessionId: {
        type: DataTypes.STRING(64),
        allowNull: false,
        references: { model: "SupportSessions", key: "id" },
        onDelete: "CASCADE"
      },
      createdAt: { type: DataTypes.DATE, allowNull: false }
    });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("SupportMessageClaims");
    await queryInterface.dropTable("SupportRateLimits");
    await queryInterface.dropTable("SupportSessions");
    await queryInterface.dropTable("SupportChannels");
  }
};
