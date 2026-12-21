import { QueryInterface, DataTypes } from "sequelize";

// Fase 1 do Copiloto: memória por agente. agent_key NULL = memória da empresa
// (compartilhada por todos os agentes); preenchido = memória exclusiva do
// agente (ex.: "vendas", "atendimento", "campanhas").
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface
      .describeTable("ai_copilot_memories")
      .catch(() => ({}));

    if (!table.agent_key) {
      await queryInterface.addColumn("ai_copilot_memories", "agent_key", {
        type: DataTypes.STRING(64),
        allowNull: true
      });
      await queryInterface.sequelize.query(`
        CREATE INDEX IF NOT EXISTS ai_copilot_memories_agent_idx
        ON ai_copilot_memories (company_id, agent_key);
      `);
    }
  },

  down: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface
      .describeTable("ai_copilot_memories")
      .catch(() => ({}));

    if (table.agent_key) {
      await queryInterface.removeColumn("ai_copilot_memories", "agent_key");
    }
  }
};
