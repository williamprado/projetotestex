import { QueryInterface, DataTypes } from "sequelize";

// Tentativas de recuperação de conversa abandonada pelo agente.
//
// A tabela existe por um motivo só: impedir repetição. Sem um registro de
// "já tentei com esta pessoa, neste negócio, neste ciclo", a varredura roda de
// novo a cada dez minutos e manda a mesma mensagem de retomada para sempre —
// que é a forma mais rápida de transformar um sistema de vendas numa fonte de
// bloqueio no WhatsApp.
//
// Não cabia no FollowUpLog: aquele é o registro de uma campanha configurada por
// um humano e exige campanha e estágio. Aqui quem decide retomar é o agente.

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table = await queryInterface
      .describeTable("AiRecoveryAttempts")
      .catch(() => null);
    if (table) return;

    await queryInterface.createTable("AiRecoveryAttempts", {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false
      },
      companyId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "Companies", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      ticketId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "Tickets", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      contactId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "Contacts", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      // Negócio em jogo quando a retomada foi disparada. Opcional: a pessoa
      // pode ter sumido antes de existir card.
      opportunityId: {
        type: DataTypes.INTEGER,
        allowNull: true
      },
      // Qual tentativa é esta na sequência (1ª, 2ª...). É o que permite parar
      // depois de N sem inventar uma segunda tabela de contagem.
      attempt: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1
      },
      // Id da última mensagem antes do silêncio. Duas varreduras sobre o MESMO
      // silêncio não podem valer como dois ciclos: é este campo que amarra a
      // tentativa ao silêncio específico que a motivou.
      anchorMessageId: {
        type: DataTypes.STRING,
        allowNull: true
      },
      minutesSilent: {
        type: DataTypes.INTEGER,
        allowNull: true
      },
      // 'sent' | 'failed' | 'skipped' | 'answered'
      status: {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: "sent"
      },
      // A mensagem que saiu, guardada como saiu. Sem isso ninguém consegue
      // auditar depois o que a IA falou em nome da empresa.
      message: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      error: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      answeredAt: {
        type: DataTypes.DATE,
        allowNull: true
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

    // A varredura pergunta sempre a mesma coisa: "o que já tentei com este
    // contato, recentemente?". Sem o índice, essa pergunta vira varredura de
    // tabela inteira a cada dez minutos.
    await queryInterface.addIndex("AiRecoveryAttempts", [
      "companyId",
      "contactId",
      "createdAt"
    ]);
    await queryInterface.addIndex("AiRecoveryAttempts", ["ticketId"]);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("AiRecoveryAttempts");
  }
};
