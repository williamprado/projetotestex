import { QueryInterface } from "sequelize";

// Módulo Postagens: publicações em redes sociais criadas pela empresa e
// despachadas pela API de posts do Zernio (mesmo hub já usado em Canais).
// Guardamos o post localmente para histórico, status por plataforma e
// auditoria de quem publicou — o Zernio é a fonte do agendamento/entrega.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS "social_posts" (
        id              SERIAL PRIMARY KEY,
        "companyId"     INTEGER NOT NULL REFERENCES "Companies"(id) ON DELETE CASCADE,
        "userId"        INTEGER REFERENCES "Users"(id) ON DELETE SET NULL,
        content         TEXT NOT NULL DEFAULT '',
        "mediaItems"    JSONB NOT NULL DEFAULT '[]',
        targets         JSONB NOT NULL DEFAULT '[]',
        status          VARCHAR(30) NOT NULL DEFAULT 'draft',
        "scheduledFor"  TIMESTAMPTZ,
        timezone        VARCHAR(80),
        "zernioPostId"  VARCHAR(255),
        "errorMessage"  TEXT,
        "aiGenerated"   BOOLEAN NOT NULL DEFAULT FALSE,
        metadata        JSONB,
        "createdAt"     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt"     TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS "social_posts_company_created_idx"
        ON "social_posts" ("companyId", "createdAt" DESC);

      CREATE INDEX IF NOT EXISTS "social_posts_company_status_idx"
        ON "social_posts" ("companyId", status);
    `);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      DROP TABLE IF EXISTS "social_posts";
    `);
  }
};
