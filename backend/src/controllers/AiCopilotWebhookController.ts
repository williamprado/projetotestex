import { Request, Response } from "express";
import * as Yup from "yup";
import AppError from "../errors/AppError";
import AiCopilotWebhook from "../models/AiCopilotWebhook";
import AiCopilotWebhookDelivery from "../models/AiCopilotWebhookDelivery";
import Whatsapp from "../models/Whatsapp";
import { AUTOMATION_SAFE_TYPES } from "../services/AiCopilotService/AiCopilotActionService";
import {
  DEFAULT_WEBHOOK_ACTIONS,
  MAX_PAYLOAD_BYTES,
  buildWebhookUrl,
  enqueueWebhookDelivery,
  findRecentDuplicate,
  generateWebhookSecret,
  generateWebhookToken,
  isRateLimited,
  processWebhookDelivery,
  registerWebhookDelivery,
  sanitizeAllowedActions
} from "../services/AiCopilotService/AiCopilotWebhookService";
import logger from "../utils/logger";

const MAX_WEBHOOKS_PER_COMPANY = 20;

const ensureAdmin = (req: Request) => {
  const profile = String(req.user?.profile || "");
  if (profile !== "admin" && profile !== "super") {
    throw new AppError("Somente administradores gerenciam webhooks do Copiloto.", 403);
  }
};

const webhookSchema = Yup.object().shape({
  name: Yup.string().trim().min(2).max(100).required("Informe o nome do webhook."),
  instructions: Yup.string().trim().min(10).max(6000).required("Escreva as instruções."),
  allowedActionTypes: Yup.array().of(Yup.string()).nullable(),
  whatsappId: Yup.number().nullable(),
  secret: Yup.string().nullable().max(120),
  active: Yup.boolean()
});

const serialize = async (webhook: AiCopilotWebhook) => ({
  id: webhook.id,
  name: webhook.name,
  instructions: webhook.instructions,
  allowedActionTypes: sanitizeAllowedActions(webhook.allowedActionTypes),
  whatsappId: webhook.whatsappId,
  active: webhook.active,
  token: webhook.token,
  url: await buildWebhookUrl(webhook.token),
  secret: webhook.secret || null,
  lastReceivedAt: webhook.lastReceivedAt,
  lastStatus: webhook.lastStatus,
  receivedCount: webhook.receivedCount,
  createdAt: webhook.createdAt
});

const findOrFail = async (webhookId: number, companyId: number): Promise<AiCopilotWebhook> => {
  const webhook = await AiCopilotWebhook.findOne({ where: { id: webhookId, companyId } });
  if (!webhook) throw new AppError("Webhook não encontrado.", 404);
  return webhook;
};

const validateWhatsapp = async (companyId: number, whatsappId?: number | null) => {
  if (!whatsappId) return null;
  const whatsapp = await Whatsapp.findOne({ where: { id: whatsappId, companyId }, attributes: ["id"] });
  if (!whatsapp) throw new AppError("Conexão não encontrada nesta empresa.", 404);
  return whatsapp.id;
};

export const options = async (req: Request, res: Response): Promise<Response> =>
  res.json({
    actionTypes: AUTOMATION_SAFE_TYPES,
    defaultActionTypes: DEFAULT_WEBHOOK_ACTIONS
  });

export const index = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const webhooks = await AiCopilotWebhook.findAll({ where: { companyId }, order: [["id", "ASC"]] });
  return res.json(await Promise.all(webhooks.map(serialize)));
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId, id: userId } = req.user;

  const count = await AiCopilotWebhook.count({ where: { companyId } });
  if (count >= MAX_WEBHOOKS_PER_COMPANY) {
    throw new AppError(`Limite de ${MAX_WEBHOOKS_PER_COMPANY} webhooks por empresa.`, 400);
  }

  const payload = await webhookSchema.validate(req.body, { abortEarly: false, stripUnknown: true });
  const whatsappId = await validateWhatsapp(companyId, payload.whatsappId);

  const webhook = await AiCopilotWebhook.create({
    companyId,
    userId: Number(userId),
    name: payload.name,
    instructions: payload.instructions,
    allowedActionTypes: sanitizeAllowedActions(
      payload.allowedActionTypes === undefined || payload.allowedActionTypes === null
        ? DEFAULT_WEBHOOK_ACTIONS
        : payload.allowedActionTypes
    ),
    whatsappId,
    secret: payload.secret ? String(payload.secret).trim() : null,
    token: generateWebhookToken(),
    active: payload.active !== false
  } as any);

  return res.status(201).json(await serialize(webhook));
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const webhook = await findOrFail(parseInt(req.params.webhookId, 10), companyId);

  const payload = await webhookSchema.validate(req.body, { abortEarly: false, stripUnknown: true });
  const whatsappId = await validateWhatsapp(companyId, payload.whatsappId);

  await webhook.update({
    name: payload.name,
    instructions: payload.instructions,
    allowedActionTypes: sanitizeAllowedActions(
      payload.allowedActionTypes === undefined || payload.allowedActionTypes === null
        ? webhook.allowedActionTypes
        : payload.allowedActionTypes
    ),
    whatsappId,
    secret: payload.secret === undefined ? webhook.secret : payload.secret ? String(payload.secret).trim() : null,
    active: payload.active === undefined ? webhook.active : Boolean(payload.active)
  } as any);

  return res.json(await serialize(webhook));
};

