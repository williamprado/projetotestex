import { QueryInterface, DataTypes } from "sequelize";

// Fase 2 do Copiloto: conversa em grupo de agentes. agentKeys guarda os
// membros do grupo (NULL/vazio = conversa de um agente só, comportamento
// antigo). agentKey em AiCopilotMessages identifica qual agente respondeu
// cada mensagem (badge no chat).
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const conversations: any = await queryInterface
      .describeTable("AiCopilotConversations")
      .catch(() => ({}));

    if (!conversations.agentKeys) {
      await queryInterface.addColumn("AiCopilotConversations", "agentKeys", {
        type: DataTypes.JSONB,
        allowNull: true
      });
    }

    const messages: any = await queryInterface
      .describeTable("AiCopilotMessages")
      .catch(() => ({}));

    if (!messages.agentKey) {
      await queryInterface.addColumn("AiCopilotMessages", "agentKey", {
        type: DataTypes.STRING(64),
        allowNull: true
      });
    }
  },

  down: async (queryInterface: QueryInterface) => {
    const messages: any = await queryInterface
      .describeTable("AiCopilotMessages")
      .catch(() => ({}));
    if (messages.agentKey) {
      await queryInterface.removeColumn("AiCopilotMessages", "agentKey");
    }

    const conversations: any = await queryInterface
      .describeTable("AiCopilotConversations")
      .catch(() => ({}));
    if (conversations.agentKeys) {
      await queryInterface.removeColumn("AiCopilotConversations", "agentKeys");
    }
  }
};
