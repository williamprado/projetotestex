import { QueryInterface, DataTypes } from "sequelize";

// Cache de pré-visualização de link.
//
// A chave é o hash da URL, e não a URL: endereço de rede social passa fácil dos
// 2000 caracteres e não caberia num índice único de texto no Postgres.
//
// O cache existe por dois motivos. Primeiro, uma campanha com o mesmo link para
// 500 contatos viraria 500 requisições de saída do servidor. Segundo, a falha
// também é guardada: sem isso, um endereço que não responde seria tentado de
// novo a cada abertura da conversa, por todos os atendentes ao mesmo tempo.

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table = await queryInterface
      .describeTable("LinkPreviews")
      .catch(() => null);
    if (table) return;

    await queryInterface.createTable("LinkPreviews", {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false
      },
      urlHash: {
        type: DataTypes.STRING(64),
        allowNull: false,
        unique: true
      },
      url: {
        type: DataTypes.TEXT,
        allowNull: false
      },
      status: {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: "ok"
      },
      title: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      description: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      siteName: {
        type: DataTypes.STRING(255),
        allowNull: true
      },
      // Arquivo baixado para a pasta pública. Servir a imagem a partir do
      // endereço original entregaria o IP do atendente ao site e quebraria nos
      // que recusam requisição vinda de fora.
      imageFile: {
        type: DataTypes.STRING(255),
        allowNull: true
      },
      fetchedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW
      },
      createdAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW
      },
      updatedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW
      }
    });

    await queryInterface.addIndex("LinkPreviews", ["fetchedAt"]);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("LinkPreviews");
  }
};