export const toggle = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const webhook = await findOrFail(parseInt(req.params.webhookId, 10), companyId);
  await webhook.update({ active: !webhook.active } as any);
  return res.json(await serialize(webhook));
};

// Gera token novo: a URL antiga para de funcionar na hora.
export const rotate = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const webhook = await findOrFail(parseInt(req.params.webhookId, 10), companyId);
  await webhook.update({ token: generateWebhookToken() } as any);
  return res.json(await serialize(webhook));
};

export const generateSecret = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const webhook = await findOrFail(parseInt(req.params.webhookId, 10), companyId);
  await webhook.update({ secret: generateWebhookSecret() } as any);
  return res.json(await serialize(webhook));
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const webhook = await findOrFail(parseInt(req.params.webhookId, 10), companyId);
  await webhook.destroy();
  return res.json({ ok: true });
};

export const deliveries = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const webhook = await findOrFail(parseInt(req.params.webhookId, 10), companyId);
  const items = await AiCopilotWebhookDelivery.findAll({
    where: { webhookId: webhook.id, companyId },
    order: [["id", "DESC"]],
    limit: 50
  });
  return res.json(
    items.map(item => ({
      id: item.id,
      status: item.status,
      payload: item.payload,
      reply: item.reply,
      actions: item.actions || [],
      error: item.error,
      source: item.source,
      durationMs: item.durationMs,
      attempts: item.attempts,
      createdAt: item.createdAt
    }))
  );
};

// Teste pela tela: processa um payload de exemplo e ESPERA o resultado, para
// o gestor ver na hora o que a IA fez com as instruções.
export const test = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const webhook = await findOrFail(parseInt(req.params.webhookId, 10), companyId);

  const payload =
    req.body?.payload && typeof req.body.payload === "object"
      ? req.body.payload
      : {
          nome: "Teste do Copiloto",
          email: "teste@exemplo.com",
          telefone: "5511999999999",
          origem: "teste manual"
        };

  const delivery = await registerWebhookDelivery(webhook, payload, "teste");
  const { delivery: done } = await processWebhookDelivery(webhook, delivery);
  return res.json({
    id: done.id,
    status: done.status,
    reply: done.reply,
    actions: done.actions || [],
    error: done.error,
    durationMs: done.durationMs
  });
};

// Rota pública: token na URL identifica empresa e webhook. Responde 202 e
// processa em segundo plano, porque a IA leva segundos e o sistema que posta
// (formulário do site, Zapier, ERP) não pode esperar.
export const receive = async (req: Request, res: Response): Promise<Response> => {
  const token = String(req.params.token || "").trim();
  if (!token || token.length < 10) {
    return res.status(404).json({ error: "Webhook não encontrado." });
  }

  const webhook = await AiCopilotWebhook.findOne({ where: { token } });
  if (!webhook) {
    return res.status(404).json({ error: "Webhook não encontrado." });
  }
  if (!webhook.active) {
    return res.status(409).json({ error: "Webhook desativado." });
  }

  if (webhook.secret) {
    const provided =
      String(req.headers["x-webhook-secret"] || "") ||
      String((req.query as any)?.secret || "") ||
      String((req.body as any)?.secret || "");
    if (provided !== webhook.secret) {
      logger.warn(`[AiCopilotWebhook] segredo inválido webhookId=${webhook.id}`);
      return res.status(401).json({ error: "Segredo inválido." });
    }
  }

  if (isRateLimited(token)) {
    return res.status(429).json({ error: "Muitas requisições. Tente em instantes." });
  }

  const body = req.body && typeof req.body === "object" ? req.body : { raw: String(req.body || "") };
  const query = { ...(req.query as Record<string, any>) };
  delete query.secret;
  const payload: Record<string, any> = { ...query, ...body };
  delete payload.secret;

  if (JSON.stringify(payload).length > MAX_PAYLOAD_BYTES) {
    return res.status(413).json({ error: "Payload acima de 64 KB." });
  }
  if (!Object.keys(payload).length) {
    return res.status(400).json({ error: "Envie os dados no corpo (JSON ou formulário) ou na query." });
  }

  const duplicate = await findRecentDuplicate(webhook, payload);
  if (duplicate) {
    logger.info(
      `[AiCopilotWebhook] entrega duplicada ignorada webhookId=${webhook.id} original=${duplicate.id}`
    );
    return res.status(202).json({ ok: true, deliveryId: duplicate.id, duplicate: true });
  }

  const delivery = await registerWebhookDelivery(webhook, payload, req.method);
  const mode = await enqueueWebhookDelivery(webhook, delivery);

  return res.status(202).json({ ok: true, deliveryId: delivery.id, mode });
};
