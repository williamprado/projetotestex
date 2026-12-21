import {
  COPILOT_TOOLS,
  executeCopilotTool
} from "../AiCopilotService/AiCopilotTools";
import {
  executeAuthorizedCompanyAction,
  CopilotActionType
} from "../AiCopilotService/AiCopilotActionService";
import CrmLead from "../../models/CrmLead";
import CrmClient from "../../models/CrmClient";
import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import Pipeline from "../../models/Pipeline";
import PipelineStage from "../../models/PipelineStage";
import Queue from "../../models/Queue";
import Tag from "../../models/Tag";
import Prompt from "../../models/Prompt";
import ContactList from "../../models/ContactList";
import UserSchedule from "../../models/UserSchedule";
import FinanceiroFatura from "../../models/FinanceiroFatura";
import CreateSchedule from "../ScheduleServices/CreateService";
import { isSafeWebhookUrl } from "../../helpers/isSafeWebhookUrl";
import AppError from "../../errors/AppError";
import { Connection } from "./Store";
import { bounded } from "./Schema";
import type { Tool } from "./Tools";

const references: Record<string, any> = {
  leadid: CrmLead,
  clientid: CrmClient,
  contactid: Contact,
  ticketid: Ticket,
  userid: User,
  responsibleid: User,
  assignuserid: User,
  whatsappid: Whatsapp,
  pipelineid: Pipeline,
  stageid: PipelineStage,
  pipelinestageid: PipelineStage,
  queueid: Queue,
  tagid: Tag,
  promptid: Prompt,
  contactlistid: ContactList,
  scheduleid: UserSchedule
};
const forbidden = new Set([
  "companyid",
  "tenantid",
  "organizationid",
  "super",
  "profile",
  "owneruserid"
]);
export async function validateReferences(
  companyId: number,
  value: any,
  key = "",
  depth = 0
): Promise<void> {
  if (depth > 8) throw new AppError("Configuração muito profunda.");
  const normalized = key.replace(/_/g, "").toLowerCase();
  if (forbidden.has(normalized))
    throw new AppError(
      "Empresa e identidade são definidas pelo servidor.",
      403
    );
  const model =
    normalized === "invoiceid" ? FinanceiroFatura : references[normalized];
  if (model && value !== undefined && value !== null && value !== "") {
    if (
      !/^\d+$/.test(String(value)) ||
      !Number.isSafeInteger(Number(value)) ||
      Number(value) < 1
    )
      throw new AppError(`ID inválido: ${key}.`);
    const record = await model.findOne({
      where: { id: Number(value), companyId },
      attributes: ["id"]
    });
    if (!record)
      throw new AppError(
        `Referência não encontrada nesta empresa: ${key}.`,
        404
      );
  }
  if (Array.isArray(value)) {
    for (const item of value)
      await validateReferences(
        companyId,
        item,
        normalized === "tagids" ? "tagId" : "",
        depth + 1
      );
  } else if (value && typeof value === "object") {
    for (const [child, item] of Object.entries(value))
      await validateReferences(companyId, item, child, depth + 1);
  }
}
export function sanitize(value: any, depth = 0): any {
  if (depth > 10) return "[truncado]";
  if (value && typeof value.toJSON === "function") {
    const plain = value.toJSON();
    if (plain !== value) return sanitize(plain, depth + 1);
  }
  if (Array.isArray(value))
    return value.slice(0, 100).map(v => sanitize(v, depth + 1));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([key]) =>
            !/secret|password|api.?key|auth.?token|access.?token|refresh.?token|authorization|cookie/i.test(
              key
            )
        )
        .map(([k, v]) => [k, sanitize(v, depth + 1)])
    );
  return typeof value === "string" ? value.slice(0, 12000) : value;
}
// Explicit policy: future Copilot tools are not silently assigned a permissive scope.
const groups: Record<string, string[]> = {
  "crm.read": [
    "get_crm_overview",
    "get_stale_leads",
    "search_leads",
    "get_pipeline_stages",
    "get_kanban_opportunities",
    "get_tags"
  ],
  "crm.write": [
    "propose_move_lead",
    "propose_add_lead_note",
    "propose_mark_lead_won",
    "propose_mark_lead_lost",
    "propose_create_lead",
    "propose_update_lead",
    "propose_create_tag",
    "propose_create_pipeline"
  ],
  "tasks.write": ["propose_create_task"],
  "service.read": [
    "get_ticket_stats",
    "get_attendant_performance",
    "get_users",
    "get_open_tickets",
    "get_whatsapps",
    "get_queues"
  ],
  "service.write": ["propose_assign_ticket"],
  "campaigns.read": [
    "get_campaign_stats",
    "get_contact_lists",
    "get_recovery_campaigns"
  ],
  "campaigns.write": [
    "propose_create_campaign_draft",
    "propose_create_campaign_from_stage",
    "propose_create_recovery_campaign"
  ],
  "messages.write": [
    "propose_send_whatsapp_message",
    "propose_send_email",
    "propose_send_internal_chat_message"
  ],
  "social.read": ["get_social_accounts"],
  "social.write": ["propose_create_social_post"],
  "agenda.read": ["get_schedules", "get_appointments"],
  "agenda.write": ["propose_create_appointment"],
  "ai.read": ["get_ai_agents", "get_ai_followup_overview", "search_memory"],
  "ai.write": [
    "propose_create_ai_agent",
    "propose_update_ai_agent",
    "save_memory"
  ],
  "automation.write": ["propose_create_automation", "propose_create_routine"],
  "integrations.write": ["propose_add_mcp_server"],
  "finance.read": ["get_finance_overview", "get_invoices", "search_clients"],
  "finance.write": [
    "propose_create_invoice",
    "propose_update_invoice_status",
    "propose_send_invoice_charge",
    "propose_create_finance_transaction",
    "propose_create_finance_category",
    "propose_create_finance_goal",
    "propose_create_finance_debt"
  ]
};
const scopes = new Map<string, string>();
for (const [scope, names] of Object.entries(groups))
  for (const name of names) scopes.set(name, scope);
