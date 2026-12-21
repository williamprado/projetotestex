import crypto from "crypto";
import AiCopilotWebhook from "../../models/AiCopilotWebhook";
import AiCopilotWebhookDelivery from "../../models/AiCopilotWebhookDelivery";
import AiCopilotConversation from "../../models/AiCopilotConversation";
import Setting from "../../models/Setting";
import Company from "../../models/Company";
import Plan from "../../models/Plan";
import { Op } from "sequelize";
import AiCopilotChatService from "./AiCopilotChatService";
import { listConversationActions, AUTOMATION_SAFE_TYPES } from "./AiCopilotActionService";
import { isRetryableProviderError } from "../AIProviderService/AIProviderService";
import logger from "../../utils/logger";

// Webhook de entrada do Copiloto: um sistema externo (site, formulário, ERP)
// posta dados numa URL pública desta empresa e o Copiloto executa as
// instruções cadastradas com esses dados.
//
// A URL usa a mesma base do gatilho HTTP do Construtor de Fluxo: BACKEND_URL
// da instalação (cada white label sobe com a própria). O superadmin pode
// sobrescrever com a chave "publicApiUrl" do Whitelabel quando a API fica
// atrás de um domínio diferente do configurado no contêiner.

export const MAX_PAYLOAD_BYTES = 64 * 1024;
// Lançamento manda rajada: o limite só barra loop de formulário, e a fila
// absorve o resto.
const RATE_LIMIT_PER_MINUTE = 120;
const MAX_DELIVERIES_KEPT = 200;
// Mesma requisição repetida (retry do site, duplo clique) dentro desta
// janela não gera segundo lead nem segunda mensagem.
const DUPLICATE_WINDOW_MS = 5 * 60 * 1000;
export const MAX_ATTEMPTS = 3;

export const DEFAULT_WEBHOOK_ACTIONS: string[] = [
  "create_lead",
  "update_lead",
  "move_lead",
  "add_lead_note",
  "create_task",
  "send_whatsapp_message",
  "create_appointment",
  "send_email",
  "send_internal_chat_message"
];

export const generateWebhookToken = (): string =>
  `cw_${crypto.randomBytes(24).toString("base64url")}`;

export const generateWebhookSecret = (): string =>
  crypto.randomBytes(18).toString("base64url");

export const resolvePublicApiUrl = async (): Promise<string> => {
  const setting = await Setting.findOne({
    where: { companyId: 1, key: "publicApiUrl" },
    attributes: ["value"]
  }).catch(() => null);
  const custom = String(setting?.value || "").trim();
  const base = custom || String(process.env.BACKEND_URL || "").trim();
  return base.replace(/\/+$/, "");
};

export const buildWebhookUrl = async (token: string): Promise<string> => {
  const base = await resolvePublicApiUrl();
  return `${base}/public/copilot-webhook/${token}`;
};

export const sanitizeAllowedActions = (values: any): string[] => {
  const list = Array.isArray(values) ? values.map(item => String(item)) : [];
  return list.filter(
    (item, index) =>
      (AUTOMATION_SAFE_TYPES as string[]).includes(item) && list.indexOf(item) === index
  );
};

// Limite de frequência em memória por token. Simples de propósito: protege
// de um formulário em loop, não substitui um WAF.
const rateWindows = new Map<string, number[]>();
export const isRateLimited = (token: string): boolean => {
  const now = Date.now();
  const recent = (rateWindows.get(token) || []).filter(ts => now - ts < 60 * 1000);
  if (recent.length >= RATE_LIMIT_PER_MINUTE) {
    rateWindows.set(token, recent);
    return true;
  }
  recent.push(now);
  rateWindows.set(token, recent);
  return false;
};

const ensureWebhookConversation = async (
  webhook: AiCopilotWebhook
): Promise<AiCopilotConversation> => {
  if (webhook.conversationId) {
    const existing = await AiCopilotConversation.findOne({
      where: { id: webhook.conversationId, companyId: webhook.companyId }
    });
    if (existing) return existing;
  }
  const conversation = await AiCopilotConversation.create({
    companyId: webhook.companyId,
    userId: webhook.userId,
    title: `Webhook: ${webhook.name}`.slice(0, 60)
  } as any);
  await webhook.update({ conversationId: conversation.id } as any);
  return conversation;
};

const truncateJson = (payload: Record<string, any>): string => {
  const text = JSON.stringify(payload, null, 2);
  return text.length > MAX_PAYLOAD_BYTES ? `${text.slice(0, MAX_PAYLOAD_BYTES)}\n...(truncado)` : text;
};

