import { QueryInterface } from "sequelize";

/** Voice agents are company-scoped prompts and intentionally need no chat queue. */
module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    // Sequelize 5 changeColumn() does not emit DROP NOT NULL on PostgreSQL
    // when this column already has a foreign key; it only adds another FK.
    // Altering nullability directly preserves the existing FK and its data.
    await queryInterface.sequelize.query(
      'ALTER TABLE "Prompts" ALTER COLUMN "queueId" DROP NOT NULL'
    );
  },
  down: async (queryInterface: QueryInterface): Promise<void> => {
    const [[result]]: any = await queryInterface.sequelize.query(
      'SELECT COUNT(*)::int AS count FROM "Prompts" WHERE "queueId" IS NULL'
    );
    if (Number(result.count) > 0) {
      throw new Error("Cannot restore Prompts.queueId NOT NULL while queue-less prompts exist");
    }
    await queryInterface.sequelize.query(
      'ALTER TABLE "Prompts" ALTER COLUMN "queueId" SET NOT NULL'
    );
  }
};
