import { QueryInterface, DataTypes, QueryTypes } from "sequelize";

// Várias chaves de API NOMEADAS por provedor de IA (superadmin, tela APIs).
// Cada chave tem nome ("OpenAI, chave 1"), a chave em si, o catálogo de
// modelos sincronizado com ela e um flag de padrão. As cadeias do módulo IA
// (texto, mídia e áudio) podem apontar para uma chave específica; vazio =
// chave padrão do provedor. A chave legada única (Settings companyId=1,
// "<provedor>ApiKey") vira a primeira linha de cada provedor, para nada
// deixar de funcionar.
const PROVIDERS = ["openai", "gemini", "openrouter", "groq", "claude", "nvidia", "elevenlabs"];

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();
    if (!tables.includes("AiProviderKeys")) {
      await queryInterface.createTable("AiProviderKeys", {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        provider: { type: DataTypes.STRING(30), allowNull: false },
        name: { type: DataTypes.STRING(120), allowNull: false },
        apiKey: { type: DataTypes.TEXT, allowNull: false },
        models: { type: DataTypes.TEXT, allowNull: true },
        lastSyncAt: { type: DataTypes.DATE, allowNull: true },
        isDefault: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
        active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
      await queryInterface.addIndex("AiProviderKeys", ["provider", "isDefault"]);
    }

    // Migra a chave única legada de cada provedor para a primeira linha.
    for (const provider of PROVIDERS) {
      const existing: any[] = await queryInterface.sequelize.query(
        `SELECT id FROM "AiProviderKeys" WHERE provider = :provider LIMIT 1`,
        { replacements: { provider }, type: QueryTypes.SELECT }
      );
      if (existing.length) continue;

      const rows: any[] = await queryInterface.sequelize.query(
        `SELECT key, value FROM "Settings" WHERE "companyId" = 1 AND key IN (:keys)`,
        {
          replacements: {
            keys: [`${provider}ApiKey`, `${provider}Models`, `${provider}ModelsLastSyncAt`]
          },
          type: QueryTypes.SELECT
        }
      );
      const byKey: Record<string, string> = {};
      rows.forEach(row => { byKey[row.key] = row.value; });
      const apiKey = String(byKey[`${provider}ApiKey`] || "").trim();
      if (!apiKey) continue;

      const lastSyncRaw = String(byKey[`${provider}ModelsLastSyncAt`] || "").trim();
      const lastSyncAt = lastSyncRaw && !Number.isNaN(new Date(lastSyncRaw).getTime())
        ? new Date(lastSyncRaw)
        : null;

      await queryInterface.bulkInsert("AiProviderKeys", [{
        provider,
        name: "Chave 1",
        apiKey,
        models: byKey[`${provider}Models`] || null,
        lastSyncAt,
        isDefault: true,
        active: true,
        createdAt: new Date(),
        updatedAt: new Date()
      }]);
    }
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("AiProviderKeys");
  }
};
