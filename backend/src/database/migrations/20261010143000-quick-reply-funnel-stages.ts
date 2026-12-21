import { QueryInterface } from "sequelize";

export default {
  up: async (q: QueryInterface): Promise<void> => {
    await q.sequelize.transaction(async transaction => {
      await q.sequelize.query(
        `
        CREATE UNIQUE INDEX IF NOT EXISTS quick_groups_tenant_key ON quick_reply_groups(id,"companyId");
        ALTER TABLE quick_reply_groups ADD COLUMN IF NOT EXISTS "stagesInitialized" BOOLEAN NOT NULL DEFAULT false;
        ALTER TABLE quick_reply_groups ALTER COLUMN description TYPE VARCHAR(1000);
        CREATE TABLE IF NOT EXISTS quick_reply_stages (
          id SERIAL PRIMARY KEY, "companyId" INTEGER NOT NULL, "groupId" INTEGER NOT NULL,
          name VARCHAR(120) NOT NULL, description VARCHAR(1000) NOT NULL DEFAULT '',
          "sortOrder" INTEGER NOT NULL DEFAULT 0,
          "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(), "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE(id,"groupId","companyId"),
          FOREIGN KEY("groupId","companyId") REFERENCES quick_reply_groups(id,"companyId") ON DELETE RESTRICT
        );
        ALTER TABLE quick_replies ADD COLUMN IF NOT EXISTS "stageId" INTEGER;
        -- Preserve every template. Invalid legacy classifications become loose replies in their own company.
        UPDATE quick_replies r SET "groupId"=NULL,"stageId"=NULL WHERE "groupId" IS NOT NULL
          AND NOT EXISTS(SELECT 1 FROM quick_reply_groups g WHERE g.id=r."groupId" AND g."companyId"=r."companyId");
        INSERT INTO quick_reply_stages("companyId","groupId",name,"sortOrder")
          SELECT "companyId",id,'Geral',0 FROM quick_reply_groups WHERE NOT "stagesInitialized";
        UPDATE quick_replies r SET "stageId"=s.id FROM quick_reply_stages s,quick_reply_groups g
          WHERE r."groupId"=g.id AND r."companyId"=g."companyId" AND NOT g."stagesInitialized"
          AND s."groupId"=g.id AND s."companyId"=g."companyId" AND s.name='Geral';
        UPDATE quick_reply_groups SET "stagesInitialized"=true WHERE NOT "stagesInitialized";
        DO $$ BEGIN
          IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='quick_reply_stage_tenant_fk') THEN
            ALTER TABLE quick_replies ADD CONSTRAINT quick_reply_stage_tenant_fk
              FOREIGN KEY("stageId","groupId","companyId") REFERENCES quick_reply_stages(id,"groupId","companyId") ON DELETE RESTRICT;
          END IF;
          IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='quick_reply_classification_check') THEN
            ALTER TABLE quick_replies ADD CONSTRAINT quick_reply_classification_check
              CHECK (("groupId" IS NULL AND "stageId" IS NULL) OR ("groupId" IS NOT NULL AND "stageId" IS NOT NULL));
          END IF;
        END $$;
        CREATE INDEX IF NOT EXISTS quick_reply_stage_order ON quick_replies("companyId","stageId","sortOrder",id);
        CREATE INDEX IF NOT EXISTS quick_stages_group_order ON quick_reply_stages("companyId","groupId","sortOrder",id);
      `,
        { transaction }
      );
    });
  },
  down: async (q: QueryInterface): Promise<void> => {
    await q.sequelize.transaction(async transaction => {
      await q.sequelize.query(
        `ALTER TABLE quick_replies DROP CONSTRAINT IF EXISTS quick_reply_classification_check;
        ALTER TABLE quick_replies DROP CONSTRAINT IF EXISTS quick_reply_stage_tenant_fk;
        ALTER TABLE quick_replies DROP COLUMN IF EXISTS "stageId";
        DROP TABLE IF EXISTS quick_reply_stages;
        ALTER TABLE quick_reply_groups DROP COLUMN IF EXISTS "stagesInitialized";
        DROP INDEX IF EXISTS quick_groups_tenant_key;`,
        { transaction }
      );
    });
  }
};