const buildWebhookMessage = (webhook: AiCopilotWebhook, payload: Record<string, any>): string =>
  [
    `WEBHOOK RECEBIDO: "${webhook.name}"`,
    "",
    "INSTRUÇÕES DO GESTOR PARA ESTA ENTRADA:",
    webhook.instructions.trim(),
    "",
    "DADOS RECEBIDOS (JSON):",
    truncateJson(payload),
    "",
    "Execute as instruções com estes dados agora e responda com o resumo do que foi feito."
  ].join("\n");

const companyCanRun = async (companyId: number): Promise<boolean> => {
  const company = await Company.findByPk(companyId, {
    attributes: ["id", "status"],
    include: [{ model: Plan, as: "plan", attributes: ["id", "useCopiloto"] }]
  }).catch(() => null);
  return Boolean(company?.status && (company as any)?.plan?.useCopiloto);
};

const pruneDeliveries = async (webhook: AiCopilotWebhook): Promise<void> => {
  const excess = await AiCopilotWebhookDelivery.findAll({
    where: { webhookId: webhook.id },
    attributes: ["id"],
    order: [["id", "DESC"]],
    offset: MAX_DELIVERIES_KEPT,
    limit: 500
  }).catch(() => []);
  if (excess.length) {
    await AiCopilotWebhookDelivery.destroy({
      where: { id: excess.map(item => item.id) }
    }).catch(() => undefined);
  }
};

// Processa uma entrega. Quem chama decide se espera (teste pela tela) ou
// dispara e responde 202 (rota pública: o site não pode ficar pendurado os
// segundos que a IA leva).
// Entregas do mesmo webhook rodam uma de cada vez: todas usam a mesma
// conversa, e duas ao mesmo tempo embaralhariam o histórico que o modelo lê.
// Webhooks diferentes (e empresas diferentes) seguem em paralelo.
const webhookLocks = new Map<number, Promise<unknown>>();
const withWebhookLock = async <T>(webhookId: number, fn: () => Promise<T>): Promise<T> => {
  const previous = webhookLocks.get(webhookId) || Promise.resolve();
  const run = previous.catch(() => undefined).then(fn);
  webhookLocks.set(webhookId, run);
  try {
    return await run;
  } finally {
    if (webhookLocks.get(webhookId) === run) webhookLocks.delete(webhookId);
  }
};

export interface ProcessResult {
  delivery: AiCopilotWebhookDelivery;
  retryable: boolean;
}

export const processWebhookDelivery = async (
  webhook: AiCopilotWebhook,
  delivery: AiCopilotWebhookDelivery
): Promise<ProcessResult> =>
  withWebhookLock(webhook.id, () => processWebhookDeliveryNow(webhook, delivery));

const processWebhookDeliveryNow = async (
  webhook: AiCopilotWebhook,
  delivery: AiCopilotWebhookDelivery
): Promise<ProcessResult> => {
  const startedAt = Date.now();
  let retryable = false;
  await delivery.reload().catch(() => undefined);
  if (delivery.status === "success") {
    return { delivery, retryable: false };
  }
  await delivery
    .update({ status: "processing", attempts: Number(delivery.attempts || 0) + 1 } as any)
    .catch(() => undefined);
  try {
    if (!(await companyCanRun(webhook.companyId))) {
      throw new Error("Empresa inativa ou sem o módulo Copiloto no plano.");
    }

    const conversation = await ensureWebhookConversation(webhook);
    const result = await AiCopilotChatService({
      companyId: webhook.companyId,
      userId: webhook.userId,
      conversationId: conversation.id,
      message: buildWebhookMessage(webhook, delivery.payload || {}),
      automation: {
        label: webhook.name,
        allowedActionTypes: sanitizeAllowedActions(webhook.allowedActionTypes),
        defaultWhatsappId: webhook.whatsappId || null
      }
    });

    // Ações desta entrega: as criadas desde o início do processamento.
    const actions = (await listConversationActions(webhook.companyId, conversation.id).catch(() => []))
      .filter(action => new Date(action.createdAt).getTime() >= startedAt - 1000)
      .map(action => ({
        id: action.id,
        type: action.type,
        summary: action.summary,
        status: action.status,
        result: action.result || null
      }));

    await delivery.update({
      status: "success",
      reply: result.reply,
      actions,
      durationMs: Date.now() - startedAt
    } as any);
    await webhook.update({ lastStatus: "success" } as any);
    logger.info(
      `[AiCopilotWebhook] entrega ${delivery.id} processada companyId=${webhook.companyId} webhookId=${webhook.id} acoes=${actions.length}`
    );
  } catch (err: any) {
    const message = err?.message || "erro desconhecido";
    // Só vale repetir quando o problema foi do provedor de IA (cota, 5xx,
    // timeout). Erro de regra (empresa inativa, instrução impossível) repete
    // o mesmo resultado e só gasta crédito.
    retryable =
      isRetryableProviderError(err) ||
      /ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|timeout/i.test(message);
    const attempts = Number(delivery.attempts || 1);
    const willRetry = retryable && attempts < MAX_ATTEMPTS;
    await delivery
      .update({
        status: willRetry ? "retrying" : "error",
        error: `${message}${willRetry ? ` (tentativa ${attempts}/${MAX_ATTEMPTS}, vai repetir)` : ""}`.slice(0, 2000),
        durationMs: Date.now() - startedAt
      } as any)
      .catch(() => undefined);
    await webhook.update({ lastStatus: `error: ${message}`.slice(0, 250) } as any).catch(() => undefined);
    logger.error(
      `[AiCopilotWebhook] falha na entrega ${delivery.id} companyId=${webhook.companyId} webhookId=${webhook.id} tentativa=${attempts} retry=${willRetry}: ${message}`
    );
    retryable = willRetry;
  }

  pruneDeliveries(webhook).catch(() => undefined);
  return { delivery, retryable };
};