const toolNames = new Map<string, string>(
  COPILOT_TOOLS.map(t => [t.name, `copilot_${t.name.replace(/^propose_/, "")}`])
);
function describe(text: string): string {
  return text
    .replace(/\b[a-z][a-z0-9_]*\b/g, name => toolNames.get(name) || name)
    .replace(/PROPÕE/gi, "Executa")
    .replace(/o usuário escolhe no card/gi, "informe na solicitação");
}
function descriptions(value: any): any {
  if (Array.isArray(value)) return value.map(descriptions);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        k === "description" && typeof v === "string"
          ? describe(v)
          : descriptions(v)
      ])
    );
  return value;
}
export const copilotTools: Tool[] = COPILOT_TOOLS.filter(d =>
  scopes.has(d.name)
).map(definition => {
  const action = definition.name.startsWith("propose_");
  return {
    name: `copilot_${definition.name.replace(/^propose_/, "")}`,
    description: action
      ? describe(definition.description).split(/\.\s/)[0] +
        ". Execução direta com a autorização MCP concedida, sem proposta pendente. Confirme antes de executar; preserve request_key em retries." +
        (definition.name.includes("create_campaign_")
          ? " Campanhas precisam de lista, conexão e data futura para ficarem programadas."
          : "")
      : describe(definition.description),
    scope: scopes.get(definition.name)!,
    properties: descriptions(bounded(definition.parameters)).properties || {},
    required: definition.parameters.required,
    execute: async (c, a) => {
      const payload = { ...a };
      delete payload.request_key;
      await validateReferences(c.company_id, payload);
      if (payload.limit !== undefined)
        payload.limit = Math.min(50, Math.max(1, Number(payload.limit) || 20));
      if (payload.days !== undefined) {
        const days = Number(payload.days);
        if (!Number.isFinite(days) || days < 1 || days > 366)
          throw new AppError("Período deve ter entre 1 e 366 dias.");
        payload.days = days;
      }
      if (action) {
        const type = definition.name.slice(8) as CopilotActionType;
        if (type === "add_mcp_server" && !isSafeWebhookUrl(payload.url))
          throw new AppError("URL da integração deve ser pública.");
        if (
          Array.isArray(payload.mediaUrls) &&
          payload.mediaUrls.some((url: string) => {
            if (!isSafeWebhookUrl(url)) return true;
            const company = new URL(url).pathname.match(
              /\/public\/company(\d+)\//
            );
            return Boolean(company && Number(company[1]) !== c.company_id);
          })
        )
          throw new AppError(
            "Use mídia pública externa ou arquivos da própria empresa."
          );
        const result = await executeAuthorizedCompanyAction(
          c.company_id,
          c.actor_id,
          type,
          payload
        );
        // Keep replay records free of bodies, email addresses, credentials and prompts.
        return {
          action: type,
          status: "executed",
          ...Object.fromEntries(
            Object.entries(result).filter(
              ([k, v]) =>
                /id$|count$|created$|status$/i.test(k) &&
                (typeof v === "string" ||
                  typeof v === "number" ||
                  typeof v === "boolean")
            )
          )
        };
      }
      const result = await executeCopilotTool(
        c.company_id,
        definition.name,
        payload,
        { userId: c.actor_id }
      );
      if (result?.error)
        throw new AppError(
          "Consulta indisponível. Verifique os dados e a configuração do módulo."
        );
      return sanitize(result);
    }
  };
});
copilotTools.push({
  name: "message_schedule",
  scope: "messages.write",
  description:
    "Agendar mensagem individual no módulo de mensagens agendadas. Escolha contato e conexão da empresa. sendAt deve ser ISO com fuso e futuro. Confirme antes de executar.",
  properties: {
    contactId: { type: "integer", minimum: 1 },
    whatsappId: { type: "integer", minimum: 1 },
    body: { type: "string", minLength: 5, maxLength: 4000 },
    sendAt: { type: "string", maxLength: 50 }
  },
  required: ["contactId", "whatsappId", "body", "sendAt"],
  execute: async (c, a) => {
    await validateReferences(c.company_id, {
      contactId: a.contactId,
      whatsappId: a.whatsappId
    });
    if (
      !/(Z|[+-]\d{2}:\d{2})$/.test(a.sendAt) ||
      !Number.isFinite(Date.parse(a.sendAt)) ||
      Date.parse(a.sendAt) <= Date.now()
    )
      throw new AppError(
        "Data de envio deve ser futura e conter fuso horário."
      );
    const schedule = await CreateSchedule({
      companyId: c.company_id,
      userId: c.actor_id,
      contactId: a.contactId,
      whatsappId: a.whatsappId,
      body: a.body,
      sendAt: a.sendAt
    });
    return { id: schedule.id, status: "scheduled" };
  }
});
