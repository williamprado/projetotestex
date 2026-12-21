import { Op } from "sequelize";
import AiCopilotAction from "../../models/AiCopilotAction";
import CrmLead from "../../models/CrmLead";
import Pipeline from "../../models/Pipeline";
import PipelineStage from "../../models/PipelineStage";
import Ticket from "../../models/Ticket";
import User from "../../models/User";
import Queue from "../../models/Queue";
import Contact from "../../models/Contact";
import Campaign from "../../models/Campaign";
import Whatsapp from "../../models/Whatsapp";
import ContactList from "../../models/ContactList";
import ContactListItem from "../../models/ContactListItem";
import Task from "../../models/Task";
import TaskList from "../../models/TaskList";
import TaskBoard from "../../models/TaskBoard";
import Tag from "../../models/Tag";
import Automation from "../../models/Automation";
import AutomationAction from "../../models/AutomationAction";
import AiCopilotRoutine from "../../models/AiCopilotRoutine";
import AiCopilotMcpServer from "../../models/AiCopilotMcpServer";
import Setting from "../../models/Setting";
import AppError from "../../errors/AppError";
import { getCompanyTimezone } from "../../helpers/GetCompanyTimezone";
import {
  chargeInvoice,
  createCategoriaAction,
  createDivida,
  createInvoice,
  createMeta,
  createTransacao,
  parseDate,
  parseMoney,
  resolveInvoiceTarget,
  updateInvoiceStatus,
  FATURA_STATUS
} from "../GestorFinancasIaService/GestorFinancasActionService";
import FinanceiroFatura from "../../models/FinanceiroFatura";
import UpdateCrmLeadService from "../CrmLeadService/UpdateCrmLeadService";
import CreateCrmLeadService from "../CrmLeadService/CreateCrmLeadService";
import UpdateTicketService from "../TicketServices/UpdateTicketService";
import UserSchedule from "../../models/UserSchedule";
import Chat from "../../models/Chat";
import ChatUser from "../../models/ChatUser";
import FollowUpCampaign from "../../models/FollowUpCampaign";
import FollowUpStage from "../../models/FollowUpStage";
import FollowUpBoard from "../../models/FollowUpBoard";
import Prompt from "../../models/Prompt";
import SocialPost from "../../models/SocialPost";
import { getIO } from "../../libs/socket";
import logger from "../../utils/logger";

export const ACTION_TYPES = [
  "move_lead",
  "add_lead_note",
  "mark_lead_won",
  "mark_lead_lost",
  "create_lead",
  "create_task",
  "assign_ticket",
  "create_campaign_draft",
  "create_tag",
  "create_pipeline",
  "create_automation",
  "create_campaign_from_stage",
  "create_routine",
  "add_mcp_server",
  "send_whatsapp_message",
  "update_lead",
  // Superpoderes: o Copiloto opera os módulos da empresa (sempre com
  // aprovação no card, nunca fora do companyId da conversa).
  "create_appointment",
  "send_email",
  "send_internal_chat_message",
  "create_recovery_campaign",
  "create_ai_agent",
  "update_ai_agent",
  "create_social_post",
  // Financeiro: faturas da empresa (CRM) e Gestor Financeiro do usuário
  "create_invoice",
  "update_invoice_status",
  "send_invoice_charge",
  "create_finance_transaction",
  "create_finance_category",
  "create_finance_goal",
  "create_finance_debt"
] as const;

export type CopilotActionType = (typeof ACTION_TYPES)[number];

interface CompanyActionContext {
  companyId: number;
  userId: number;
  type: string;
  payload: Record<string, any>;
}

const LEAD_ACTION_TYPES: CopilotActionType[] = [
  "move_lead",
  "add_lead_note",
  "mark_lead_won",
  "mark_lead_lost"
];

// Ações de baixo risco: com o "modo autônomo" ligado (Setting copilotAutoApprove),
// são executadas imediatamente, sem card de aprovação. Ações estruturais
// (automação, campanha, MCP, ticket, funil) SEMPRE exigem aprovação.
const AUTO_APPROVE_TYPES: CopilotActionType[] = [
  "add_lead_note",
  "create_lead",
  "create_task",
  "create_tag",
  "create_routine",
  "update_lead",
  // Dados pessoais do Gestor Financeiro do próprio usuário: baixo risco
  "create_finance_transaction",
  "create_finance_category",
  "create_finance_goal",
  "create_finance_debt"
];

const AUTOMATION_TRIGGER_TYPES = [
  "crm_stage",
  "kanban_stage",
  "kanban_time",
  "no_response",
  "birthday"
];

const AUTOMATION_ACTION_TYPES = [
  "send_message",
  "add_tag",
  "remove_tag",
  "move_lead",
  "create_task"
];

const isAutoApproveEnabled = async (companyId: number): Promise<boolean> => {
  const setting = await Setting.findOne({
    where: { companyId, key: "copilotAutoApprove" }
  }).catch(() => null);
  return setting?.value === "enabled";
};

interface ProposeParams {
  companyId: number;
  userId: number;
  conversationId: number;
  type: CopilotActionType;
  payload: Record<string, any>;
  // Webhook/automação: tipos que executam na hora nesta conversa, sem card.
  // A lista vem da configuração do webhook e passa por AUTOMATION_SAFE_TYPES.
  autoExecuteTypes?: string[] | null;
}

// Tipos que um webhook pode executar sem aprovação. Estruturais (automação,
// campanha em massa, MCP, agente, post, funil) ficam de fora de propósito.
export const AUTOMATION_SAFE_TYPES: CopilotActionType[] = [
  "create_lead",
  "update_lead",
  "move_lead",
  "add_lead_note",
  "mark_lead_won",
  "mark_lead_lost",
  "create_task",
  "create_tag",
  "assign_ticket",
  "send_whatsapp_message",
  "create_appointment",
  "send_email",
  "send_internal_chat_message"
];

// ============================ Validação + resumo por tipo ============================

const validateLeadAction = async (
  companyId: number,
  type: CopilotActionType,
  payload: Record<string, any>
): Promise<string> => {
  const leadId = parseInt(String(payload?.leadId || ""), 10);
  if (!leadId) {
    throw new AppError("leadId obrigatório para propor a ação.", 400);
  }

  const lead = await CrmLead.findOne({
    where: { id: leadId, companyId },
    attributes: ["id", "name"]
  });
  if (!lead) {
    throw new AppError("Lead não encontrado nesta empresa.", 404);
  }

  switch (type) {
    case "move_lead": {
      const stageId = parseInt(String(payload?.stageId || ""), 10);
      if (!stageId) throw new AppError("stageId obrigatório para mover lead.", 400);
      const stage = await PipelineStage.findOne({ where: { id: stageId, companyId } });
      if (!stage) throw new AppError("Estágio não encontrado nesta empresa.", 404);
      return `Mover lead "${lead.name}" para o estágio "${stage.name}"`;
    }
    case "add_lead_note":
      if (!String(payload?.note || "").trim()) {
        throw new AppError("Nota obrigatória para add_lead_note.", 400);
      }
      return `Adicionar nota no lead "${lead.name}"`;
    case "mark_lead_won":
      return `Marcar lead "${lead.name}" como GANHO`;
    case "mark_lead_lost":
      return `Marcar lead "${lead.name}" como PERDIDO`;
    default:
      return `Ação no lead "${lead.name}"`;
  }
};

const validateCreateLead = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const name = String(payload?.name || "").trim();
  if (name.length < 2) {
    throw new AppError("Nome do lead obrigatório (mínimo 2 caracteres).", 400);
  }
  const phone = String(payload?.phone || "").replace(/\D/g, "");
  let etapa = "";
  if (payload?.stageId) {
    const stage = await PipelineStage.findOne({
      where: { id: Number(payload.stageId), companyId },
      attributes: ["id", "name"]
    });
    if (!stage) throw new AppError("Etapa do funil não encontrada nesta empresa.", 404);
    etapa = ` na etapa "${stage.name}"`;
  }
  return `Criar lead "${name}"${phone ? ` (${phone})` : ""}${etapa}`;
};

const validateCreateTask = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const title = String(payload?.title || "").trim();
  if (title.length < 2) {
    throw new AppError("Título da tarefa obrigatório.", 400);
  }

  if (payload?.listId) {
    const list = await TaskList.findOne({
      where: { id: payload.listId },
      include: [{ model: TaskBoard, as: "board", where: { companyId }, required: true }]
    });
    if (!list) throw new AppError("Lista de tarefas não encontrada nesta empresa.", 404);
  }

  return `Criar tarefa "${title}"`;
};

const validateAssignTicket = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const ticketId = parseInt(String(payload?.ticketId || ""), 10);
  if (!ticketId) throw new AppError("ticketId obrigatório.", 400);

  const ticket = await Ticket.findOne({
    where: { id: ticketId, companyId },
    include: [{ model: Contact, as: "contact", attributes: ["name"], required: false }]
  });
  if (!ticket) throw new AppError("Ticket não encontrado nesta empresa.", 404);

  const assignUserId = payload?.assignUserId
    ? parseInt(String(payload.assignUserId), 10)
    : null;
  const queueId = payload?.queueId ? parseInt(String(payload.queueId), 10) : null;

  if (!assignUserId && !queueId) {
    throw new AppError("Informe assignUserId (atendente) e/ou queueId (fila).", 400);
  }

  let target = "";
  if (assignUserId) {
    const user = await User.findOne({
      where: { id: assignUserId, companyId },
      attributes: ["id", "name"]
    });
    if (!user) throw new AppError("Atendente não encontrado nesta empresa.", 404);
    target = `para ${user.name}`;
  }
  if (queueId) {
    const queue = await Queue.findOne({
      where: { id: queueId, companyId },
      attributes: ["id", "name"]
    });
    if (!queue) throw new AppError("Fila não encontrada nesta empresa.", 404);
    target = target ? `${target} (fila ${queue.name})` : `para a fila ${queue.name}`;
  }

  const contactName = (ticket as any).contact?.name || `#${ticket.id}`;
  return `Atribuir atendimento de "${contactName}" ${target}`;
};

