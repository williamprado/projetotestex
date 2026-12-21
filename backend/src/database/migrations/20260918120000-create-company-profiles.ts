import { QueryInterface, DataTypes } from "sequelize";

// Perfil da empresa: quem ela é, o que vende, para quem e como fala.
//
// Hoje esse conhecimento está espalhado. Cada agente de IA repete a descrição
// do negócio dentro do próprio prompt, o Copiloto tem a dele, e a retomada de
// conversa não tem nenhuma. Quando a empresa muda de posicionamento, é preciso
// caçar e reescrever todos, e sempre sobra um desatualizado falando do negócio
// antigo com o cliente.
//
// Aqui o perfil é um registro só, lido por todo o ecossistema. É também o que
// alimenta a configuração assistida: a IA lê isto para propor etiquetas, funil
// e agente já com a cara da empresa.
//
// Tabela nova em vez de colunas em Companies: aquele model é da cobrança
// (plano, vencimento, recorrência, créditos) e é mexido pelo superadmin. Perfil
// comercial não pertence ali.

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table = await queryInterface
      .describeTable("CompanyProfiles")
      .catch(() => null);
    if (table) return;

    await queryInterface.createTable("CompanyProfiles", {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false
      },
      companyId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true,
        references: { model: "Companies", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      // Nome falado. Pode diferir da razão social em Companies.name: "Empresa
      // Corporation LTDA" não se diz numa conversa de WhatsApp.
      displayName: {
        type: DataTypes.STRING(160),
        allowNull: true
      },
      // Nicho principal, em uma linha ("clínica de estética", "imobiliária").
      niche: {
        type: DataTypes.STRING(120),
        allowNull: true
      },
      // Setores em que atua, quando é mais de um.
      segments: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: []
      },
      description: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      targetAudience: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      // Produtos e serviços em texto. O catálogo de Produtos continua sendo a
      // fonte para envio; isto é o que a IA lê para entender a oferta, incluindo
      // o que não está cadastrado como produto.
      products: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      differentials: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      // Horário como a empresa conta para o cliente. O expediente que BLOQUEIA
      // atendimento continua em Companies.schedules: são coisas diferentes, e
      // misturar faria uma frase de prompt desligar o atendimento.
      businessHours: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      website: {
        type: DataTypes.STRING(255),
        allowNull: true
      },
      // { instagram, facebook, linkedin, youtube, tiktok, outro }
      socialLinks: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: {}
      },
      toneOfVoice: {
        type: DataTypes.STRING(200),
        allowNull: true
      },
      // 'pending' | 'done' | 'skipped'. Decide se o convite de configuração
      // aparece. 'skipped' existe para quem fechou o convite: insistir depois
      // de um "agora não" é a forma mais rápida de virar ruído.
      onboardingStatus: {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: "pending"
      },
      onboardingCompletedAt: {
        type: DataTypes.DATE,
        allowNull: true
      },
      // O que a IA gerou e foi aplicado: ids de etiquetas, funil e agente. É o
      // que impede aplicar duas vezes e o que permite ao gestor saber depois de
      // onde veio aquele funil que ele não lembra de ter criado.
      generated: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: {}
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
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("CompanyProfiles");
  }
};
