import { QueryInterface } from "sequelize";

// Formato da publicação (post, story, reel, carousel). O Zernio deriva Reels e
// carrossel da mídia enviada, mas o Story exige contentType explícito — e
// guardar a escolha permite validar a mídia antes de despachar e mostrar o
// formato no histórico.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "social_posts"
        ADD COLUMN IF NOT EXISTS "contentFormat" VARCHAR(20) NOT NULL DEFAULT 'post';
    `);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "social_posts" DROP COLUMN IF EXISTS "contentFormat";
    `);
  }
};