const validateCreateCampaignDraft = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const name = String(payload?.name || "").trim();
  if (name.length < 3) {
    throw new AppError("Nome da campanha obrigatório (mínimo 3 caracteres).", 400);
  }
  if (!String(payload?.message || "").trim()) {
    throw new AppError("Mensagem da campanha obrigatória.", 400);
  }

  if (payload?.contactListId) {
    const list = await ContactList.findOne({
      where: { id: payload.contactListId, companyId }
    });
    if (!list) {
      throw new AppError("Lista de contatos não encontrada nesta empresa.", 404);
    }
    return `Criar rascunho de campanha "${name}" (lista: ${list.name})`;
  }

  return `Criar rascunho de campanha "${name}" (sem lista — completar na tela de Campanhas)`;
};

const validateCreateTag = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const name = String(payload?.name || "").trim();
  if (name.length < 2) throw new AppError("Nome da etiqueta obrigatório.", 400);

  const existing = await Tag.findOne({ where: { companyId, name } });
  if (existing) throw new AppError(`Já existe a etiqueta "${name}".`, 400);

  return `Criar etiqueta "${name}"`;
};

const validateCreatePipeline = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const name = String(payload?.name || "").trim();
  if (name.length < 2) throw new AppError("Nome do funil obrigatório.", 400);

  const stages = Array.isArray(payload?.stages)
    ? payload.stages.map((stage: any) => String(stage).trim()).filter(Boolean)
    : [];
  if (stages.length < 2 || stages.length > 12) {
    throw new AppError("Informe entre 2 e 12 estágios para o funil.", 400);
  }

  const existing = await Pipeline.findOne({ where: { companyId, name } });
  if (existing) throw new AppError(`Já existe o funil "${name}".`, 400);

  return `Criar funil "${name}" com ${stages.length} estágios (${stages.join(" → ")})`;
};

const validateCreateAutomation = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const name = String(payload?.name || "").trim();
  if (name.length < 3) throw new AppError("Nome da automação obrigatório.", 400);

  const triggerType = String(payload?.triggerType || "").trim();
  if (!AUTOMATION_TRIGGER_TYPES.includes(triggerType)) {
    throw new AppError(
      `triggerType inválido. Use um de: ${AUTOMATION_TRIGGER_TYPES.join(", ")}.`,
      400
    );
  }

  const actions = Array.isArray(payload?.actions) ? payload.actions : [];
  if (actions.length < 1 || actions.length > 10) {
    throw new AppError("Informe de 1 a 10 ações para a automação.", 400);
  }
  for (const action of actions) {
    if (!AUTOMATION_ACTION_TYPES.includes(String(action?.actionType || ""))) {
      throw new AppError(
        `actionType inválido em uma das ações. Use: ${AUTOMATION_ACTION_TYPES.join(", ")}.`,
        400
      );
    }
  }

  // Gatilho de estágio precisa referenciar estágio real da empresa
  if (triggerType === "crm_stage" && payload?.triggerConfig?.stageId) {
    const stage = await PipelineStage.findOne({
      where: { id: payload.triggerConfig.stageId, companyId }
    });
    if (!stage) throw new AppError("Estágio do gatilho não encontrado.", 404);
  }

  return `Criar automação "${name}" (gatilho: ${triggerType}, ${actions.length} ação(ões)) — criada DESATIVADA para revisão`;
};

const validateCreateCampaignFromStage = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const name = String(payload?.name || "").trim();
  if (name.length < 3) throw new AppError("Nome da campanha obrigatório.", 400);
  if (!String(payload?.message || "").trim()) {
    throw new AppError("Mensagem da campanha obrigatória.", 400);
  }

  const stageId = parseInt(String(payload?.stageId || ""), 10);
  if (!stageId) throw new AppError("stageId obrigatório.", 400);

  const stage = await PipelineStage.findOne({ where: { id: stageId, companyId } });
  if (!stage) throw new AppError("Estágio não encontrado nesta empresa.", 404);

  const leadCount = await CrmLead.count({
    where: { companyId, stageId, phone: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: "" }] } }
  });
  if (leadCount === 0) {
    throw new AppError(
      `Nenhum lead com telefone no estágio "${stage.name}".`,
      400
    );
  }

  return `Criar campanha "${name}" para ${leadCount} lead(s) do estágio "${stage.name}" (rascunho + lista gerada)`;
};

const validateCreateRoutine = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const name = String(payload?.name || "").trim();
  if (name.length < 2) throw new AppError("Nome da rotina obrigatório.", 400);

  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(payload?.time || ""))) {
    throw new AppError("Horário inválido (use HH:MM).", 400);
  }
  if (!["daily", "weekdays", "weekly"].includes(String(payload?.frequency || ""))) {
    throw new AppError("Frequência inválida (daily, weekdays ou weekly).", 400);
  }
  if (
    payload.frequency === "weekly" &&
    (payload.weekday === null || payload.weekday === undefined)
  ) {
    throw new AppError("Rotina semanal exige weekday (0-6).", 400);
  }
  if (payload?.deliveryChannel === "whatsapp") {
    const digits = String(payload?.whatsappNumber || "").replace(/\D/g, "");
    if (digits.length < 10) {
      throw new AppError("Número de WhatsApp inválido para entrega.", 400);
    }
  }

  const count = await AiCopilotRoutine.count({ where: { companyId } });
  if (count >= 10) throw new AppError("Limite de 10 rotinas por empresa.", 400);

  return `Criar rotina agendada "${name}" (${payload.time}, ${payload.frequency}${
    payload.deliveryChannel === "whatsapp" ? ", entrega no WhatsApp" : ""
  })`;
};

const validateAddMcpServer = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const name = String(payload?.name || "").trim();
  const url = String(payload?.url || "").trim();
  if (name.length < 2) throw new AppError("Nome da integração obrigatório.", 400);
  if (!/^https:\/\/.+/.test(url)) {
    throw new AppError("URL do servidor MCP deve usar HTTPS.", 400);
  }

  const count = await AiCopilotMcpServer.count({ where: { companyId } });
  if (count >= 5) throw new AppError("Limite de 5 servidores MCP por empresa.", 400);

  return `Conectar integração MCP "${name}" (${url}) — requer aprovação de um administrador`;
};

const LEAD_UPDATABLE_FIELDS = [
  "value",
  "email",
  "phone",
  "temperature",
  "companyName",
  "position",
  "product",
  "source"
];

const validateSendWhatsAppMessage = async (
  payload: Record<string, any>
): Promise<string> => {
  const digits = String(payload?.number || "").replace(/\D/g, "");
  if (digits.length < 10) {
    throw new AppError("Número de WhatsApp inválido (use DDI+DDD+número).", 400);
  }
  const message = String(payload?.message || "").trim();
  if (!message) throw new AppError("Mensagem obrigatória.", 400);

  const preview = message.length > 80 ? `${message.slice(0, 80)}...` : message;
  return `Enviar WhatsApp para ${digits}: "${preview}"`;
};

// Conexão escolhida no payload (webhook, rotina) precisa ser desta empresa;
// sem escolha, sai pela conexão padrão.
const resolveSendingWhatsapp = async (
  companyId: number,
  whatsappId?: number | string | null
): Promise<Whatsapp> => {
  const { default: GetDefaultWhatsApp } = await import("../../helpers/GetDefaultWhatsApp");
  if (whatsappId) {
    const chosen = await Whatsapp.findOne({
      where: { id: Number(whatsappId), companyId }
    });
    if (chosen) return chosen;
  }
  return GetDefaultWhatsApp(undefined, companyId);
};

const validateUpdateLead = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const leadId = parseInt(String(payload?.leadId || ""), 10);
  if (!leadId) throw new AppError("leadId obrigatório.", 400);

  const lead = await CrmLead.findOne({
    where: { id: leadId, companyId },
    attributes: ["id", "name"]
  });
  if (!lead) throw new AppError("Lead não encontrado nesta empresa.", 404);

  const fields = payload?.fields || {};
  const validKeys = Object.keys(fields).filter(key =>
    LEAD_UPDATABLE_FIELDS.includes(key)
  );
  if (validKeys.length === 0) {
    throw new AppError(
      `Informe ao menos um campo em fields: ${LEAD_UPDATABLE_FIELDS.join(", ")}.`,
      400
    );
  }

  return `Atualizar lead "${lead.name}": ${validKeys
    .map(key => `${key}=${String(fields[key]).slice(0, 40)}`)
    .join(", ")}`;
};

// ============================ Financeiro (faturas + Gestor Financeiro) ============================

const money = (value: unknown) =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const validateCreateInvoice = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const target = await resolveInvoiceTarget(companyId, payload);
  const valor = parseMoney(payload?.valor);
  if (!(valor > 0)) throw new AppError("Informe o valor da fatura.", 400);
  const descricao = String(payload?.descricao || "").trim();
  if (descricao.length < 2) throw new AppError("Informe a descrição da fatura.", 400);
  const timezone = await getCompanyTimezone(companyId);
  const vencimento = parseDate(payload?.dataVencimento, timezone);
  if (!vencimento) throw new AppError("Informe a data de vencimento (DD/MM/AAAA).", 400);
  const recorrencia = String(payload?.tipoRecorrencia || "unica");
  const link = payload?.paymentProvider ? ` com link ${payload.paymentProvider}` : "";
  return `Gerar fatura "${descricao}" de ${money(valor)} para ${target.nome}, vencimento ${vencimento}${
    recorrencia !== "unica" ? `, recorrência ${recorrencia}` : ""
  }${link}`;
};

const executeCreateInvoice = async (action: CompanyActionContext): Promise<Record<string, any>> => {
  const timezone = await getCompanyTimezone(action.companyId);
  return createInvoice(action.companyId, timezone, action.payload as any);
};

const loadInvoiceForAction = async (companyId: number, invoiceId: unknown) => {
  const id = parseInt(String(invoiceId ?? ""), 10);
  if (!id) throw new AppError("Informe o id da fatura.", 400);
  const invoice = await FinanceiroFatura.findOne({ where: { id, companyId } });
  if (!invoice) throw new AppError("Fatura não encontrada nesta empresa.", 404);
  return invoice;
};

