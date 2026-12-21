import { Request, Response } from "express";
import { Op } from "sequelize";
import Contact from "../../models/Contact";
import CrmLead from "../../models/CrmLead";
import Pipeline from "../../models/Pipeline";
import PipelineStage from "../../models/PipelineStage";
import Opportunity from "../../models/Opportunity";
import CreateCrmLeadService from "../CrmLeadService/CreateCrmLeadService";
import UpdateCrmLeadService from "../CrmLeadService/UpdateCrmLeadService";
import MoveOpportunityService from "../OpportunityServices/MoveOpportunityService";
import { storeTask, completeTask } from "../../controllers/TaskController";
import AppError from "../../errors/AppError";
import { Connection, rows, hash, uuid } from "./Store";
import { Schema, check } from "./Schema";
import { copilotTools } from "./CopilotBridge";
import { reportTools } from "./Reports";

type Args = Record<string, any>;
export type Tool = {
  name: string;
  description: string;
  scope: string;
  properties: Record<string, Schema>;
  required?: string[];
  execute: (c: Connection, a: Args) => Promise<any>;
};
const integer = (max = 2147483647): Schema => ({
  type: "integer",
  minimum: 1,
  maximum: max
});
const text = (maxLength: number): Schema => ({
  type: "string",
  minLength: 1,
  maxLength
});
const page = {
  limit: integer(50),
  offset: { type: "integer", minimum: 0, maximum: 10000 }
};
const paging = (a: Args) => ({ limit: a.limit || 20, offset: a.offset || 0 });
const leadFields = [
  "id",
  "name",
  "phone",
  "email",
  "status",
  "companyName",
  "ownerUserId",
  "pipelineId",
  "stageId"
];
async function taskController(
  handler: typeof storeTask,
  c: Connection,
  body: Args,
  params: Args = {}
): Promise<any> {
  let result: any,
    status = 200;
  const response = {
    status(code: number) {
      status = code;
      return this;
    },
    json(data: any) {
      result = data;
      return this;
    }
  };
  await handler(
    {
      user: {
        id: String(c.actor_id),
        companyId: c.company_id,
        profile: "admin",
        super: false
      },
      body,
      params
    } as unknown as Request,
    response as unknown as Response
  );
  if (status >= 400)
    throw new AppError("Tarefa ou lista não encontrada nesta empresa.", status);
  return { id: result.id, status: result.status };
}
export const tools: Tool[] = [
  {
    name: "contacts_list",
    description:
      "Consultar contatos desta empresa. Paginação: limit até 50 e offset. Não envia mensagens.",
    scope: "crm.read",
    properties: { ...page, search: text(100) },
    execute: async (c, a) =>
      Contact.findAll({
        where: {
          companyId: c.company_id,
          ...(a.search ? { name: { [Op.iLike]: `%${a.search}%` } } : {})
        },
        attributes: ["id", "name", "number", "email"],
        order: [["id", "ASC"]],
        ...paging(a)
      })
  },
  {
    name: "leads_list",
    description: "Consultar leads da empresa, sem alterar o CRM.",
    scope: "crm.read",
    properties: { ...page, search: text(100) },
    execute: async (c, a) =>
      CrmLead.findAll({
        where: {
          companyId: c.company_id,
          ...(a.search ? { name: { [Op.iLike]: `%${a.search}%` } } : {})
        },
        attributes: leadFields,
        order: [["id", "ASC"]],
        ...paging(a)
      })
  },
  {
    name: "lead_get",
    description: "Obter um lead desta empresa pelo ID.",
    scope: "crm.read",
    properties: { id: integer() },
    required: ["id"],
    execute: async (c, a) => {
      const found = await CrmLead.findOne({
        where: { companyId: c.company_id, id: a.id },
        attributes: [...leadFields, "notes"]
      });
      if (!found) throw new AppError("Lead não encontrado.", 404);
      return found;
    }
  },
  {
    name: "pipelines_list",
    description:
      "Listar funis desta empresa com suas etapas. Use paginação para obter todos.",
    scope: "crm.read",
    properties: page,
    execute: async (c, a) => {
      const pipelines = await Pipeline.findAll({
        where: { companyId: c.company_id },
        attributes: ["id", "name"],
        order: [["id", "ASC"]],
        ...paging(a)
      });
      const stages = pipelines.length
        ? await PipelineStage.findAll({
            where: {
              companyId: c.company_id,
              pipelineId: { [Op.in]: pipelines.map(p => p.id) }
            },
            attributes: ["id", "pipelineId", "name", "order", "linkedStatus"],
            order: [["order", "ASC"]],
            limit: 500
          })
        : [];
      return { pipelines, stages };
    }
  },
  {
    name: "opportunities_list",
    description: "Consultar oportunidades desta empresa por funil e etapa.",
    scope: "crm.read",
    properties: { ...page, pipeline_id: integer(), stage_id: integer() },
    execute: async (c, a) =>
      Opportunity.findAll({
        where: {
          companyId: c.company_id,
          ...(a.pipeline_id ? { pipelineId: a.pipeline_id } : {}),
          ...(a.stage_id ? { stageId: a.stage_id } : {})
        },
        attributes: [
          "id",
          "title",
          "value",
          "status",
          "pipelineId",
          "stageId",
          "leadId"
        ],
        order: [["id", "ASC"]],
        ...paging(a)
      })
  },
  {
    name: "lead_create",
    description:
      "Criar lead nesta empresa. Pode acionar automações existentes. Solicite confirmação humana antes de executar. Reutilize request_key em tentativas da mesma operação.",
    scope: "crm.write",
    properties: {
      name: text(120),
      phone: text(30),
      email: text(254),
      notes: text(2000)
    },
    required: ["name"],
    execute: async (c, a) => {
      if (!a.phone && !a.email)
        throw new AppError("Informe telefone ou e-mail.");
      const lead = await CreateCrmLeadService({
        companyId: c.company_id,
        name: a.name,
        phone: a.phone,
        email: a.email,
        notes: a.notes,
        ownerUserId: c.actor_id
      });
      return { id: lead.id };
    }
  },
  {
    name: "lead_update",
    description:
      "Atualizar nome, e-mail, telefone ou notas de um lead. Solicite confirmação humana; pode acionar automações existentes.",
    scope: "crm.write",
    properties: {
      id: integer(),
      name: text(120),
      phone: text(30),
      email: text(254),
      notes: text(2000)
    },
    required: ["id"],
    execute: async (c, a) => {
      if (!["name", "phone", "email", "notes"].some(k => a[k] !== undefined))
        throw new AppError("Informe ao menos um campo.");
      const lead = await UpdateCrmLeadService({
        id: a.id,
        companyId: c.company_id,
        ...Object.fromEntries(
          ["name", "phone", "email", "notes"]
            .filter(k => a[k] !== undefined)
            .map(k => [k, a[k]])
        )
      });
      return { id: lead.id };
    }
  },
  {
    name: "opportunity_move",
    description:
      "Mover oportunidade aberta para outra etapa do mesmo funil. Pode alterar status do lead e acionar automações. Confirme com a pessoa e informe a etapa atual esperada.",
    scope: "crm.write",
    properties: {
      id: integer(),
      stage_id: integer(),
      expected_stage_id: integer(),
      reason: text(300)
    },
    required: ["id", "stage_id", "expected_stage_id"],
    execute: async (c, a) => {
      const card = await MoveOpportunityService({
        companyId: c.company_id,
        opportunityId: a.id,
        toStageId: a.stage_id,
        expectedFromStageId: a.expected_stage_id,
        movedBy: "AI",
        reason: a.reason
      });
      return { id: card.id, stageId: card.stageId };
    }
  },
  {
    name: "task_lists",
    description: "Consultar listas e quadros de tarefas desta empresa.",
    scope: "tasks.read",
    properties: page,
    execute: async (c, a) =>
      rows(
        `SELECT l.id,l.name,l."boardId",b.name AS "boardName" FROM "TaskLists" l
      JOIN "TaskBoards" b ON b.id=l."boardId" WHERE b."companyId"=:companyId ORDER BY l.id LIMIT :limit OFFSET :offset`,
        { companyId: c.company_id, ...paging(a) }
      )
  },
  {
    name: "tasks_list",
    description:
      "Consultar tarefas desta empresa; o filtro de lista é opcional.",
    scope: "tasks.read",
    properties: { ...page, list_id: integer() },
    execute: async (c, a) =>
      rows(
        `SELECT t.id,t.title,t.description,t.status,t."listId",t."dueDate",t.priority FROM "Tasks" t
      JOIN "TaskLists" l ON l.id=t."listId" JOIN "TaskBoards" b ON b.id=l."boardId"
      WHERE b."companyId"=:companyId AND (:listId=0 OR l.id=:listId) ORDER BY t.id LIMIT :limit OFFSET :offset`,
        { companyId: c.company_id, listId: a.list_id || 0, ...paging(a) }
      )
  },
  {
    name: "task_create",
    description:
      "Criar tarefa em uma lista desta empresa, atribuída ao administrador da integração. Confirme antes de executar.",
    scope: "tasks.write",
    properties: {
      list_id: integer(),
      title: text(150),
      description: text(2000),
      priority: { type: "string", enum: ["low", "medium", "high"] }
    },
    required: ["list_id", "title"],
    execute: async (c, a) =>
      taskController(storeTask, c, {
        listId: a.list_id,
        title: a.title,
        description: a.description,
        priority: a.priority || "medium",
        responsibleId: c.actor_id,
        order: 0
      })
  },
  {
    name: "task_complete",
    description:
      "Concluir uma tarefa desta empresa. Solicite confirmação humana antes de executar.",
    scope: "tasks.write",
    properties: { id: integer() },
    required: ["id"],
    execute: async (c, a) =>
      taskController(completeTask, c, {}, { id: String(a.id) })
  }
];
tools.push(...copilotTools, ...reportTools);
export const isWrite = (tool: Tool): boolean => tool.scope.endsWith(".write");
export function schema(tool: Tool): any {
  return {
    type: "object",
    properties: {
      ...tool.properties,
      ...(isWrite(tool)
        ? {
            request_key: {
              ...text(80),
              description:
                "Identificador único da operação, preservado em retries (8 a 80 caracteres)."
            }
          }
        : {})
    },
    required: [
      ...(tool.required || []),
      ...(isWrite(tool) ? ["request_key"] : [])
    ],
    additionalProperties: false
  };
}
export function validate(tool: Tool, a: Args): void {
  check(schema(tool), a);
  const s = schema(tool);
  if (
    !a ||
    typeof a !== "object" ||
    Array.isArray(a) ||
    Object.keys(a).some(
      k => !Object.prototype.hasOwnProperty.call(s.properties, k)
    ) ||
    s.required.some((k: string) => a[k] === undefined)
  )
    throw new AppError(
      "Argumentos inválidos. Tenant e permissões são definidos pelo servidor."
    );
  if (isWrite(tool) && !/^[A-Za-z0-9_-]{8,80}$/.test(a.request_key))
    throw new AppError(
      "request_key deve conter 8 a 80 letras, números, hífen ou sublinhado."
    );
  if (a.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email))
    throw new AppError("E-mail inválido.");
  if (
    a.phone !== undefined &&
    (!/^[+\d\s().-]+$/.test(a.phone) ||
      !/^\d{7,15}$/.test(a.phone.replace(/\D/g, "")))
  )
    throw new AppError("Telefone inválido. Informe o país e o DDD.");
  if (["name", "title"].some(k => a[k] !== undefined && !a[k].trim()))
    throw new AppError("Nome ou título não pode ser vazio.");
}
function digest(a: Args): string {
  return hash(
    JSON.stringify(
      Object.keys(a)
        .sort()
        .map(k => [k, a[k]])
    )
  );
}
export async function call(
  c: Connection,
  name: string,
  args: Args
): Promise<any> {
  const tool = tools.find(t => t.name === name);
  if (!tool || !c.scopes.includes(tool.scope)) {
    await rows(
      `INSERT INTO company_mcp_calls(id,connection_id,company_id,actor_id,tool,arguments_hash,status,completed_at)
      VALUES(:id,:connectionId,:companyId,:actorId,:tool,:digest,'denied',now()) RETURNING id`,
      {
        id: uuid(),
        connectionId: c.id,
        companyId: c.company_id,
        actorId: c.actor_id,
        tool: tools.some(t => t.name === name) ? name : "unknown",
        digest: hash("")
      }
    );
    throw new AppError("Ferramenta indisponível ou sem permissão.", 403);
  }
  validate(tool, args);
  const id = uuid(),
    argumentsHash = digest(args),
    requestKey = isWrite(tool) ? args.request_key : null;
  const inserted = await rows(
    `INSERT INTO company_mcp_calls(id,connection_id,company_id,actor_id,tool,request_key,arguments_hash,status)
    VALUES(:id,:connectionId,:companyId,:actorId,:tool,:requestKey,:argumentsHash,'pending') ON CONFLICT(connection_id,request_key) DO NOTHING RETURNING id`,
    {
      id,
      connectionId: c.id,
      companyId: c.company_id,
      actorId: c.actor_id,
      tool: name,
      requestKey,
      argumentsHash
    }
  );
  if (!inserted.length) {
    const [previous] = await rows(
      `SELECT tool,arguments_hash,status,result FROM company_mcp_calls WHERE connection_id=:connectionId AND company_id=:companyId AND request_key=:requestKey`,
      { connectionId: c.id, companyId: c.company_id, requestKey }
    );
    if (previous.tool !== name || previous.arguments_hash !== argumentsHash)
      throw new AppError("request_key já usada para outra operação.", 409);
    if (previous.status === "success") return previous.result;
    throw new AppError(
      "Operação em andamento ou com resultado incerto. Consulte o histórico e o registro antes de iniciar outra operação.",
      409
    );
  }
  try {
    const result = await tool.execute(c, args);
    await rows(
      `UPDATE company_mcp_calls SET status='success',completed_at=now(),result=CAST(:result AS jsonb) WHERE id=:id AND company_id=:companyId RETURNING id`,
      {
        id,
        companyId: c.company_id,
        result: isWrite(tool) ? JSON.stringify(result) : "null"
      }
    );
    return result;
  } catch (err) {
    await rows(
      `UPDATE company_mcp_calls SET status='failed',completed_at=now() WHERE id=:id AND company_id=:companyId RETURNING id`,
      { id, companyId: c.company_id }
    );
    throw err;
  }
}
