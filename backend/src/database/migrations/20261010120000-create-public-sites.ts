import { QueryInterface } from "sequelize";

export default {
  up: async (q: QueryInterface): Promise<void> => {
    await q.sequelize.transaction(async transaction => {
      await q.sequelize.query(
        `
        CREATE TABLE public_sites (
          company_id INTEGER PRIMARY KEY REFERENCES "Companies"(id) ON DELETE CASCADE,
          domain VARCHAR(253) UNIQUE, identity JSONB NOT NULL DEFAULT '{}',
          help JSONB NOT NULL DEFAULT '{}', revision INTEGER NOT NULL DEFAULT 1,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE public_documents (
          id UUID PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES "Companies"(id) ON DELETE CASCADE,
          kind VARCHAR(16) NOT NULL CHECK(kind IN ('sales','vsl','capture','category','article')),
          slug VARCHAR(120) NOT NULL, title VARCHAR(200) NOT NULL,
          status VARCHAR(16) NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
          content JSONB NOT NULL DEFAULT '{}', published_content JSONB,
          revision INTEGER NOT NULL DEFAULT 1, published_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE(company_id, kind, slug)
        );
        CREATE TABLE public_document_versions (
          id BIGSERIAL PRIMARY KEY, document_id UUID NOT NULL REFERENCES public_documents(id) ON DELETE CASCADE,
          company_id INTEGER NOT NULL, revision INTEGER NOT NULL, snapshot JSONB NOT NULL,
          user_id INTEGER NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE(document_id, revision)
        );
        CREATE TABLE public_submissions (
          id UUID PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES "Companies"(id) ON DELETE CASCADE,
          document_id UUID NOT NULL REFERENCES public_documents(id), idempotency_key VARCHAR(80) NOT NULL,
          payload JSONB NOT NULL, destination JSONB NOT NULL, status VARCHAR(16) NOT NULL DEFAULT 'pending',
          lead_id INTEGER, opportunity_id INTEGER, error VARCHAR(200), attempts INTEGER NOT NULL DEFAULT 0,
          next_at TIMESTAMPTZ NOT NULL DEFAULT now(), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          external_status VARCHAR(16) NOT NULL DEFAULT 'disabled', external_attempts INTEGER NOT NULL DEFAULT 0,
          external_next_at TIMESTAMPTZ NOT NULL DEFAULT now(), external_code VARCHAR(80),
          UNIQUE(document_id, idempotency_key)
        );
        CREATE INDEX public_submissions_queue ON public_submissions(status, next_at);
        CREATE TABLE public_site_events (
          id BIGSERIAL PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES "Companies"(id) ON DELETE CASCADE,
          document_id UUID REFERENCES public_documents(id) ON DELETE CASCADE,
          kind VARCHAR(24) NOT NULL, visitor_hash VARCHAR(64) NOT NULL,
          data JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX public_site_events_scope ON public_site_events(company_id, created_at);
        CREATE INDEX public_documents_published ON public_documents(company_id, kind, status);
      `,
        { transaction }
      );
    });
  },
  down: async (q: QueryInterface): Promise<void> => {
    await q.sequelize.query(
      "DROP TABLE public_site_events, public_submissions, public_document_versions, public_documents, public_sites;"
    );
  }
};