const validateUpdateInvoiceStatus = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const invoice = await loadInvoiceForAction(companyId, payload?.invoiceId);
  const status = String(payload?.status || "").trim().toLowerCase();
  if (!(FATURA_STATUS as readonly string[]).includes(status)) {
    throw new AppError("Status inválido. Use aberta, paga, vencida ou cancelada.", 400);
  }
  return `Marcar fatura #${invoice.id} "${invoice.descricao}" (${money(invoice.valor)}) como ${status}`;
};

const executeUpdateInvoiceStatus = async (action: CompanyActionContext): Promise<Record<string, any>> => {
  const timezone = await getCompanyTimezone(action.companyId);
  return updateInvoiceStatus(action.companyId, timezone, action.payload as any);
};

const validateSendInvoiceCharge = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const invoice = await loadInvoiceForAction(companyId, payload?.invoiceId);
  if (["paga", "cancelada"].includes(invoice.status)) {
    throw new AppError(`A fatura #${invoice.id} já está ${invoice.status}.`, 400);
  }
  return `Enviar cobrança pelo WhatsApp da fatura #${invoice.id} "${invoice.descricao}" (${money(invoice.valor)}, vence ${String(invoice.dataVencimento).slice(0, 10)})`;
};

const executeSendInvoiceCharge = async (action: CompanyActionContext): Promise<Record<string, any>> =>
  chargeInvoice(action.companyId, action.payload as any);

const validateCreateFinanceTransaction = async (payload: Record<string, any>): Promise<string> => {
  const tipo = String(payload?.tipo || "").toLowerCase();
  if (!["receita", "despesa"].includes(tipo)) throw new AppError('Informe o tipo: "receita" ou "despesa".', 400);
  const valor = parseMoney(payload?.valor);
  if (!(valor > 0)) throw new AppError("Informe o valor do lançamento.", 400);
  const descricao = String(payload?.descricao || "").trim();
  if (descricao.length < 2) throw new AppError("Informe a descrição do lançamento.", 400);
  return `Lançar ${tipo} "${descricao}" de ${money(valor)}${payload?.categoriaNome ? ` em ${payload.categoriaNome}` : ""}${
    payload?.data ? ` (${payload.data})` : ""
  }`;
};

const executeCreateFinanceTransaction = async (action: CompanyActionContext): Promise<Record<string, any>> => {
  const timezone = await getCompanyTimezone(action.companyId);
  return createTransacao({ companyId: action.companyId, userId: action.userId }, timezone, action.payload as any);
};

const validateCreateFinanceCategory = async (payload: Record<string, any>): Promise<string> => {
  const tipo = String(payload?.tipo || "").toLowerCase();
  if (!["receita", "despesa"].includes(tipo)) throw new AppError('Informe o tipo: "receita" ou "despesa".', 400);
  const nome = String(payload?.nome || "").trim();
  if (nome.length < 2) throw new AppError("Informe o nome da categoria.", 400);
  return `Criar categoria de ${tipo} "${nome}"`;
};

const executeCreateFinanceCategory = async (action: CompanyActionContext): Promise<Record<string, any>> =>
  createCategoriaAction({ companyId: action.companyId, userId: action.userId }, action.payload as any);

const validateCreateFinanceGoal = async (payload: Record<string, any>): Promise<string> => {
  const titulo = String(payload?.titulo || "").trim();
  if (titulo.length < 2) throw new AppError("Informe o título da meta.", 400);
  const valorAlvo = parseMoney(payload?.valorAlvo);
  if (!(valorAlvo > 0)) throw new AppError("Informe o valor alvo da meta.", 400);
  if (!String(payload?.dataLimite || "").trim()) throw new AppError("Informe a data limite da meta.", 400);
  return `Criar meta "${titulo}" de ${money(valorAlvo)} até ${payload.dataLimite}`;
};

const executeCreateFinanceGoal = async (action: CompanyActionContext): Promise<Record<string, any>> => {
  const timezone = await getCompanyTimezone(action.companyId);
  return createMeta({ companyId: action.companyId, userId: action.userId }, timezone, action.payload as any);
};

const validateCreateFinanceDebt = async (payload: Record<string, any>): Promise<string> => {
  const descricao = String(payload?.descricao || "").trim();
  if (descricao.length < 2) throw new AppError("Informe a descrição da dívida.", 400);
  const valorTotal = parseMoney(payload?.valorTotal);
  if (!(valorTotal > 0)) throw new AppError("Informe o valor total da dívida.", 400);
  if (!String(payload?.dataVencimento || "").trim()) throw new AppError("Informe o vencimento da dívida.", 400);
  return `Cadastrar dívida "${descricao}" de ${money(valorTotal)}${payload?.credor ? ` com ${payload.credor}` : ""}, vence ${payload.dataVencimento}`;
};

const executeCreateFinanceDebt = async (action: CompanyActionContext): Promise<Record<string, any>> => {
  const timezone = await getCompanyTimezone(action.companyId);
  return createDivida({ companyId: action.companyId, userId: action.userId }, timezone, action.payload as any);
};

// A IA apenas PROPÕE: valida escopo multi-tenant e grava como pendente.
// Nada é executado sem aprovação explícita do usuário.
export const validateCompanyAction = async (
  companyId: number,
  userId: number,
  type: CopilotActionType,
  payload: Record<string, any>
): Promise<string> => {
  if (!ACTION_TYPES.includes(type)) {
    throw new AppError("Tipo de ação não suportado.", 400);
  }

  let summary: string;
  if (LEAD_ACTION_TYPES.includes(type)) {
    summary = await validateLeadAction(companyId, type, payload);
  } else if (type === "create_lead") {
    summary = await validateCreateLead(companyId, payload);
  } else if (type === "create_task") {
    summary = await validateCreateTask(companyId, payload);
  } else if (type === "assign_ticket") {
    summary = await validateAssignTicket(companyId, payload);
  } else if (type === "create_campaign_draft") {
    summary = await validateCreateCampaignDraft(companyId, payload);
  } else if (type === "create_tag") {
    summary = await validateCreateTag(companyId, payload);
  } else if (type === "create_pipeline") {
    summary = await validateCreatePipeline(companyId, payload);
  } else if (type === "create_automation") {
    summary = await validateCreateAutomation(companyId, payload);
  } else if (type === "create_campaign_from_stage") {
    summary = await validateCreateCampaignFromStage(companyId, payload);
  } else if (type === "create_routine") {
    summary = await validateCreateRoutine(companyId, payload);
  } else if (type === "send_whatsapp_message") {
    summary = await validateSendWhatsAppMessage(payload);
  } else if (type === "update_lead") {
    summary = await validateUpdateLead(companyId, payload);
  } else if (type === "create_appointment") {
    summary = await validateCreateAppointment(companyId, userId, payload);
  } else if (type === "send_email") {
    summary = await validateSendEmail(companyId, payload);
  } else if (type === "send_internal_chat_message") {
    summary = await validateSendInternalChatMessage(companyId, userId, payload);
  } else if (type === "create_recovery_campaign") {
    summary = await validateCreateRecoveryCampaign(companyId, payload);
  } else if (type === "create_ai_agent") {
    summary = await validateCreateAiAgent(companyId, payload);
  } else if (type === "update_ai_agent") {
    summary = await validateUpdateAiAgent(companyId, payload);
  } else if (type === "create_social_post") {
    summary = await validateCreateSocialPost(companyId, payload);
  } else if (type === "create_invoice") {
    summary = await validateCreateInvoice(companyId, payload);
  } else if (type === "update_invoice_status") {
    summary = await validateUpdateInvoiceStatus(companyId, payload);
  } else if (type === "send_invoice_charge") {
    summary = await validateSendInvoiceCharge(companyId, payload);
  } else if (type === "create_finance_transaction") {
    summary = await validateCreateFinanceTransaction(payload);
  } else if (type === "create_finance_category") {
    summary = await validateCreateFinanceCategory(payload);
  } else if (type === "create_finance_goal") {
    summary = await validateCreateFinanceGoal(payload);
  } else if (type === "create_finance_debt") {
    summary = await validateCreateFinanceDebt(payload);
  } else if (type === "add_mcp_server") {
    summary = await validateAddMcpServer(companyId, payload);
  } else {
    throw new AppError("Tipo de ação não suportado.", 400);
  }

  return summary;
};

export const proposeAction = async ({
  companyId,
  userId,
  conversationId,
  type,
  payload,
  autoExecuteTypes
}: ProposeParams): Promise<AiCopilotAction> => {
  const summary = await validateCompanyAction(companyId, userId, type, payload);

  const pendingCount = await AiCopilotAction.count({
    where: { companyId, conversationId, status: "pending" }
  });
  if (pendingCount >= 10) {
    throw new AppError("Limite de 10 ações pendentes por conversa.", 400);
  }

  const action = await AiCopilotAction.create({
    companyId,
    userId,
    conversationId,
    type,
    summary,
    payload,
    status: "pending"
  } as any);

  // Webhook: a lista de ações liberadas executa na hora (não há ninguém
  // para clicar no card). Tipo fora da lista vira card como sempre.
  if (
    Array.isArray(autoExecuteTypes) &&
    autoExecuteTypes.includes(type) &&
    AUTOMATION_SAFE_TYPES.includes(type)
  ) {
    return approveAction(companyId, userId, action.id);
  }

  // Modo autônomo: executa na hora ações de baixo risco, sem card de aprovação.
  if (AUTO_APPROVE_TYPES.includes(type) && (await isAutoApproveEnabled(companyId))) {
    return approveAction(companyId, userId, action.id);
  }

  return action;
};

// ============================ Execução por tipo ============================