// Entrega idêntica recebida há pouco (retry do remetente, duplo envio do
// formulário): devolve a existente em vez de processar de novo.
export const findRecentDuplicate = async (
  webhook: AiCopilotWebhook,
  payload: Record<string, any>
): Promise<AiCopilotWebhookDelivery | null> => {
  const since = new Date(Date.now() - DUPLICATE_WINDOW_MS);
  const candidates = await AiCopilotWebhookDelivery.findAll({
    where: { webhookId: webhook.id, createdAt: { [Op.gte]: since } },
    order: [["id", "DESC"]],
    limit: 50
  }).catch(() => []);
  const alvo = JSON.stringify(payload);
  return candidates.find(item => JSON.stringify(item.payload || {}) === alvo) || null;
};

export const registerWebhookDelivery = async (
  webhook: AiCopilotWebhook,
  payload: Record<string, any>,
  source: string
): Promise<AiCopilotWebhookDelivery> => {
  const delivery = await AiCopilotWebhookDelivery.create({
    companyId: webhook.companyId,
    webhookId: webhook.id,
    payload,
    status: "processing",
    source
  } as any);
  await webhook.update({
    lastReceivedAt: new Date(),
    receivedCount: Number(webhook.receivedCount || 0) + 1
  } as any);
  return delivery;
};

// Fila (Bull/Redis): a rota pública responde 202 na hora e o processamento
// roda nos workers com repetição em falha de provedor. Sem Redis, cai para o
// processamento em segundo plano no próprio processo, como antes.
export const enqueueWebhookDelivery = async (
  webhook: AiCopilotWebhook,
  delivery: AiCopilotWebhookDelivery
): Promise<"queued" | "inline"> => {
  try {
    const { copilotWebhookQueue } = await import("../../queues");
    await copilotWebhookQueue.add(
      "ProcessDelivery",
      { deliveryId: delivery.id, webhookId: webhook.id, companyId: webhook.companyId },
      {
        attempts: MAX_ATTEMPTS,
        backoff: { type: "exponential", delay: 20000 },
        removeOnComplete: 500,
        removeOnFail: 500
      }
    );
    return "queued";
  } catch (err: any) {
    logger.warn(
      `[AiCopilotWebhook] fila indisponível (${err?.message}); processando entrega ${delivery.id} em segundo plano`
    );
    processWebhookDelivery(webhook, delivery).catch(inner =>
      logger.error(`[AiCopilotWebhook] erro inesperado na entrega ${delivery.id}: ${inner?.message}`)
    );
    return "inline";
  }
};

// Processador da fila. Lança erro só quando a entrega merece nova tentativa,
// para o Bull aplicar o backoff; erro de regra encerra a entrega como "error".
export const handleCopilotWebhookJob = async (job: {
  data: { deliveryId: number; webhookId: number; companyId: number };
}): Promise<void> => {
  const { deliveryId, webhookId, companyId } = job.data || ({} as any);
  const [webhook, delivery] = await Promise.all([
    AiCopilotWebhook.findOne({ where: { id: webhookId, companyId } }),
    AiCopilotWebhookDelivery.findOne({ where: { id: deliveryId, companyId } })
  ]);
  if (!webhook || !delivery) {
    logger.warn(`[AiCopilotWebhook] job ignorado: entrega ${deliveryId} ou webhook ${webhookId} não existe mais`);
    return;
  }
  const result = await processWebhookDelivery(webhook, delivery);
  if (result.retryable) {
    throw new Error(result.delivery.error || "falha temporária no processamento do webhook");
  }
};
