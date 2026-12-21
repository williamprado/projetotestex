import { QueryInterface } from "sequelize";

export default {
  up: async (query: QueryInterface): Promise<void> => {
    await query.sequelize.transaction(async transaction => {
      // Older installations provisioned tutorial_videos from the SQL baseline
      // instead of a migration. Bootstrap it without replacing existing rows.
      await query.sequelize.query(`
        CREATE TABLE IF NOT EXISTS tutorial_videos (
          id SERIAL PRIMARY KEY, title VARCHAR(255) NOT NULL, description TEXT,
          video_url VARCHAR(512) NOT NULL, thumbnail_url VARCHAR(512),
          company_id INTEGER NOT NULL REFERENCES "Companies"(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES "Users"(id) ON DELETE CASCADE,
          is_active BOOLEAN NOT NULL DEFAULT true, views_count INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE tutorial_categories (
          id SERIAL PRIMARY KEY,
          company_id INTEGER NOT NULL REFERENCES "Companies"(id) ON DELETE CASCADE,
          name VARCHAR(120) NOT NULL, description VARCHAR(500), sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX tutorial_categories_owner_order ON tutorial_categories(company_id, sort_order, id);
        ALTER TABLE tutorial_videos ADD COLUMN category_id INTEGER REFERENCES tutorial_categories(id) ON DELETE SET NULL;
        ALTER TABLE tutorial_videos ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE tutorial_videos ADD COLUMN content_text TEXT;
        ALTER TABLE tutorial_videos ADD COLUMN action_path VARCHAR(160);
        CREATE INDEX tutorial_videos_guide_catalog ON tutorial_videos(company_id, is_active, sort_order, id);
        CREATE TABLE tutorial_progress (
          id SERIAL PRIMARY KEY,
          company_id INTEGER NOT NULL REFERENCES "Companies"(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES "Users"(id) ON DELETE CASCADE,
          tutorial_video_id INTEGER NOT NULL REFERENCES tutorial_videos(id) ON DELETE CASCADE,
          completed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE(company_id, user_id, tutorial_video_id)
        );`, { transaction });
    });
  },
  down: async (query: QueryInterface): Promise<void> => {
    await query.sequelize.transaction(async transaction => {
      await query.sequelize.query(`
        DROP TABLE tutorial_progress;
        DROP INDEX tutorial_videos_guide_catalog;
        ALTER TABLE tutorial_videos DROP COLUMN action_path, DROP COLUMN content_text, DROP COLUMN sort_order, DROP COLUMN category_id;
        DROP TABLE tutorial_categories;
      `, { transaction });
      // Keep the original tutorial catalog, including on SQL-baseline installs.
    });
  }
};