const executeLeadAction = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const { companyId, type } = action;
  const payload = action.payload || {};
  const leadId = payload.leadId;

  const lead = await CrmLead.findOne({ where: { id: leadId, companyId } });
  if (!lead) {
    throw new AppError("Lead não encontrado ou removido.", 404);
  }

  const timestamp = new Date().toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo"
  });
  const updateData: any = { id: leadId, companyId };

  switch (type as CopilotActionType) {
    case "move_lead": {
      const stage = await PipelineStage.findOne({
        where: { id: payload.stageId, companyId }
      });
      if (!stage) throw new AppError("Estágio não encontrado.", 404);
      // pipelineId junto com stageId: sem ele, lead criado fora do funil
      // (formulário, webhook) mudava de etapa no cadastro mas nunca ganhava
      // card no Kanban, porque a sincronização exige os dois.
      updateData.stageId = Number(payload.stageId);
      updateData.pipelineId = stage.pipelineId;
      updateData.lastActivityAt = new Date();
      break;
    }
    case "add_lead_note": {
      const existingNotes = lead.notes || "";
      const note = String(payload.note || "").trim();
      updateData.notes = existingNotes
        ? `${existingNotes}\n\n[Copiloto IA - ${timestamp}] ${note}`
        : `[Copiloto IA - ${timestamp}] ${note}`;
      updateData.lastActivityAt = new Date();
      break;
    }
    case "mark_lead_won":
      updateData.status = "convertido";
      updateData.leadStatus = "convertido";
      updateData.lastActivityAt = new Date();
      break;
    case "mark_lead_lost": {
      updateData.status = "perdido";
      updateData.leadStatus = "perdido";
      updateData.lastActivityAt = new Date();
      const reason = String(payload.reason || "").trim();
      if (reason) {
        const existingNotes = lead.notes || "";
        updateData.notes = existingNotes
          ? `${existingNotes}\n\n[Copiloto IA - ${timestamp}] Motivo da perda: ${reason}`
          : `[Copiloto IA - ${timestamp}] Motivo da perda: ${reason}`;
      }
      break;
    }
    default:
      throw new AppError("Tipo de ação não suportado.", 400);
  }

  const updatedLead = await UpdateCrmLeadService(updateData);

  return {
    leadId: updatedLead.id,
    leadName: updatedLead.name,
    status: updatedLead.status,
    stageId: updatedLead.stageId
  };
};

const executeCreateLead = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const payload = action.payload || {};

  const lead = await CreateCrmLeadService({
    companyId: action.companyId,
    name: String(payload.name).trim(),
    phone: payload.phone ? String(payload.phone).replace(/\D/g, "") : undefined,
    email: payload.email ? String(payload.email).trim() : undefined,
    notes: payload.notes ? String(payload.notes).trim() : undefined,
    source: payload.source ? String(payload.source).trim() : "copiloto_ia",
    ownerUserId: action.userId
  });

  // Etapa informada: coloca o lead no funil e cria o card do Kanban de uma
  // vez (a sincronização lead -> oportunidade precisa de pipeline + etapa).
  let stageInfo: Record<string, any> = {};
  if (payload.stageId) {
    const stage = await PipelineStage.findOne({
      where: { id: Number(payload.stageId), companyId: action.companyId },
      attributes: ["id", "name", "pipelineId"]
    });
    if (stage) {
      await UpdateCrmLeadService({
        id: lead.id,
        companyId: action.companyId,
        pipelineId: stage.pipelineId,
        stageId: stage.id,
        lastActivityAt: new Date()
      } as any);
      stageInfo = { stageId: stage.id, stageName: stage.name, pipelineId: stage.pipelineId };
    }
  }

  return { leadId: lead.id, leadName: lead.name, ...stageInfo };
};

const executeCreateTask = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const { companyId } = action;
  const payload = action.payload || {};

  let listId = payload.listId ? parseInt(String(payload.listId), 10) : null;

  if (listId) {
    const list = await TaskList.findOne({
      where: { id: listId },
      include: [{ model: TaskBoard, as: "board", where: { companyId }, required: true }]
    });
    if (!list) throw new AppError("Lista de tarefas não encontrada.", 404);
  } else {
    const firstList = await TaskList.findOne({
      include: [{ model: TaskBoard, as: "board", where: { companyId }, required: true }],
      order: [["boardId", "ASC"], ["order", "ASC"], ["id", "ASC"]]
    });
    if (!firstList) {
      throw new AppError(
        "Nenhum quadro de tarefas encontrado. Crie um quadro na tela de Tarefas primeiro.",
        400
      );
    }
    listId = firstList.id;
  }

  const task = await Task.create({
    listId,
    title: String(payload.title).trim(),
    description: payload.description ? String(payload.description).trim() : null,
    priority: payload.priority ? String(payload.priority) : null,
    dueDate: payload.dueDate ? new Date(payload.dueDate) : null,
    responsibleId: payload.responsibleId
      ? parseInt(String(payload.responsibleId), 10)
      : action.userId,
    leadId: payload.leadId ? parseInt(String(payload.leadId), 10) : null
  } as any);

  return { taskId: task.id, title: task.title, listId };
};

const executeAssignTicket = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const { companyId } = action;
  const payload = action.payload || {};
  const ticketId = payload.ticketId;

  const ticketData: any = {};
  if (payload.assignUserId) {
    ticketData.userId = parseInt(String(payload.assignUserId), 10);
    ticketData.status = "open";
  }
  if (payload.queueId) {
    ticketData.queueId = parseInt(String(payload.queueId), 10);
  }

  const { ticket } = await UpdateTicketService({
    ticketData,
    ticketId,
    companyId
  });

  return {
    ticketId: ticket.id,
    status: ticket.status,
    userId: ticket.userId,
    queueId: ticket.queueId
  };
};

// Conexão + agendamento vêm do card de confirmação (overrides). A campanha só
// é agendada (PROGRAMADA — a fila dispara automaticamente na data) quando tudo
// que o disparador exige está definido: conexão + data futura + lista de
// contatos. Faltando qualquer um, fica em RASCUNHO (INATIVA) para o usuário
// completar e ativar na tela de Campanhas.
const buildCampaignDispatchFields = (
  payload: Record<string, any>,
  contactListId: number | null
): { whatsappId: number | null; scheduledAt: Date | null; status: string } => {
  const whatsappId = payload.whatsappId
    ? parseInt(String(payload.whatsappId), 10)
    : null;
  const parsedDate = payload.scheduledAt ? new Date(payload.scheduledAt) : null;
  const scheduledAt =
    parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;
  const isFuture = Boolean(scheduledAt) && scheduledAt!.getTime() > Date.now();
  const status =
    whatsappId && isFuture && contactListId ? "PROGRAMADA" : "INATIVA";
  return { whatsappId, scheduledAt, status };
};

const executeCreateCampaignDraft = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const { companyId } = action;
  const payload = action.payload || {};

  const contactListId = payload.contactListId
    ? parseInt(String(payload.contactListId), 10)
    : null;

  if (contactListId) {
    const list = await ContactList.findOne({
      where: { id: contactListId, companyId }
    });
    if (!list) throw new AppError("Lista de contatos não encontrada.", 404);
  }

  const { whatsappId, scheduledAt, status } = buildCampaignDispatchFields(
    payload,
    contactListId
  );

  const campaign = await Campaign.create({
    companyId,
    name: String(payload.name).trim(),
    message1: String(payload.message).trim(),
    status,
    confirmation: false,
    contactListId,
    whatsappId,
    userId: action.userId,
    scheduledAt
  } as any);

  return {
    campaignId: campaign.id,
    name: campaign.name,
    status: campaign.status,
    scheduled: campaign.status === "PROGRAMADA"
  };
};

const STAGE_COLORS = ["#1976d2", "#7b1fa2", "#f57c00", "#388e3c", "#c62828", "#00838f", "#5d4037", "#455a64", "#e91e63", "#3f51b5", "#009688", "#795548"];

const executeCreateTag = async (action: CompanyActionContext): Promise<Record<string, any>> => {
  const payload = action.payload || {};
  const color =
    /^#[0-9a-fA-F]{6}$/.test(String(payload.color || ""))
      ? String(payload.color)
      : STAGE_COLORS[Math.floor(Math.random() * STAGE_COLORS.length)];

  const tag = await Tag.create({
    companyId: action.companyId,
    name: String(payload.name).trim(),
    color,
    kanban: 0
  } as any);

  return { tagId: tag.id, name: tag.name, color: tag.color };
};

const executeCreatePipeline = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const payload = action.payload || {};
  const stages = (payload.stages as any[]).map(stage => String(stage).trim()).filter(Boolean);

  const pipeline = await Pipeline.create({
    companyId: action.companyId,
    name: String(payload.name).trim(),
    isDefault: false,
    isActive: true
  } as any);

  const createdStages = [];
  for (let index = 0; index < stages.length; index += 1) {
    const stage = await PipelineStage.create({
      companyId: action.companyId,
      pipelineId: pipeline.id,
      name: stages[index],
      order: index + 1,
      color: STAGE_COLORS[index % STAGE_COLORS.length]
    } as any);
    createdStages.push({ stageId: stage.id, name: stage.name });
  }

  return { pipelineId: pipeline.id, name: pipeline.name, stages: createdStages };
};

const executeCreateAutomation = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const payload = action.payload || {};
  const actions = payload.actions as any[];

  // Criada DESATIVADA: o usuário revisa e ativa na tela de Automações.
  const automation = await Automation.create({
    companyId: action.companyId,
    name: String(payload.name).trim(),
    description: payload.description ? String(payload.description).trim() : null,
    triggerType: String(payload.triggerType),
    triggerConfig: payload.triggerConfig || {},
    isActive: false
  } as any);

  for (let index = 0; index < actions.length; index += 1) {
    const item = actions[index];
    await AutomationAction.create({
      automationId: automation.id,
      actionType: String(item.actionType),
      actionConfig: item.actionConfig || {},
      order: index + 1,
      delayMinutes: item.delayMinutes ? parseInt(String(item.delayMinutes), 10) : 0
    } as any);
  }

  return {
    automationId: automation.id,
    name: automation.name,
    isActive: false,
    info: "Automação criada desativada — revise e ative na tela de Automações."
  };
};

