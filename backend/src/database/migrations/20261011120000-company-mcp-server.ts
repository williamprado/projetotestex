import { QueryInterface } from "sequelize";

export default {
  up: async (q: QueryInterface): Promise<void> => {
    await q.sequelize.transaction(async transaction => {
      await q.sequelize.query(
        `
        CREATE TABLE company_mcp_connections (
          id UUID PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES "Companies"(id) ON DELETE CASCADE,
          actor_id INTEGER REFERENCES "Users"(id) ON DELETE SET NULL,
          name VARCHAR(100) NOT NULL, scopes JSONB NOT NULL DEFAULT '[]',
          origins JSONB NOT NULL DEFAULT '[]', active BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(id, company_id)
        );
        CREATE TABLE company_mcp_tokens (
          id UUID PRIMARY KEY, connection_id UUID NOT NULL REFERENCES company_mcp_connections(id) ON DELETE CASCADE,
          token_hash VARCHAR(64) NOT NULL UNIQUE, expires_at TIMESTAMPTZ NOT NULL,
          revoked BOOLEAN NOT NULL DEFAULT false, last_used_at TIMESTAMPTZ,
          actor_id INTEGER REFERENCES "Users"(id) ON DELETE CASCADE, scopes JSONB,
          client_id UUID, refresh_hash VARCHAR(64) UNIQUE, refresh_expires_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE company_mcp_calls (
          id UUID PRIMARY KEY, connection_id UUID NOT NULL, company_id INTEGER NOT NULL,
          actor_id INTEGER REFERENCES "Users"(id) ON DELETE SET NULL,
          tool VARCHAR(80) NOT NULL, request_key VARCHAR(80), arguments_hash VARCHAR(64) NOT NULL,
          status VARCHAR(16) NOT NULL CHECK(status IN ('pending','success','failed','denied')),
          result JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), completed_at TIMESTAMPTZ,
          FOREIGN KEY(connection_id, company_id) REFERENCES company_mcp_connections(id, company_id) ON DELETE CASCADE,
          UNIQUE(connection_id, request_key)
        );
        CREATE INDEX company_mcp_calls_company_date ON company_mcp_calls(company_id, created_at DESC);
        CREATE TABLE company_mcp_rate (
          bucket VARCHAR(100) PRIMARY KEY, hits INTEGER NOT NULL, expires_at TIMESTAMPTZ NOT NULL
        );
        CREATE TABLE company_mcp_clients (
          id UUID PRIMARY KEY, connection_id UUID NOT NULL REFERENCES company_mcp_connections(id) ON DELETE CASCADE,
          name VARCHAR(100) NOT NULL, redirects JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        ALTER TABLE company_mcp_tokens ADD FOREIGN KEY(client_id) REFERENCES company_mcp_clients(id) ON DELETE CASCADE;
        CREATE TABLE company_mcp_authorizations (
          id UUID PRIMARY KEY, connection_id UUID NOT NULL REFERENCES company_mcp_connections(id) ON DELETE CASCADE,
          client_id UUID NOT NULL REFERENCES company_mcp_clients(id) ON DELETE CASCADE,
          redirect_uri VARCHAR(2048) NOT NULL, state VARCHAR(1000) NOT NULL, challenge VARCHAR(43) NOT NULL,
          scopes JSONB NOT NULL, actor_id INTEGER REFERENCES "Users"(id) ON DELETE CASCADE,
          code_hash VARCHAR(64) UNIQUE, expires_at TIMESTAMPTZ NOT NULL,
          decided BOOLEAN NOT NULL DEFAULT false, consumed BOOLEAN NOT NULL DEFAULT false
        );
      `,
        { transaction }
      );
    });
  },
  down: async (q: QueryInterface): Promise<void> => {
    await q.sequelize.transaction(async transaction => {
      await q.sequelize.query(
        `DROP TABLE company_mcp_authorizations; DROP TABLE company_mcp_rate; DROP TABLE company_mcp_calls;
        DROP TABLE company_mcp_tokens; DROP TABLE company_mcp_clients; DROP TABLE company_mcp_connections;`,
        { transaction }
      );
    });
  }
};
