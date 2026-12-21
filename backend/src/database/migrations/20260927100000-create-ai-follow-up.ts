import { QueryInterface, DataTypes } from "sequelize";

// Follow-up autônomo com IA (módulo Follow-ups).
//
// - AiFollowUpPolicies: configuração por empresa (horários de análise e de
//   disparo, modo automático/aprovação, limites, escopo, instruções).
// - AiFollowUpRuns: cada execução (análise ou disparo), agendada ou manual,
//   com contadores e resumo para o dashboard.
// - AiFollowUpTasks: uma decisão da IA por conversa/ciclo: seguir com
//   follow-up (mensagem sugerida, prioridade, horário), esperar, ignorar ou
//   pedir humano; e o resultado do envio (enviado, respondeu, ganho).
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = await queryInterface.showAllTables();

    if (!tables.includes("AiFollowUpPolicies")) {
      await queryInterface.createTable("AiFollowUpPolicies", {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        companyId: {
          type: DataTypes.INTEGER,
          references: { model: "Companies", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
          allowNull: false,
          unique: true
        },
        enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
        mode: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "auto" }, // auto | approval
        timezone: { type: DataTypes.STRING(60), allowNull: false, defaultValue: "America/Sao_Paulo" },
        analysisTimes: { type: DataTypes.JSONB, allowNull: false, defaultValue: ["07:00", "11:00", "15:00"] },
        dispatchTimes: { type: DataTypes.JSONB, allowNull: false, defaultValue: ["08:00", "17:00"] },
        lookbackDays: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 7 },
        minSilenceMinutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 120 },
        maxAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 3 },
        minHoursBetweenAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 20 },
        startHour: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 8 },
        endHour: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 20 },
        weekdaysOnly: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
        onlyWithOpportunity: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
        pipelineIds: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
        excludedStageIds: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
        whatsappIds: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
        dailyLimit: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 100 },
        maxAnalysisPerRun: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 60 },
        instructions: { type: DataTypes.TEXT, allowNull: true },
        resumeAttendantAi: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
        lastAnalysisSlot: { type: DataTypes.STRING(20), allowNull: true },
        lastDispatchSlot: { type: DataTypes.STRING(20), allowNull: true },
        lastAnalysisAt: { type: DataTypes.DATE, allowNull: true },
        lastDispatchAt: { type: DataTypes.DATE, allowNull: true },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
    }

    if (!tables.includes("AiFollowUpRuns")) {
      await queryInterface.createTable("AiFollowUpRuns", {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        companyId: {
          type: DataTypes.INTEGER,
          references: { model: "Companies", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
          allowNull: false
        },
        kind: { type: DataTypes.STRING(20), allowNull: false }, // analysis | dispatch
        trigger: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "scheduled" }, // scheduled | manual
        status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "running" }, // running | done | failed
        startedAt: { type: DataTypes.DATE, allowNull: false },
        finishedAt: { type: DataTypes.DATE, allowNull: true },
        scanned: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        analyzed: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        created: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        sent: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        skipped: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        failed: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        summary: { type: DataTypes.TEXT, allowNull: true },
        details: { type: DataTypes.JSONB, allowNull: true },
        userId: { type: DataTypes.INTEGER, allowNull: true },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
      await queryInterface.addIndex("AiFollowUpRuns", ["companyId", "kind", "startedAt"]);
    }

    if (!tables.includes("AiFollowUpTasks")) {
      await queryInterface.createTable("AiFollowUpTasks", {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        companyId: {
          type: DataTypes.INTEGER,
          references: { model: "Companies", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
          allowNull: false
        },
        ticketId: {
          type: DataTypes.INTEGER,
          references: { model: "Tickets", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
          allowNull: false
        },
        contactId: {
          type: DataTypes.INTEGER,
          references: { model: "Contacts", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
          allowNull: false
        },
        opportunityId: { type: DataTypes.INTEGER, allowNull: true },
        analysisRunId: { type: DataTypes.INTEGER, allowNull: true },
        dispatchRunId: { type: DataTypes.INTEGER, allowNull: true },
        anchorMessageId: { type: DataTypes.STRING(255), allowNull: true },
        attempt: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
        decision: { type: DataTypes.STRING(20), allowNull: false }, // follow_up | wait | skip | handoff
        priority: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "media" }, // alta | media | baixa
        reason: { type: DataTypes.TEXT, allowNull: true },
        stageName: { type: DataTypes.STRING(120), allowNull: true },
        pipelineName: { type: DataTypes.STRING(120), allowNull: true },
        opportunityValue: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
        minutesSilent: { type: DataTypes.INTEGER, allowNull: true },
        message: { type: DataTypes.TEXT, allowNull: true },
        // scheduled | awaiting_approval | approved | sent | responded | won |
        // skipped | cancelled | failed | dismissed
        status: { type: DataTypes.STRING(24), allowNull: false, defaultValue: "scheduled" },
        scheduledFor: { type: DataTypes.DATE, allowNull: true },
        sentAt: { type: DataTypes.DATE, allowNull: true },
        respondedAt: { type: DataTypes.DATE, allowNull: true },
        wonAt: { type: DataTypes.DATE, allowNull: true },
        error: { type: DataTypes.TEXT, allowNull: true },
        provider: { type: DataTypes.STRING(40), allowNull: true },
        model: { type: DataTypes.STRING(120), allowNull: true },
        approvedByUserId: { type: DataTypes.INTEGER, allowNull: true },
        metadata: { type: DataTypes.JSONB, allowNull: true },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      });
      await queryInterface.addIndex("AiFollowUpTasks", ["companyId", "status", "scheduledFor"]);
      await queryInterface.addIndex("AiFollowUpTasks", ["companyId", "ticketId", "createdAt"]);
    }
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("AiFollowUpTasks");
    await queryInterface.dropTable("AiFollowUpRuns");
    await queryInterface.dropTable("AiFollowUpPolicies");
  }
};
