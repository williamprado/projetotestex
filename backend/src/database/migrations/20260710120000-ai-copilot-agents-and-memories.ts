import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const conversations: any = await queryInterface
      .describeTable("AiCopilotConversations")
      .catch(() => ({}));

    if (!conversations.agentKey) {
      await queryInterface.addColumn("AiCopilotConversations", "agentKey", {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: "geral"
      });
    }

    // Tabela de memórias com embedding pgVector (mesmo padrão do RAG externo).
    // Embedding é opcional: sem chave OpenAI a busca cai para ILIKE.
    await queryInterface.sequelize.query("CREATE EXTENSION IF NOT EXISTS vector;");
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS ai_copilot_memories (
        id SERIAL PRIMARY KEY,
        company_id INTEGER NOT NULL REFERENCES "Companies"(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        embedding vector(1536),
        created_by_user_id INTEGER REFERENCES "Users"(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS ai_copilot_memories_company_idx
      ON ai_copilot_memories (company_id);
    `);
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS ai_copilot_memories_embedding_idx
      ON ai_copilot_memories
      USING ivfflat (embedding vector_cosine_ops)
      WITH (lists = 100);
    `);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize
      .query("DROP TABLE IF EXISTS ai_copilot_memories;")
      .catch(() => undefined);

    const conversations: any = await queryInterface
      .describeTable("AiCopilotConversations")
      .catch(() => ({}));
    if (conversations.agentKey) {
      await queryInterface.removeColumn("AiCopilotConversations", "agentKey");
    }
  }
};
