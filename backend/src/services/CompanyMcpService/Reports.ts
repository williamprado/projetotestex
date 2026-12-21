import Ticket from "../../models/Ticket";
import Message from "../../models/Message";
import AppError from "../../errors/AppError";
import { rows, checkGlobalGrant } from "./Store";
import type { Tool } from "./Tools";

const id = { type: "integer", minimum: 1, maximum: 2147483647 };
const paging = {
  limit: { type: "integer", minimum: 1, maximum: 50 },
  offset: { type: "integer", minimum: 0, maximum: 10000 }
};
const period = {
  days: { type: "integer", minimum: 1, maximum: 366 },
  from: { type: "string", maxLength: 40 },
  to: { type: "string", maxLength: 40 }
};
function window(a: any): { from: string; to: string } {
  const from = a.from
      ? Date.parse(a.from)
      : Date.now() - (a.days || 30) * 86400000,
    to = a.to ? Date.parse(a.to) : Date.now();
  if (
    Boolean(a.from) !== Boolean(a.to) ||
    !Number.isFinite(from) ||
    !Number.isFinite(to) ||
    from >= to ||
    to - from > 366 * 86400000 + 1000
  )
    throw new AppError(
      "Informe um período válido de até 366 dias, com from e to juntos."
    );
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString() };
}
export const reportTools: Tool[] = [
  {
    name: "tickets_list",
    scope: "service.read",
    description:
      "Consultar atendimentos por status, contato e responsável, com paginação. Não envia mensagens.",
    properties: {
      ...paging,
      status: { type: "string", enum: ["open", "pending", "closed"] },
      contact_id: id,
      user_id: id
    },
    execute: async (c, a) =>
      Ticket.findAll({
        where: {
          companyId: c.company_id,
          ...(a.status ? { status: a.status } : {}),
          ...(a.contact_id ? { contactId: a.contact_id } : {}),
          ...(a.user_id ? { userId: a.user_id } : {})
        },
        attributes: [
          "id",
          "status",
          "contactId",
          "userId",
          "queueId",
          "whatsappId",
          "lastMessage",
          "createdAt",
          "updatedAt"
        ],
        order: [["updatedAt", "DESC"]],
        limit: a.limit || 20,
        offset: a.offset || 0
      })
  },
  {
    name: "ticket_messages",
    scope: "service.read",
    description:
      "Histórico de mensagens de um atendimento da empresa. Inclui texto e tipo de mídia; não expõe tokens, JSON do provider nem URLs privadas.",
    properties: { ...paging, ticket_id: id },
    required: ["ticket_id"],
    execute: async (c, a) => {
      const ticket = await Ticket.findOne({
        where: { id: a.ticket_id, companyId: c.company_id },
        attributes: ["id"]
      });
      if (!ticket)
        throw new AppError("Atendimento não encontrado nesta empresa.", 404);
      return Message.findAll({
        where: { ticketId: a.ticket_id, companyId: c.company_id },
        attributes: ["id", "body", "fromMe", "mediaType", "createdAt"],
        order: [
          ["createdAt", "DESC"],
          ["id", "DESC"]
        ],
        limit: a.limit || 20,
        offset: a.offset || 0
      });
    }
  },
  {
    name: "crm_conversion_report",
    scope: "reports.read",
    description:
      "Conversão por funil, etapa e responsável no período. Coorte de oportunidades criadas no intervalo, agrupadas pelo estágio e status atuais; não é histórico de passagem entre etapas. Retorna base, ganhas, perdidas, abertas e valor ganho. Inclui o período e paginação dos grupos.",
    properties: {
      ...period,
      ...paging,
      pipeline_id: id,
      stage_id: id,
      user_id: id
    },
    execute: async (c, a) => {
      const dates = window(a);
      const groups = await rows(
        `SELECT o."pipelineId",p.name AS pipeline,o."stageId",s.name AS stage,o."assignedUserId",u.name AS responsible,
      count(*)::int AS total,count(*) FILTER(WHERE o.status='WON')::int AS won,count(*) FILTER(WHERE o.status='LOST')::int AS lost,
      count(*) FILTER(WHERE o.status='OPEN')::int AS open,COALESCE(sum(o.value) FILTER(WHERE o.status='WON'),0) AS won_value,
      round(100.0*count(*) FILTER(WHERE o.status='WON')/NULLIF(count(*),0),2) AS conversion_percent
      FROM "Opportunities" o LEFT JOIN "Pipelines" p ON p.id=o."pipelineId" AND p."companyId"=o."companyId"
      LEFT JOIN "PipelineStages" s ON s.id=o."stageId" AND s."companyId"=o."companyId"
      LEFT JOIN "Users" u ON u.id=o."assignedUserId" AND u."companyId"=o."companyId"
      WHERE o."companyId"=:companyId AND o."createdAt">=CAST(:from AS timestamptz) AND o."createdAt"<CAST(:to AS timestamptz)
      AND (:pipelineId=0 OR o."pipelineId"=:pipelineId) AND (:stageId=0 OR o."stageId"=:stageId) AND (:userId=0 OR o."assignedUserId"=:userId)
      GROUP BY o."pipelineId",p.name,o."stageId",s.name,o."assignedUserId",u.name ORDER BY total DESC,o."pipelineId",o."stageId",o."assignedUserId" LIMIT :limit OFFSET :offset`,
        {
          companyId: c.company_id,
          ...dates,
          pipelineId: a.pipeline_id || 0,
          stageId: a.stage_id || 0,
          userId: a.user_id || 0,
          limit: a.limit || 20,
          offset: a.offset || 0
        }
      );
      return {
        period: dates,
        basis: "created_at_cohort_current_status",
        groups
      };
    }
  },
  {
    name: "tasks_overdue",
    scope: "tasks.read",
    description:
      "Tarefas ativas atrasadas da empresa, com prazo e responsável.",
    properties: paging,
    execute: async (c, a) =>
      rows(
        `SELECT t.id,t.title,t."dueDate",t."responsibleId",u.name AS responsible,l.name AS list,b.name AS board
      FROM "Tasks" t JOIN "TaskLists" l ON l.id=t."listId" JOIN "TaskBoards" b ON b.id=l."boardId"
      LEFT JOIN "Users" u ON u.id=t."responsibleId" AND u."companyId"=b."companyId"
      WHERE b."companyId"=:companyId AND t.status='active' AND t."dueDate"<now() ORDER BY t."dueDate",t.id LIMIT :limit OFFSET :offset`,
        { companyId: c.company_id, limit: a.limit || 20, offset: a.offset || 0 }
      )
  },
  {
    name: "team_productivity",
    scope: "reports.read",
    description:
      "Tarefas concluídas no período por executor, com paginação. Mede conclusão de tarefas, sem inferir produtividade de atividades não registradas.",
    properties: { ...period, ...paging },
    execute: async (c, a) =>
      rows(
        `SELECT t."completedBy",u.name,count(*)::int AS completed FROM "Tasks" t JOIN "TaskLists" l ON l.id=t."listId"
      JOIN "TaskBoards" b ON b.id=l."boardId" LEFT JOIN "Users" u ON u.id=t."completedBy" AND u."companyId"=b."companyId"
      WHERE b."companyId"=:companyId AND t.status='completed' AND t."completedAt">=CAST(:from AS timestamptz) AND t."completedAt"<CAST(:to AS timestamptz)
      GROUP BY t."completedBy",u.name ORDER BY completed DESC,t."completedBy" LIMIT :limit OFFSET :offset`,
        {
          companyId: c.company_id,
          ...window(a),
          limit: a.limit || 20,
          offset: a.offset || 0
        }
      )
  },
  {
    name: "ai_performance",
    scope: "ai.read",
    description:
      "Uso de IA registrado no período por agente, provider, modelo e status. Informa chamadas e créditos; não representa qualidade subjetiva nem conversões sem vínculo registrado.",
    properties: { ...period, ...paging, prompt_id: id },
    execute: async (c, a) =>
      rows(
        `SELECT l."promptId",p.name AS agent,l.provider,l.model,l.status,count(*)::int AS requests,COALESCE(sum(l."creditsConsumed"),0) AS credits
      FROM "AIUsageLogs" l LEFT JOIN "Prompts" p ON p.id=l."promptId" AND p."companyId"=l."companyId"
      WHERE l."companyId"=:companyId AND l."createdAt">=CAST(:from AS timestamptz) AND l."createdAt"<CAST(:to AS timestamptz)
      AND (:promptId=0 OR l."promptId"=:promptId) GROUP BY l."promptId",p.name,l.provider,l.model,l.status ORDER BY requests DESC,l."promptId",l.provider,l.model,l.status LIMIT :limit OFFSET :offset`,
        {
          companyId: c.company_id,
          ...window(a),
          promptId: a.prompt_id || 0,
          limit: a.limit || 20,
          offset: a.offset || 0
        }
      )
  },
  {
    name: "company_operational_health",
    scope: "reports.read",
    description:
      "Saúde da própria empresa conforme métricas HTTP e consumo registrados. Não expõe infraestrutura, segredos ou dados de outras empresas.",
    properties: period,
    execute: async (c, a) =>
      rows(
        `SELECT count(*)::int AS requests,count(*) FILTER(WHERE "statusCode">=500)::int AS server_errors,
      round(COALESCE(avg("durationMs"),0)::numeric,2) AS average_ms FROM "BackendMetrics"
      WHERE "companyId"=:companyId AND "createdAt">=CAST(:from AS timestamptz) AND "createdAt"<CAST(:to AS timestamptz)`,
        { companyId: c.company_id, ...window(a) }
      )
  },
  {
    name: "company_subscription",
    scope: "reports.read",
    description:
      "Plano, situação e consumo da própria empresa, sem dados de cobrança secretos.",
    properties: {},
    execute: async c =>
      rows(
        `SELECT c.id,c.name,c.status,c."planId",c."dueDate",c."aiCreditsUsed",c."aiCreditsPurchased"
      FROM "Companies" c WHERE c.id=:companyId`,
        { companyId: c.company_id }
      )
  },
  {
    name: "superadmin_companies",
    scope: "superadmin.read",
    description:
      "GLOBAL, somente Superadmin: consultar empresas, plano, situação e consumo. Não retorna credenciais ou usuários.",
    properties: paging,
    execute: async (c, a) => {
      await checkGlobalGrant(c.company_id, c.actor_id, c.scopes);
      return rows(
        `SELECT id,name,status,"planId","dueDate","aiCreditsUsed","aiCreditsPurchased" FROM "Companies" ORDER BY id LIMIT :limit OFFSET :offset`,
        { limit: a.limit || 20, offset: a.offset || 0 }
      );
    }
  },
  {
    name: "superadmin_subscriptions",
    scope: "superadmin.read",
    description:
      "GLOBAL, somente Superadmin: plano, recorrência, situação e vencimento conforme cadastro atual do SaaS (Companies/Plans). Não consulta o gateway nem expõe identificadores privados.",
    properties: paging,
    execute: async (c, a) => {
      await checkGlobalGrant(c.company_id, c.actor_id, c.scopes);
      return rows(
        `SELECT c.id AS company_id,c.name,c.status,c."planId",p.name AS plan,c."dueDate",c.recurrence
      FROM "Companies" c LEFT JOIN "Plans" p ON p.id=c."planId" ORDER BY c.id LIMIT :limit OFFSET :offset`,
        { limit: a.limit || 20, offset: a.offset || 0 }
      );
    }
  },
  {
    name: "superadmin_health",
    scope: "superadmin.read",
    description:
      "GLOBAL, somente Superadmin: volume HTTP, erros e latência registrados por empresa no período; não representa métricas de CPU, RAM ou disponibilidade externa.",
    properties: { ...period, ...paging },
    execute: async (c, a) => {
      await checkGlobalGrant(c.company_id, c.actor_id, c.scopes);
      return rows(
        `SELECT "companyId",count(*)::int AS requests,count(*) FILTER(WHERE "statusCode">=500)::int AS server_errors,
      round(COALESCE(avg("durationMs"),0)::numeric,2) AS average_ms FROM "BackendMetrics"
      WHERE "createdAt">=CAST(:from AS timestamptz) AND "createdAt"<CAST(:to AS timestamptz) GROUP BY "companyId"
      ORDER BY server_errors DESC,"companyId" LIMIT :limit OFFSET :offset`,
        { ...window(a), limit: a.limit || 20, offset: a.offset || 0 }
      );
    }
  }
];