const executeCreateCampaignFromStage = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const { companyId } = action;
  const payload = action.payload || {};
  const stageId = parseInt(String(payload.stageId), 10);

  const stage = await PipelineStage.findOne({ where: { id: stageId, companyId } });
  if (!stage) throw new AppError("Estágio não encontrado.", 404);

  const leads = await CrmLead.findAll({
    where: {
      companyId,
      stageId,
      phone: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: "" }] }
    },
    attributes: ["name", "phone", "email"]
  });

  const seen = new Set<string>();
  const items = leads
    .map((lead: any) => ({
      name: lead.name,
      number: String(lead.phone || "").replace(/\D/g, ""),
      email: lead.email || null
    }))
    .filter(item => {
      if (item.number.length < 10 || seen.has(item.number)) return false;
      seen.add(item.number);
      return true;
    });

  if (items.length === 0) {
    throw new AppError("Nenhum lead com telefone válido no estágio.", 400);
  }

  const contactList = await ContactList.create({
    companyId,
    name: `[Copiloto] ${String(payload.name).trim()}`.slice(0, 60)
  } as any);

  await ContactListItem.bulkCreate(
    items.map(item => ({
      companyId,
      contactListId: contactList.id,
      name: item.name,
      number: item.number,
      email: item.email,
      isWhatsappValid: true
    })) as any[]
  );

  const { whatsappId, scheduledAt, status } = buildCampaignDispatchFields(
    payload,
    contactList.id
  );

  const campaign = await Campaign.create({
    companyId,
    name: String(payload.name).trim(),
    message1: String(payload.message).trim(),
    status,
    confirmation: false,
    contactListId: contactList.id,
    whatsappId,
    userId: action.userId,
    scheduledAt
  } as any);

  return {
    campaignId: campaign.id,
    name: campaign.name,
    status: campaign.status,
    scheduled: campaign.status === "PROGRAMADA",
    contactListId: contactList.id,
    contacts: items.length,
    stage: stage.name,
    info:
      campaign.status === "PROGRAMADA"
        ? "Campanha agendada — será disparada automaticamente na data escolhida."
        : "Campanha em rascunho — revise, defina a conexão/data e ative na tela de Campanhas."
  };
};

const executeCreateRoutine = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const payload = action.payload || {};

  const routine = await AiCopilotRoutine.create({
    companyId: action.companyId,
    userId: action.userId,
    name: String(payload.name).trim(),
    template: ["morning_briefing", "eod_summary", "weekly_summary", "custom"].includes(
      String(payload.template)
    )
      ? String(payload.template)
      : "custom",
    prompt: payload.prompt ? String(payload.prompt).trim() : null,
    time: String(payload.time),
    frequency: String(payload.frequency),
    weekday:
      payload.weekday !== null && payload.weekday !== undefined
        ? parseInt(String(payload.weekday), 10)
        : null,
    deliveryChannel: payload.deliveryChannel === "whatsapp" ? "whatsapp" : "none",
    whatsappNumber: payload.whatsappNumber
      ? String(payload.whatsappNumber).replace(/\D/g, "")
      : null,
    active: true
  } as any);

  return { routineId: routine.id, name: routine.name, time: routine.time };
};

const executeAddMcpServer = async (
  action: CompanyActionContext,
  approverProfile?: string
): Promise<Record<string, any>> => {
  if (approverProfile !== "admin" && approverProfile !== "super") {
    throw new AppError(
      "Conectar integrações MCP exige aprovação de um administrador.",
      403
    );
  }

  const payload = action.payload || {};
  const server = await AiCopilotMcpServer.create({
    companyId: action.companyId,
    name: String(payload.name).trim(),
    url: String(payload.url).trim(),
    authToken: payload.authToken ? String(payload.authToken) : null,
    active: true
  } as any);

  return { serverId: server.id, name: server.name, url: server.url };
};

const executeSendWhatsAppMessage = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  // Import tardio para evitar ciclo com o serviço de rotinas/helpers de wbot
  const { SendMessage } = await import("../../helpers/SendMessage");
  const { default: CheckContactNumber } = await import("../WbotServices/CheckNumber");

  const payload = action.payload || {};
  const number = String(payload.number).replace(/\D/g, "");

  const whatsapp = await resolveSendingWhatsapp(action.companyId, payload.whatsappId);

  // Canal do hub (Instagram, Facebook, WhatsApp oficial) não tem consulta de
  // número no Baileys: a entrega é pela conversa existente com o contato.
  const isHub =
    (whatsapp as any).provider === "zernio" || Boolean((whatsapp as any).zernioAccountId);

  let resolvedNumber = number;
  if (!isHub) {
    try {
      resolvedNumber = await CheckContactNumber(number, action.companyId, false, whatsapp.id);
    } catch {
      throw new AppError(
        `Número ${number} não encontrado no WhatsApp (verifique DDI/DDD e o nono dígito).`,
        400
      );
    }
  }

  await SendMessage(whatsapp, {
    number: resolvedNumber,
    body: String(payload.message).trim(),
    companyId: action.companyId
  });

  return { sentTo: resolvedNumber, whatsappId: whatsapp.id, connection: whatsapp.name };
};

const executeUpdateLead = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const payload = action.payload || {};
  const fields = payload.fields || {};

  const updateData: any = {
    id: parseInt(String(payload.leadId), 10),
    companyId: action.companyId,
    lastActivityAt: new Date()
  };
  for (const key of LEAD_UPDATABLE_FIELDS) {
    if (fields[key] !== undefined && fields[key] !== null) {
      updateData[key] = fields[key];
    }
  }

  const lead = await UpdateCrmLeadService(updateData);
  return { leadId: lead.id, leadName: lead.name };
};

// ============================ Superpoderes ============================

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

const formatDateBr = (value: Date): string =>
  value.toLocaleString("pt-BR", {
    timeZone: process.env.TZ || "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });

const resolveScheduleForAppointment = async (
  companyId: number,
  userId: number,
  scheduleId?: number | string | null
): Promise<UserSchedule> => {
  if (scheduleId) {
    const schedule = await UserSchedule.findOne({
      where: { id: Number(scheduleId), companyId }
    });
    if (!schedule) throw new AppError("Agenda não encontrada nesta empresa.", 404);
    return schedule;
  }
  const own = await UserSchedule.findOne({
    where: { companyId, userId, active: true },
    order: [["id", "ASC"]]
  });
  if (own) return own;
  const any = await UserSchedule.findOne({
    where: { companyId, active: true },
    order: [["id", "ASC"]]
  });
  if (!any) {
    throw new AppError(
      "Nenhuma agenda ativa nesta empresa. Crie uma em Agenda antes de agendar.",
      400
    );
  }
  return any;
};

const validateCreateAppointment = async (
  companyId: number,
  userId: number,
  payload: Record<string, any>
): Promise<string> => {
  const title = String(payload?.title || "").trim();
  if (!title) throw new AppError("Título do compromisso obrigatório.", 400);
  const start = new Date(String(payload?.startDatetime || ""));
  if (Number.isNaN(start.getTime())) {
    throw new AppError("startDatetime inválido (use ISO 8601, ex.: 2026-09-21T14:00:00-03:00).", 400);
  }
  if (start.getTime() < Date.now() - 5 * 60 * 1000) {
    throw new AppError("O compromisso precisa ser no futuro.", 400);
  }
  const duration = parseInt(String(payload?.durationMinutes ?? 60), 10);
  if (!duration || duration <= 0) throw new AppError("durationMinutes inválido.", 400);
  if (payload?.contactId) {
    const contact = await Contact.findOne({
      where: { id: Number(payload.contactId), companyId },
      attributes: ["id"]
    });
    if (!contact) throw new AppError("Contato não encontrado nesta empresa.", 404);
  }
  const schedule = await resolveScheduleForAppointment(companyId, userId, payload?.scheduleId);
  const quem = String(payload?.leadName || "").trim();
  return `Agendar "${title}" em ${formatDateBr(start)} (${duration} min) na agenda "${schedule.name}"${
    quem ? ` com ${quem}` : ""
  }`;
};

const executeCreateAppointment = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const { default: CreateAppointmentService } = await import(
    "../AppointmentServices/CreateAppointmentService"
  );
  const payload = action.payload || {};
  const schedule = await resolveScheduleForAppointment(
    action.companyId,
    action.userId,
    payload.scheduleId
  );
  const appointment = await CreateAppointmentService({
    title: String(payload.title).trim(),
    description: payload.description ? String(payload.description) : undefined,
    startDatetime: new Date(String(payload.startDatetime)),
    durationMinutes: parseInt(String(payload.durationMinutes ?? 60), 10),
    status: "scheduled",
    scheduleId: schedule.id,
    contactId: payload.contactId ? Number(payload.contactId) : undefined,
    clientEmail: payload.clientEmail ? String(payload.clientEmail) : undefined,
    leadName: payload.leadName ? String(payload.leadName) : undefined,
    leadPhone: payload.leadPhone ? String(payload.leadPhone).replace(/\D/g, "") : undefined,
    participantEmails: Array.isArray(payload.participantEmails)
      ? payload.participantEmails.filter((item: any) => EMAIL_PATTERN.test(String(item)))
      : undefined,
    meetingLink: payload.meetingLink ? String(payload.meetingLink) : undefined,
    operationalNote: "Criado pelo Copiloto IA",
    companyId: action.companyId,
    createdByUserId: action.userId
  });
  return {
    appointmentId: appointment.id,
    scheduleId: schedule.id,
    scheduleName: schedule.name,
    startDatetime: appointment.startDatetime
  };
};

const validateSendEmail = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const to = String(payload?.to || "").trim();
  if (!EMAIL_PATTERN.test(to)) throw new AppError("E-mail de destino inválido.", 400);
  const subject = String(payload?.subject || "").trim();
  if (!subject) throw new AppError("Assunto obrigatório.", 400);
  const body = String(payload?.body || "").trim();
  if (!body) throw new AppError("Corpo do e-mail obrigatório.", 400);
  const { GetSmtpSettingByCompany } = await import("../../helpers/GetSmtpSettingByCompany");
  const smtp = await GetSmtpSettingByCompany(companyId);
  if (!smtp) {
    throw new AppError(
      "SMTP da empresa não configurado. Configure em Configurações → E-mail (SMTP) antes de enviar.",
      400
    );
  }
  return `Enviar e-mail para ${to}: "${subject}"`;
};

