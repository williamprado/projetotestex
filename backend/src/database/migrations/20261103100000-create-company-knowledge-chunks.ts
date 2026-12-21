import { QueryInterface } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query("CREATE EXTENSION IF NOT EXISTS vector;");
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS company_knowledge_chunks (
        id BIGSERIAL PRIMARY KEY,
        company_id INTEGER NOT NULL REFERENCES "Companies"(id) ON DELETE CASCADE,
        source_id INTEGER NOT NULL REFERENCES "CompanyKnowledgeSources"(id) ON DELETE CASCADE,
        chunk_index INTEGER NOT NULL,
        content TEXT NOT NULL,
        content_hash VARCHAR(64) NOT NULL,
        embedding vector(1536) NOT NULL,
        embedding_model VARCHAR(64) NOT NULL DEFAULT 'text-embedding-3-small',
        source_updated_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (company_id, source_id, chunk_index)
      );
      CREATE INDEX IF NOT EXISTS company_knowledge_chunks_source_idx
        ON company_knowledge_chunks(company_id, source_id);
      CREATE INDEX IF NOT EXISTS company_knowledge_chunks_embedding_idx
        ON company_knowledge_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
    `);
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query("DROP TABLE IF EXISTS company_knowledge_chunks;");
  }
};
