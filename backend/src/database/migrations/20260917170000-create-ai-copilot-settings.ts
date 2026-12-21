import { QueryInterface, DataTypes } from "sequelize";

// Identidade do Copiloto por empresa.
//
// O sistema é multiempresa: cada uma batiza o próprio assistente, diz como quer
// ser tratada e em que idioma. Sem isso, toda empresa recebia a mesma abertura
// genérica ("Sou o Copiloto IA do AtendZappy"), que é o nome do produto, não o
// do assistente dela.

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table = await queryInterface
      .describeTable("AiCopilotSettings")
      .catch(() => null);
    if (table) return;

    await queryInterface.createTable("AiCopilotSettings", {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false
      },
      companyId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true,
        references: { model: "Companies", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      assistantName: {
        type: DataTypes.STRING(60),
        allowNull: false,
        defaultValue: "Jarvis"
      },
      // Nome pelo qual o assistente chama a empresa em voz alta. Pode diferir da
      // razão social cadastrada: "Empresa Corporation LTDA" não se fala numa
      // saudação.
      companyDisplayName: {
        type: DataTypes.STRING(120),
        allowNull: true
      },
      // Como o assistente trata quem fala com ele ("senhor", "você", o primeiro
      // nome). É o que dá o tom da conversa.
      ownerTitle: {
        type: DataTypes.STRING(60),
        allowNull: false,
        defaultValue: "senhor"
      },
      tone: {
        type: DataTypes.STRING(30),
        allowNull: false,
        defaultValue: "proximo"
      },
      // Texto livre acrescentado ao prompt. É onde a persona escrita pela IA no
      // assistente de configuração fica guardada.
      personaNotes: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      language: {
        type: DataTypes.STRING(10),
        allowNull: false,
        defaultValue: "pt-BR"
      },
      timezone: {
        type: DataTypes.STRING(60),
        allowNull: false,
        defaultValue: "America/Sao_Paulo"
      },
      // Saudação por horário (bom dia / boa tarde / boa noite / madrugada).
      greetingEnabled: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
      },
      onboardingDone: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
      },
      createdAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW
      },
      updatedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW
      }
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("AiCopilotSettings");
  }
};