const executeSendEmail = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const { GetSmtpSettingByCompany } = await import("../../helpers/GetSmtpSettingByCompany");
  const { createTransporter } = await import("../SmtpServices/smtpService");
  const payload = action.payload || {};
  const smtp = await GetSmtpSettingByCompany(action.companyId);
  if (!smtp) throw new AppError("SMTP da empresa não configurado.", 400);

  const transporter = await createTransporter(action.companyId);
  const text = String(payload.body).trim();
  const html = /<[a-z][\s\S]*>/i.test(text)
    ? text
    : text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br/>");

  const info = await transporter.sendMail({
    from: smtp.senderName ? `"${smtp.senderName}" <${smtp.senderEmail}>` : smtp.senderEmail,
    to: String(payload.to).trim(),
    subject: String(payload.subject).trim(),
    text,
    html
  });
  return { messageId: info?.messageId || null, to: String(payload.to).trim() };
};

const validateSendInternalChatMessage = async (
  companyId: number,
  userId: number,
  payload: Record<string, any>
): Promise<string> => {
  const targetId = parseInt(String(payload?.userId || ""), 10);
  if (!targetId) throw new AppError("userId do destinatário obrigatório (use get_users).", 400);
  if (targetId === userId) throw new AppError("O destinatário precisa ser outro usuário.", 400);
  const target = await User.findOne({
    where: { id: targetId, companyId },
    attributes: ["id", "name"]
  });
  if (!target) throw new AppError("Usuário não encontrado nesta empresa.", 404);
  const message = String(payload?.message || "").trim();
  if (!message) throw new AppError("Mensagem obrigatória.", 400);
  const preview = message.length > 80 ? `${message.slice(0, 80)}...` : message;
  return `Enviar no chat interno para ${target.name}: "${preview}"`;
};

const findOrCreateDirectChat = async (
  companyId: number,
  ownerId: number,
  targetId: number
): Promise<Chat> => {
  const mine = await ChatUser.findAll({
    where: { companyId, userId: ownerId },
    attributes: ["chatId"]
  });
  const chatIds = mine.map(item => item.chatId);
  if (chatIds.length) {
    const candidates = await Chat.findAll({
      where: { id: { [Op.in]: chatIds }, companyId },
      include: [{ model: ChatUser, as: "users", attributes: ["userId"] }]
    });
    const direct = candidates.find(chat => {
      const ids = ((chat as any).users || []).map((u: any) => Number(u.userId));
      return ids.length === 2 && ids.includes(ownerId) && ids.includes(targetId);
    });
    if (direct) return direct;
  }

  const { default: CreateChatService } = await import("../ChatService/CreateService");
  const target = await User.findOne({ where: { id: targetId, companyId }, attributes: ["id", "name"] });
  const record = await CreateChatService({
    ownerId,
    companyId,
    users: [{ id: targetId }],
    title: target?.name || "Conversa"
  });
  const io = getIO();
  (record as any).users?.forEach((user: any) => {
    io.of(String(companyId)).emit(`company-${companyId}-chat-user-${user.userId}`, {
      action: "create",
      record
    });
  });
  return record;
};

const executeSendInternalChatMessage = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const { default: CreateChatMessageService } = await import("../ChatService/CreateMessageService");
  const payload = action.payload || {};
  const targetId = parseInt(String(payload.userId), 10);
  const chat = await findOrCreateDirectChat(action.companyId, action.userId, targetId);

  const newMessage = await CreateChatMessageService({
    chatId: chat.id,
    senderId: action.userId,
    companyId: action.companyId,
    message: String(payload.message).trim(),
    medias: []
  });

  const io = getIO();
  io.of(String(action.companyId)).emit(`company-${action.companyId}-chat-${chat.id}`, {
    action: "new-message",
    newMessage
  });
  io.of(String(action.companyId)).emit(`company-${action.companyId}-chat`, {
    action: "new-message",
    newMessage
  });
  return { chatId: chat.id, messageId: newMessage.id, toUserId: targetId };
};

const RECOVERY_TRIGGERS = [
  "message_sent",
  "no_reply",
  "time_in_crm_stage",
  "tag_added",
  "stage_change",
  "unread_after_hours"
];
const RECOVERY_TARGET_MODES = ["all", "tags", "pipeline_stage", "hybrid"];

const validateCreateRecoveryCampaign = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const name = String(payload?.name || "").trim();
  if (!name) throw new AppError("Nome da campanha de recuperação obrigatório.", 400);
  const stages = Array.isArray(payload?.stages) ? payload.stages : [];
  const validStages = stages.filter((stage: any) => String(stage?.message || "").trim());
  if (!validStages.length) {
    throw new AppError("Informe ao menos uma etapa com mensagem em stages.", 400);
  }
  if (payload?.whatsappId) {
    const whatsapp = await Whatsapp.findOne({
      where: { id: Number(payload.whatsappId), companyId },
      attributes: ["id"]
    });
    if (!whatsapp) throw new AppError("Conexão de WhatsApp não encontrada nesta empresa.", 404);
  }
  if (payload?.pipelineStageId) {
    const stage = await PipelineStage.findOne({
      where: { id: Number(payload.pipelineStageId), companyId },
      attributes: ["id", "pipelineId"]
    });
    if (!stage) throw new AppError("Etapa do funil não encontrada nesta empresa.", 404);
  }
  if (Array.isArray(payload?.tagIds) && payload.tagIds.length) {
    const count = await Tag.count({
      where: { id: { [Op.in]: payload.tagIds.map((id: any) => Number(id)) }, companyId }
    });
    if (count !== payload.tagIds.length) {
      throw new AppError("Alguma etiqueta informada não pertence a esta empresa.", 404);
    }
  }
  const trigger = RECOVERY_TRIGGERS.includes(String(payload?.triggerType))
    ? String(payload.triggerType)
    : "no_reply";
  return `Criar campanha de recuperação "${name}" (${validStages.length} etapa(s), gatilho ${trigger}${
    payload?.aiEnabled ? ", com IA" : ""
  })`;
};

const executeCreateRecoveryCampaign = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const { companyId } = action;
  const payload = action.payload || {};

  let board = await FollowUpBoard.findOne({
    where: { companyId },
    order: [["createdAt", "ASC"]]
  });
  if (!board) {
    const { FOLLOW_UP_STARTER_BOARDS } = await import(
      "../FollowUpCampaignService/followUpDefaults"
    );
    const starter = FOLLOW_UP_STARTER_BOARDS[0];
    board = await FollowUpBoard.create({
      companyId,
      name: starter.name,
      funnelName: starter.funnelName,
      columns: ["Sem Categoria", ...starter.columns.filter(c => c !== "Sem Categoria")]
    } as any);
  }
  const columns: string[] = Array.isArray((board as any).columns) ? (board as any).columns : [];
  const boardColumn =
    payload.boardColumn && columns.includes(String(payload.boardColumn))
      ? String(payload.boardColumn)
      : "Sem Categoria";

  let pipelineId = payload.pipelineId ? Number(payload.pipelineId) : null;
  if (payload.pipelineStageId && !pipelineId) {
    const stage = await PipelineStage.findOne({
      where: { id: Number(payload.pipelineStageId), companyId },
      attributes: ["pipelineId"]
    });
    pipelineId = stage?.pipelineId ?? null;
  }

  const targetMode = RECOVERY_TARGET_MODES.includes(String(payload.targetMode))
    ? String(payload.targetMode)
    : payload.pipelineStageId
      ? "pipeline_stage"
      : Array.isArray(payload.tagIds) && payload.tagIds.length
        ? "tags"
        : "all";
  const triggerType = RECOVERY_TRIGGERS.includes(String(payload.triggerType))
    ? String(payload.triggerType)
    : "no_reply";

  const campaign = await FollowUpCampaign.create({
    name: String(payload.name).trim(),
    description: payload.description ? String(payload.description).trim() : "Criada pelo Copiloto IA",
    companyId,
    whatsappId: payload.whatsappId ? Number(payload.whatsappId) : null,
    isActive: payload.isActive !== false,
    sourceType: "message_sent",
    boardId: board.id,
    boardColumn,
    targetMode,
    tagIds: Array.isArray(payload.tagIds) ? payload.tagIds.map((id: any) => Number(id)) : [],
    pipelineId,
    pipelineStageId: payload.pipelineStageId ? Number(payload.pipelineStageId) : null,
    smartMode: Boolean(payload.smartMode),
    aiEnabled: Boolean(payload.aiEnabled),
    recoveryInstruction: payload.recoveryInstruction
      ? String(payload.recoveryInstruction).trim()
      : null,
    successKeywords: Array.isArray(payload.successKeywords) ? payload.successKeywords : [],
    stopKeywords: Array.isArray(payload.stopKeywords) ? payload.stopKeywords : [],
    triggerType,
    triggerConfig:
      typeof payload.triggerConfig === "object" && payload.triggerConfig !== null
        ? payload.triggerConfig
        : {},
    stopOnReply: payload.stopOnReply !== false,
    actionOnReply: "none",
    replyActionConfig: {}
  } as any);

  const stages = (Array.isArray(payload.stages) ? payload.stages : [])
    .filter((stage: any) => String(stage?.message || "").trim())
    .map((stage: any, index: number) => ({
      followUpCampaignId: campaign.id,
      order: index + 1,
      title: String(stage?.title || "").trim() || `Etapa ${index + 1}`,
      delayMinutes: Number(stage?.delayMinutes) > 0 ? Number(stage.delayMinutes) : 60 * (index + 1),
      messageType: "text",
      message: String(stage.message).trim(),
      buttons: [],
      useAiRewrite: Boolean(stage?.useAiRewrite),
      isActive: true,
      stepType: "send_message",
      stepConfig: {}
    }));
  await FollowUpStage.bulkCreate(stages as any);

  return { campaignId: campaign.id, name: campaign.name, stages: stages.length };
};

