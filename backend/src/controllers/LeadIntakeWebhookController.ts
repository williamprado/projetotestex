import { Request, Response } from "express";
import * as Yup from "yup";
import AppError from "../errors/AppError";
import LeadIntakeWebhook from "../models/LeadIntakeWebhook";
import LeadIntakeDelivery from "../models/LeadIntakeDelivery";
import Pipeline from "../models/Pipeline";
import PipelineStage from "../models/PipelineStage";
import Tag from "../models/Tag";
import { isRateLimited } from "../services/AiCopilotService/AiCopilotWebhookService";
import {
  LEAD_FIELDS,
  MAX_PAYLOAD_BYTES,
  buildLeadIntakeUrl,
  detectFields,
  findRecentDuplicate,
  generateLeadIntakeSecret,
  generateLeadIntakeToken,
  processLeadIntake,
  sanitizeFieldMap
} from "../services/LeadIntakeService/LeadIntakeService";
import logger from "../utils/logger";

// Webhook de cadastro de lead sem IA: CRUD para a tela do Kanban e a rota
// pública que recebe os dados. Ver LeadIntakeService.

const MAX_WEBHOOKS_PER_COMPANY = 30;

const ensureAdmin = (req: Request) => {
  const profile = String(req.user?.profile || "");
  if (profile !== "admin" && profile !== "super") {
    throw new AppError("Somente administradores gerenciam webhooks de leads.", 403);
  }
};

const webhookSchema = Yup.object().shape({
  name: Yup.string().trim().min(2).max(100).required("Informe o nome do webhook."),
  stageId: Yup.number().required("Escolha a etapa do funil."),
  fieldMap: Yup.object().nullable(),
  defaultSource: Yup.string().nullable().max(80),
  tagId: Yup.number().nullable(),
  secret: Yup.string().nullable().max(120),
  active: Yup.boolean()
});

const serialize = async (webhook: LeadIntakeWebhook) => ({
  id: webhook.id,
  name: webhook.name,
  pipelineId: webhook.pipelineId,
  pipelineName: webhook.pipeline?.name || null,
  stageId: webhook.stageId,
  stageName: webhook.stage?.name || null,
  fieldMap: webhook.fieldMap || {},
  defaultSource: webhook.defaultSource || "",
  tagId: webhook.tagId,
  active: webhook.active,
  token: webhook.token,
  url: await buildLeadIntakeUrl(webhook.token),
  secret: webhook.secret || null,
  lastReceivedAt: webhook.lastReceivedAt,
  lastStatus: webhook.lastStatus,
  receivedCount: webhook.receivedCount,
  createdAt: webhook.createdAt
});

const withRelations = [
  { model: Pipeline, as: "pipeline", attributes: ["id", "name"] },
  { model: PipelineStage, as: "stage", attributes: ["id", "name"] }
];

const findOrFail = async (webhookId: number, companyId: number): Promise<LeadIntakeWebhook> => {
  const webhook = await LeadIntakeWebhook.findOne({
    where: { id: webhookId, companyId },
    include: withRelations
  });
  if (!webhook) throw new AppError("Webhook não encontrado.", 404);
  return webhook;
};

const resolveStage = async (companyId: number, stageId: number): Promise<PipelineStage> => {
  const stage = await PipelineStage.findOne({
    where: { id: stageId, companyId },
    attributes: ["id", "name", "pipelineId"]
  });
  if (!stage) throw new AppError("Etapa do funil não encontrada nesta empresa.", 404);
  return stage;
};

const resolveTag = async (companyId: number, tagId?: number | null): Promise<number | null> => {
  if (!tagId) return null;
  const tag = await Tag.findOne({ where: { id: tagId, companyId }, attributes: ["id"] });
  if (!tag) throw new AppError("Etiqueta não encontrada nesta empresa.", 404);
  return tag.id;
};

