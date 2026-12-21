import { QueryInterface } from "sequelize";

// Fusão do módulo Serviços dentro de Produtos:
// - Produtos ganha "recorrencia" (status de pagamento do produto/plano):
//   unica | semanal | mensal | trimestral | anual | ilimitado
// - Serviços existentes viram Produtos com tipo='servico' (valor = com
//   desconto quando houver; senão o original). Idempotente: não duplica
//   produtos já migrados (mesma empresa + nome + tipo servico).
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "Produtos"
        ADD COLUMN IF NOT EXISTS "recorrencia" VARCHAR(20) NOT NULL DEFAULT 'unica';

      INSERT INTO "Produtos"
        (tipo, nome, descricao, valor, status, "recorrencia", "companyId", "createdAt", "updatedAt")
      SELECT
        'servico',
        s.nome,
        s.descricao,
        COALESCE(s."valorComDesconto", s."valorOriginal", 0),
        'disponivel',
        'unica',
        s."companyId",
        NOW(),
        NOW()
      FROM "servicos" s
      WHERE NOT EXISTS (
        SELECT 1 FROM "Produtos" p
        WHERE p."companyId" = s."companyId"
          AND p.tipo = 'servico'
          AND p.nome = s.nome
      );
    `);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE "Produtos" DROP COLUMN IF EXISTS "recorrencia";
    `);
  }
};