const AGENT_UPDATABLE_FIELDS = [
  "name",
  "prompt",
  "description",
  "maxTokens",
  "temperature",
  "maxMessages",
  "queueId",
  "config"
];

const validateCreateAiAgent = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const name = String(payload?.name || "").trim();
  if (!name) throw new AppError("Nome do agente obrigatório.", 400);
  const prompt = String(payload?.prompt || "").trim();
  if (prompt.length < 40) {
    throw new AppError("Escreva o prompt completo do agente (pelo menos 40 caracteres).", 400);
  }
  if (payload?.whatsappId) {
    const whatsapp = await Whatsapp.findOne({
      where: { id: Number(payload.whatsappId), companyId },
      attributes: ["id", "name"]
    });
    if (!whatsapp) throw new AppError("Conexão não encontrada nesta empresa.", 404);
    return `Criar agente de IA "${name}" e ativar na conexão "${whatsapp.name}"`;
  }
  if (payload?.queueId) {
    const queue = await Queue.findOne({ where: { id: Number(payload.queueId), companyId }, attributes: ["id"] });
    if (!queue) throw new AppError("Fila não encontrada nesta empresa.", 404);
  }
  return `Criar agente de IA "${name}" (sem canal vinculado)`;
};

const executeCreateAiAgent = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const { companyId } = action;
  const payload = action.payload || {};
  const { default: CreatePromptService } = await import("../PromptServices/CreatePromptService");
  const { buildDefaultAgentConfig, defaultAgentTools } = await import(
    "../CompanyProfileService/EcosystemBlueprintService"
  );
  const { buildCompanyKnowledgeItem, getCompanyProfile } = await import(
    "../CompanyProfileService/CompanyProfileService"
  );

  const user = await User.findOne({ where: { id: action.userId, companyId }, attributes: ["email"] });
  const perfil = await getCompanyProfile(companyId).catch(() => null);
  const conhecimento = perfil ? buildCompanyKnowledgeItem(perfil) : null;

  const prompt = await CreatePromptService({
    name: String(payload.name).trim(),
    prompt: String(payload.prompt).trim(),
    description: payload.description ? String(payload.description) : "Criado pelo Copiloto IA",
    companyId,
    queueId: payload.queueId ? Number(payload.queueId) : undefined,
    maxTokens: Number(payload.maxTokens) || 800,
    temperature: Number(payload.temperature) || 1,
    maxMessages: Number(payload.maxMessages) || 10,
    provider: "openai",
    model: "gpt-4o-mini",
    aiUsageMode: "system",
    toolsEnabled: defaultAgentTools(companyId),
    knowledgeBase: [conhecimento].filter(Boolean),
    config: {
      ...buildDefaultAgentConfig({ website: (perfil as any)?.website, email: user?.email }),
      ...(typeof payload.config === "object" && payload.config ? payload.config : {})
    }
  } as any);

  let channel: Record<string, any> | null = null;
  if (payload.whatsappId) {
    const { default: SavePromptChannelBindingService } = await import(
      "../PromptChannelBindingServices/SavePromptChannelBindingService"
    );
    const whatsapp = await Whatsapp.findOne({
      where: { id: Number(payload.whatsappId), companyId },
      attributes: ["id", "name", "channel", "provider"]
    });
    const channelType =
      payload.channelType ||
      (whatsapp?.provider === "zernio" && ["instagram", "facebook"].includes(String(whatsapp?.channel))
        ? String(whatsapp?.channel)
        : "whatsapp");
    await SavePromptChannelBindingService({
      companyId,
      promptId: prompt.id,
      channelType,
      whatsappId: Number(payload.whatsappId),
      isActive: true,
      events: ["message_received"]
    } as any);
    channel = { whatsappId: Number(payload.whatsappId), channelType };
  }

  return { promptId: prompt.id, name: prompt.name, channel };
};

const validateUpdateAiAgent = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const promptId = parseInt(String(payload?.promptId || ""), 10);
  if (!promptId) throw new AppError("promptId obrigatório (use get_ai_agents).", 400);
  const prompt = await Prompt.findOne({ where: { id: promptId, companyId }, attributes: ["id", "name"] });
  if (!prompt) throw new AppError("Agente não encontrado nesta empresa.", 404);
  const fields = payload?.fields || {};
  const keys = Object.keys(fields).filter(key => AGENT_UPDATABLE_FIELDS.includes(key));
  if (!keys.length) {
    throw new AppError(`Informe ao menos um campo em fields: ${AGENT_UPDATABLE_FIELDS.join(", ")}.`, 400);
  }
  return `Atualizar agente "${prompt.name}": ${keys.join(", ")}`;
};

const executeUpdateAiAgent = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const { companyId } = action;
  const payload = action.payload || {};
  const fields = payload.fields || {};
  const { default: UpdatePromptService } = await import("../PromptServices/UpdatePromptService");
  const promptId = parseInt(String(payload.promptId), 10);
  const atual = await Prompt.findOne({ where: { id: promptId, companyId } });
  if (!atual) throw new AppError("Agente não encontrado nesta empresa.", 404);

  const mergedConfig =
    typeof fields.config === "object" && fields.config
      ? { ...((atual as any).config || {}), ...fields.config }
      : undefined;

  const updated = await UpdatePromptService({
    promptId,
    companyId,
    promptData: {
      name: fields.name !== undefined ? String(fields.name) : atual.name,
      prompt: fields.prompt !== undefined ? String(fields.prompt) : atual.prompt,
      description: fields.description !== undefined ? String(fields.description) : (atual as any).description,
      maxTokens: fields.maxTokens !== undefined ? Number(fields.maxTokens) : atual.maxTokens,
      temperature: fields.temperature !== undefined ? Number(fields.temperature) : atual.temperature,
      maxMessages: fields.maxMessages !== undefined ? Number(fields.maxMessages) : atual.maxMessages,
      queueId: fields.queueId !== undefined ? Number(fields.queueId) || null : atual.queueId,
      provider: (atual as any).provider,
      model: (atual as any).model,
      aiUsageMode: (atual as any).aiUsageMode,
      knowledgeBase: (atual as any).knowledgeBase || [],
      config: mergedConfig
    } as any
  });
  return { promptId, name: updated?.name || atual.name, updatedFields: Object.keys(fields) };
};

const SOCIAL_PUBLISH_MODES = ["now", "schedule", "draft"];
const SOCIAL_FORMATS = ["post", "story", "reel", "carousel"];

const validateCreateSocialPost = async (
  companyId: number,
  payload: Record<string, any>
): Promise<string> => {
  const content = String(payload?.content || "").trim();
  const mediaUrls = Array.isArray(payload?.mediaUrls)
    ? payload.mediaUrls.filter((url: any) => /^https?:\/\//i.test(String(url)))
    : [];
  if (!content && !mediaUrls.length) {
    throw new AppError("Escreva a legenda ou informe ao menos uma mídia em mediaUrls.", 400);
  }
  const publishMode = SOCIAL_PUBLISH_MODES.includes(String(payload?.publishMode))
    ? String(payload.publishMode)
    : "now";
  const accountIds = Array.isArray(payload?.accountIds)
    ? payload.accountIds.map((id: any) => String(id)).filter(Boolean)
    : [];
  if (publishMode !== "draft" && !accountIds.length) {
    throw new AppError("Informe accountIds (use get_social_accounts) ou salve como rascunho.", 400);
  }
  if (publishMode === "schedule") {
    const when = new Date(String(payload?.scheduledFor || ""));
    if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
      throw new AppError("scheduledFor precisa ser uma data futura (ISO 8601).", 400);
    }
  }
  if (publishMode !== "draft") {
    const { getEnabledHubSetting } = await import("../ChannelHubService/GetEnabledHubSetting");
    const { listAccounts } = await import("../ChannelHubService/ZernioService");
    const setting = await getEnabledHubSetting(companyId);
    const accounts = (await listAccounts(setting)) as any[];
    const ids = new Set(accounts.map(account => String(account._id || account.id || "")));
    const faltando = accountIds.filter((id: string) => !ids.has(id));
    if (faltando.length) {
      throw new AppError("Alguma conta informada não está conectada nesta empresa.", 404);
    }
  }
  const preview = content.length > 70 ? `${content.slice(0, 70)}...` : content;
  const modo = publishMode === "now" ? "publicar agora" : publishMode === "schedule" ? "agendar" : "salvar rascunho";
  return `Post nas redes (${modo}, ${accountIds.length} conta(s), ${mediaUrls.length} mídia(s)): "${preview || "só mídia"}"`;
};