// Lista de campos do lead (com sinônimos) e funis com etapas para a tela.
export const options = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const pipelines = await Pipeline.findAll({
    where: { companyId },
    attributes: ["id", "name"],
    include: [{ model: PipelineStage, as: "stages", attributes: ["id", "name", "order"] }],
    order: [["id", "ASC"], [{ model: PipelineStage, as: "stages" }, "order", "ASC"]]
  });
  return res.json({
    fields: LEAD_FIELDS.map(field => ({
      key: field.key,
      label: field.label,
      hint: field.hint
    })),
    pipelines: pipelines.map(pipeline => ({
      id: pipeline.id,
      name: pipeline.name,
      stages: (pipeline.stages || []).map(stage => ({ id: stage.id, name: stage.name }))
    })),
    baseUrl: await buildLeadIntakeUrl("<token>")
  });
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const webhooks = await LeadIntakeWebhook.findAll({
    where: { companyId },
    include: withRelations,
    order: [["id", "ASC"]]
  });
  return res.json(await Promise.all(webhooks.map(serialize)));
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId, id: userId } = req.user;

  const count = await LeadIntakeWebhook.count({ where: { companyId } });
  if (count >= MAX_WEBHOOKS_PER_COMPANY) {
    throw new AppError(`Limite de ${MAX_WEBHOOKS_PER_COMPANY} webhooks de leads por empresa.`, 400);
  }

  const payload = await webhookSchema.validate(req.body, { abortEarly: false, stripUnknown: true });
  const stage = await resolveStage(companyId, Number(payload.stageId));
  const tagId = await resolveTag(companyId, payload.tagId);

  const webhook = await LeadIntakeWebhook.create({
    companyId,
    userId: Number(userId),
    name: payload.name,
    token: generateLeadIntakeToken(),
    secret: payload.secret ? String(payload.secret).trim() : null,
    pipelineId: stage.pipelineId,
    stageId: stage.id,
    fieldMap: sanitizeFieldMap(payload.fieldMap),
    defaultSource: payload.defaultSource ? String(payload.defaultSource).trim() : null,
    tagId,
    active: payload.active !== false
  } as any);

  return res.status(201).json(await serialize(await findOrFail(webhook.id, companyId)));
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const webhook = await findOrFail(parseInt(req.params.webhookId, 10), companyId);

  const payload = await webhookSchema.validate(req.body, { abortEarly: false, stripUnknown: true });
  const stage = await resolveStage(companyId, Number(payload.stageId));
  const tagId = await resolveTag(companyId, payload.tagId);

  await webhook.update({
    name: payload.name,
    pipelineId: stage.pipelineId,
    stageId: stage.id,
    fieldMap: sanitizeFieldMap(payload.fieldMap),
    defaultSource: payload.defaultSource ? String(payload.defaultSource).trim() : null,
    tagId,
    secret: payload.secret === undefined ? webhook.secret : payload.secret ? String(payload.secret).trim() : null,
    active: payload.active === undefined ? webhook.active : Boolean(payload.active)
  } as any);

  return res.json(await serialize(await findOrFail(webhook.id, companyId)));
};

export const toggle = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const webhook = await findOrFail(parseInt(req.params.webhookId, 10), companyId);
  await webhook.update({ active: !webhook.active } as any);
  return res.json(await serialize(webhook));
};

// Token novo: a URL antiga para de funcionar na hora.
export const rotate = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const webhook = await findOrFail(parseInt(req.params.webhookId, 10), companyId);
  await webhook.update({ token: generateLeadIntakeToken() } as any);
  return res.json(await serialize(webhook));
};

export const generateSecret = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const webhook = await findOrFail(parseInt(req.params.webhookId, 10), companyId);
  await webhook.update({ secret: generateLeadIntakeSecret() } as any);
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
  const items = await LeadIntakeDelivery.findAll({
    where: { webhookId: webhook.id, companyId },
    order: [["id", "DESC"]],
    limit: 50
  });
  return res.json(
    items.map(item => ({
      id: item.id,
      status: item.status,
      payload: item.payload,
      mapped: item.mapped,
      leadId: item.leadId,
      opportunityId: item.opportunityId,
      error: item.error,
      source: item.source,
      createdAt: item.createdAt
    }))
  );
};

// A tela cola um JSON de exemplo e recebe as chaves encontradas e o que o
// sistema reconhece sozinho (com o mapeamento atual aplicado por cima).
export const detect = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const payload = req.body?.payload;
  if (!payload || typeof payload !== "object") {
    throw new AppError("Envie o payload de exemplo em JSON.", 400);
  }
  return res.json(detectFields(payload, sanitizeFieldMap(req.body?.fieldMap)));
};

// Teste pela tela: cadastra de verdade um lead de exemplo (ou o payload
// informado) e devolve o resultado na hora.
export const test = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const webhook = await findOrFail(parseInt(req.params.webhookId, 10), companyId);

  const payload =
    req.body?.payload && typeof req.body.payload === "object"
      ? req.body.payload
      : {
          nome: "Lead de teste",
          email: "teste@exemplo.com",
          telefone: "5511999999999",
          origem: "teste manual"
        };

  const result = await processLeadIntake(webhook, payload, "teste");
  return res.json({
    id: result.delivery.id,
    status: result.delivery.status,
    leadId: result.leadId,
    opportunityId: result.opportunityId,
    mapped: result.delivery.mapped,
    error: result.delivery.error,
    warning: result.warning
  });
};

// Rota pública: token na URL identifica empresa e webhook. Processa na hora
// (sem IA é rápido) e responde com o id do lead, o que ajuda quem integra.
export const receive = async (req: Request, res: Response): Promise<Response> => {
  const token = String(req.params.token || "").trim();
  if (!token || token.length < 10) {
    return res.status(404).json({ error: "Webhook não encontrado." });
  }

  const webhook = await LeadIntakeWebhook.findOne({ where: { token } });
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
      logger.warn(`[LeadIntake] segredo inválido webhookId=${webhook.id}`);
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
    logger.info(`[LeadIntake] entrega duplicada ignorada webhookId=${webhook.id} original=${duplicate.id}`);
    return res.status(200).json({
      ok: true,
      duplicate: true,
      deliveryId: duplicate.id,
      leadId: duplicate.leadId,
      opportunityId: duplicate.opportunityId
    });
  }

  const result = await processLeadIntake(webhook, payload, req.method);
  if (result.delivery.status !== "success") {
    return res.status(422).json({
      ok: false,
      deliveryId: result.delivery.id,
      error: result.delivery.error
    });
  }

  return res.status(201).json({
    ok: true,
    deliveryId: result.delivery.id,
    leadId: result.leadId,
    opportunityId: result.opportunityId,
    warning: result.warning
  });
};