const executeCreateSocialPost = async (
  action: CompanyActionContext
): Promise<Record<string, any>> => {
  const { companyId, userId } = action;
  const payload = action.payload || {};
  const content = String(payload.content || "").trim();
  const publishMode = SOCIAL_PUBLISH_MODES.includes(String(payload.publishMode))
    ? String(payload.publishMode)
    : "now";
  const format = SOCIAL_FORMATS.includes(String(payload.contentFormat))
    ? String(payload.contentFormat)
    : "post";
  const mediaUrls: string[] = Array.isArray(payload.mediaUrls)
    ? payload.mediaUrls.map((url: any) => String(url)).filter((url: string) => /^https?:\/\//i.test(url))
    : [];

  if (publishMode === "draft") {
    const draft = await SocialPost.create({
      companyId,
      userId,
      content,
      mediaItems: mediaUrls.map(url => ({ url, type: "image", name: url.split("/").pop() || "midia" })),
      targets: [],
      status: "draft",
      contentFormat: format,
      scheduledFor: payload.scheduledFor ? new Date(String(payload.scheduledFor)) : null,
      timezone: payload.timezone || null,
      aiGenerated: true
    } as any);
    return { postId: draft.id, status: "draft" };
  }

  const { getEnabledHubSetting } = await import("../ChannelHubService/GetEnabledHubSetting");
  const { listAccounts } = await import("../ChannelHubService/ZernioService");
  const { POST_PLATFORMS, createPost, uploadMedia } = await import(
    "../ChannelHubService/ZernioPostService"
  );
  const { resolveLocalAttachmentPath } = await import("./AiCopilotAttachmentService");
  const fs = await import("fs");
  const path = await import("path");

  const setting = await getEnabledHubSetting(companyId);
  const accounts = ((await listAccounts(setting)) as any[]).map(account => ({
    id: String(account._id || account.id || ""),
    platform: String(account.platform || "").toLowerCase(),
    username: account.username || account.name || ""
  }));
  const wanted = new Set(
    (Array.isArray(payload.accountIds) ? payload.accountIds : []).map((id: any) => String(id))
  );
  const targets = accounts
    .filter(account => wanted.has(account.id))
    .filter(account => (POST_PLATFORMS as readonly string[]).includes(account.platform))
    .map(account => ({
      platform: account.platform,
      accountId: account.id,
      username: account.username,
      status: "pending" as const,
      externalId: null,
      error: null
    }));
  if (!targets.length) {
    throw new AppError("Nenhuma das contas informadas aceita publicação.", 400);
  }

  // Anexo do Copiloto (disco local) sobe para o storage do hub, que é de onde
  // as redes buscam a mídia; URL externa vai como está.
  const mediaItems: Array<{ url: string; type: string; name: string; size?: number }> = [];
  for (const url of mediaUrls) {
    const localPath = resolveLocalAttachmentPath(companyId, url);
    if (localPath) {
      const buffer = fs.readFileSync(localPath);
      const ext = path.extname(localPath).toLowerCase().replace(".", "") || "jpg";
      const mimetype = ["mp4", "mov"].includes(ext) ? `video/${ext}` : `image/${ext === "jpg" ? "jpeg" : ext}`;
      // eslint-disable-next-line no-await-in-loop
      const uploaded = await uploadMedia(setting, {
        buffer,
        originalname: path.basename(localPath),
        mimetype,
        size: buffer.length
      });
      mediaItems.push(uploaded);
    } else {
      mediaItems.push({ url, type: "image", name: url.split("/").pop() || "midia" });
    }
  }

  const scheduledFor = publishMode === "schedule" ? String(payload.scheduledFor) : null;
  const post = await SocialPost.create({
    companyId,
    userId,
    content,
    mediaItems,
    targets,
    status: publishMode === "now" ? "publishing" : "scheduled",
    contentFormat: format,
    scheduledFor: scheduledFor ? new Date(scheduledFor) : null,
    timezone: payload.timezone || null,
    aiGenerated: true
  } as any);

  try {
    const result = await createPost(setting, {
      content,
      targets: targets.map(target => ({ platform: target.platform, accountId: target.accountId })),
      mediaUrls: mediaItems.map(item => item.url),
      format: format as any,
      scheduledFor,
      timezone: payload.timezone || null,
      publishNow: publishMode === "now"
    } as any);
    await post.update({ zernioPostId: result.postId, errorMessage: null } as any);
    return {
      postId: post.id,
      zernioPostId: result.postId,
      status: post.status,
      accounts: targets.map(target => `${target.platform}:${target.username}`)
    };
  } catch (err: any) {
    await post.update({
      status: "failed",
      errorMessage: err?.message || "Falha ao enviar a publicação."
    } as any);
    throw err;
  }
};

export interface ApproveOverrides {
  whatsappId?: number | string | null;
  scheduledAt?: string | null;
}

const CAMPAIGN_ACTION_TYPES: CopilotActionType[] = [
  "create_campaign_draft",
  "create_campaign_from_stage"
];

const executeCompanyAction = async (
  action: CompanyActionContext,
  approverProfile?: string
): Promise<Record<string, any>> => {
  let result: Record<string, any>;
  const type = action.type as CopilotActionType;

  if (LEAD_ACTION_TYPES.includes(type)) {
    result = await executeLeadAction(action);
  } else if (type === "create_lead") {
    result = await executeCreateLead(action);
  } else if (type === "create_task") {
    result = await executeCreateTask(action);
  } else if (type === "assign_ticket") {
    result = await executeAssignTicket(action);
  } else if (type === "create_campaign_draft") {
    result = await executeCreateCampaignDraft(action);
  } else if (type === "create_tag") {
    result = await executeCreateTag(action);
  } else if (type === "create_pipeline") {
    result = await executeCreatePipeline(action);
  } else if (type === "create_automation") {
    result = await executeCreateAutomation(action);
  } else if (type === "create_campaign_from_stage") {
    result = await executeCreateCampaignFromStage(action);
  } else if (type === "create_routine") {
    result = await executeCreateRoutine(action);
  } else if (type === "add_mcp_server") {
    result = await executeAddMcpServer(action, approverProfile);
  } else if (type === "send_whatsapp_message") {
    result = await executeSendWhatsAppMessage(action);
  } else if (type === "update_lead") {
    result = await executeUpdateLead(action);
  } else if (type === "create_appointment") {
    result = await executeCreateAppointment(action);
  } else if (type === "send_email") {
    result = await executeSendEmail(action);
  } else if (type === "send_internal_chat_message") {
    result = await executeSendInternalChatMessage(action);
  } else if (type === "create_recovery_campaign") {
    result = await executeCreateRecoveryCampaign(action);
  } else if (type === "create_ai_agent") {
    result = await executeCreateAiAgent(action);
  } else if (type === "update_ai_agent") {
    result = await executeUpdateAiAgent(action);
  } else if (type === "create_social_post") {
    result = await executeCreateSocialPost(action);
  } else if (type === "create_invoice") {
    result = await executeCreateInvoice(action);
  } else if (type === "update_invoice_status") {
    result = await executeUpdateInvoiceStatus(action);
  } else if (type === "send_invoice_charge") {
    result = await executeSendInvoiceCharge(action);
  } else if (type === "create_finance_transaction") {
    result = await executeCreateFinanceTransaction(action);
  } else if (type === "create_finance_category") {
    result = await executeCreateFinanceCategory(action);
  } else if (type === "create_finance_goal") {
    result = await executeCreateFinanceGoal(action);
  } else if (type === "create_finance_debt") {
    result = await executeCreateFinanceDebt(action);
  } else {
    throw new AppError("Tipo de ação não suportado.", 400);
  }

  return result;
};

// MCP calls already carry an explicit scoped grant; reuse the same validation and domain executors.
export const executeAuthorizedCompanyAction = async (
  companyId: number,
  userId: number,
  type: CopilotActionType,
  payload: Record<string, any>
): Promise<Record<string, any>> => {
  const actor = await User.findOne({
    where: { id: userId, companyId },
    attributes: ["id", "profile"],
  });
  if (!actor || !["admin", "super"].includes(actor.profile))
    throw new AppError("Administrador não encontrado nesta empresa.", 403);
  await validateCompanyAction(companyId, userId, type, payload);
  return executeCompanyAction({ companyId, userId, type, payload }, "admin");
};

export const approveAction = async (
  companyId: number,
  userId: number,
  actionId: number,
  approverProfile?: string,
  overrides?: ApproveOverrides
): Promise<AiCopilotAction> => {
  const action = await AiCopilotAction.findOne({
    where: { id: actionId, companyId }
  });
  if (!action) throw new AppError("Ação não encontrada.", 404);
  if (action.status !== "pending") {
    throw new AppError("Esta ação já foi resolvida.", 400);
  }

  // Card interativo de campanha: conexão + agendamento escolhidos pelo usuário
  // no momento da confirmação sobrescrevem o payload proposto pela IA.
  if (
    overrides &&
    CAMPAIGN_ACTION_TYPES.includes(action.type as CopilotActionType)
  ) {
    const merged: Record<string, any> = { ...(action.payload || {}) };

    if (overrides.whatsappId !== undefined && overrides.whatsappId !== null && overrides.whatsappId !== "") {
      const whatsappId = parseInt(String(overrides.whatsappId), 10);
      if (!whatsappId) throw new AppError("Conexão inválida.", 400);
      const whatsapp = await Whatsapp.findOne({
        where: { id: whatsappId, companyId }
      });
      if (!whatsapp) {
        throw new AppError("Conexão de WhatsApp não encontrada nesta empresa.", 404);
      }
      merged.whatsappId = whatsappId;
    }

    if (overrides.scheduledAt !== undefined) {
      merged.scheduledAt = overrides.scheduledAt || null;
    }

    await action.update({ payload: merged } as any);
  }

  // Integração MCP: só admin aprova — erro propaga e a ação continua pendente
  // para outro administrador aprovar.
  if (
    action.type === "add_mcp_server" &&
    approverProfile !== "admin" &&
    approverProfile !== "super"
  ) {
    throw new AppError(
      "Conectar integrações MCP exige aprovação de um administrador.",
      403
    );
  }

  try {
    const result = await executeCompanyAction(action, approverProfile);

    await action.update({
      status: "executed",
      result,
      resolvedAt: new Date()
    } as any);
    logger.info(
      `[AiCopilotAction] Ação ${action.id} (${action.type}) aprovada por user ${userId} e executada (company ${companyId})`
    );
  } catch (err: any) {
    await action.update({
      status: "failed",
      result: { error: err?.message || "erro desconhecido" },
      resolvedAt: new Date()
    } as any);
    logger.error(
      `[AiCopilotAction] Falha ao executar ação ${action.id} (company ${companyId}): ${err?.message}`
    );
  }

  return action;
};

export const rejectAction = async (
  companyId: number,
  actionId: number
): Promise<AiCopilotAction> => {
  const action = await AiCopilotAction.findOne({
    where: { id: actionId, companyId }
  });
  if (!action) throw new AppError("Ação não encontrada.", 404);
  if (action.status !== "pending") {
    throw new AppError("Esta ação já foi resolvida.", 400);
  }

  await action.update({ status: "rejected", resolvedAt: new Date() } as any);
  return action;
};

export const listConversationActions = async (
  companyId: number,
  conversationId: number
): Promise<AiCopilotAction[]> =>
  AiCopilotAction.findAll({
    where: { companyId, conversationId },
    attributes: ["id", "type", "summary", "status", "result", "createdAt", "resolvedAt"],
    order: [["id", "ASC"]],
    limit: 100
  });
