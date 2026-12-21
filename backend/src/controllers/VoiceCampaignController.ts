import { Request, Response } from "express";
import { Op, fn, col } from "sequelize";
import AppError from "../errors/AppError";
import Campaign from "../models/Campaign";
import ContactListItem from "../models/ContactListItem";
import ContactList from "../models/ContactList";
import FindVoiceAgentService from "../services/VoiceAgentService/FindVoiceAgentService";
import VoiceCampaignCall from "../models/VoiceCampaignCall";
import { campaignQueue } from "../queues";

const editable = ["INATIVA", "PROGRAMADA", "PAUSADA"];
const safeInt = (value: any, fallback: number, max: number) => Math.trunc(Math.min(max, Math.max(1, Number(value) || fallback)));
const allowedFields = ["name", "contactListId", "voiceAgentId", "scheduledAt", "voiceConcurrency", "voiceMaxAttempts", "voiceTimezone", "voiceWindowStart", "voiceWindowEnd", "userId", "queueId"];
const clean = (body: any) => allowedFields.reduce((result: any, key) => { if (body[key] !== undefined) result[key] = body[key]; return result; }, {});

const validateConfig = async (body: any, companyId: number) => {
  if (!body.name || !body.contactListId || !body.voiceAgentId) throw new AppError("Nome, lista e agente são obrigatórios.", 400);
  const agent = await FindVoiceAgentService(companyId, Number(body.voiceAgentId));
  if (!agent) throw new AppError("Agente de voz não encontrado.", 404);
  const list = await ContactList.findOne({ where: { id: body.contactListId, companyId } });
  if (!list) throw new AppError("Lista de contatos não encontrada.", 404);
  try { Intl.DateTimeFormat("pt-BR", { timeZone: body.voiceTimezone || "America/Sao_Paulo" }); } catch (_) { throw new AppError("Fuso horário inválido.", 400); }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(body.voiceWindowStart || "09:00") || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.voiceWindowEnd || "18:00")) throw new AppError("Janela de ligação inválida.", 400);
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const limit = Math.min(100, safeInt(req.query.limit, 20, 100));
  const page = safeInt(req.query.pageNumber, 1, 100000);
  const where: any = { companyId, campaignType: "voice" };
  if (req.query.status) where.status = req.query.status;
  const { rows, count } = await Campaign.findAndCountAll({ where, limit, offset: (page - 1) * limit, order: [["createdAt", "DESC"]] });
  return res.json({ records: rows, count, hasMore: page * limit < count, executionEnabled: process.env.VOICE_OUTBOUND_ENABLED === "true" });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  await validateConfig(req.body, companyId);
  const payload = clean(req.body);
  const record = await Campaign.create({ ...payload, companyId, campaignType: "voice", status: payload.scheduledAt ? "PROGRAMADA" : "INATIVA", voiceConcurrency: safeInt(payload.voiceConcurrency, 1, 20), voiceMaxAttempts: safeInt(payload.voiceMaxAttempts, 2, 5) });
  return res.status(201).json(record);
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const record = await Campaign.findOne({ where: { id: req.params.id, companyId, campaignType: "voice" } });
  if (!record) throw new AppError("Campanha não encontrada.", 404);
  if (!editable.includes(record.status)) throw new AppError("Campanha em andamento não pode ser editada.", 409);
  await validateConfig({ ...record.toJSON(), ...req.body }, companyId);
  const payload = clean(req.body);
  await record.update({ ...payload, campaignType: "voice", companyId, voiceConcurrency: safeInt(payload.voiceConcurrency || record.voiceConcurrency, 1, 20), voiceMaxAttempts: safeInt(payload.voiceMaxAttempts || record.voiceMaxAttempts, 2, 5) });
  return res.json(record);
};

export const changeStatus = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const action = String(req.body.action || "");
  const record = await Campaign.findOne({ where: { id: req.params.id, companyId, campaignType: "voice" } });
  if (!record) throw new AppError("Campanha não encontrada.", 404);
  const transitions: any = { activate: "EM_ANDAMENTO", pause: "PAUSADA", cancel: "CANCELADA" };
  if (!transitions[action] || ["CANCELADA", "FINALIZADA"].includes(record.status)) throw new AppError("Transição inválida.", 409);
  if (action === "activate") {
    if (process.env.VOICE_OUTBOUND_ENABLED !== "true") throw new AppError("Discagem automática desabilitada no servidor. Configure o worker de voz antes de ativar a campanha.", 503);
    if (!editable.includes(record.status)) throw new AppError("A campanha já está em execução.", 409);
    const items = await ContactListItem.findAll({ where: { companyId, contactListId: record.contactListId, number: { [Op.ne]: "" }, isGroup: { [Op.not]: true }, voiceConsentAt: { [Op.ne]: null }, voiceBlockedAt: null }, attributes: ["id"] });
    if (!items.length) throw new AppError("Nenhum contato elegível: confira consentimento de voz, número e bloqueios.", 409);
    for (let offset = 0; offset < items.length; offset += 25) {
      await Promise.all(items.slice(offset, offset + 25).map(item => VoiceCampaignCall.findOrCreate({ where: { companyId, idempotencyKey: `${record.id}:${item.id}` }, defaults: { companyId, campaignId: record.id, contactListItemId: item.id, status: "pending", attempt: 0, idempotencyKey: `${record.id}:${item.id}`, result: {} } as any })));
    }
    const previousStatus = record.status;
    // Publish the active state before queueing: a fast worker must not observe
    // INATIVA/PAUSADA and discard the first execution.
    await record.update({ status: transitions[action] });
    try {
      await campaignQueue.add("ProcessVoiceCampaign", { id: record.id, companyId }, { jobId: `voice-campaign-${companyId}-${record.id}`, removeOnComplete: true });
    } catch (error) {
      await record.update({ status: previousStatus });
      throw new AppError("Não foi possível enfileirar a campanha. Tente novamente.", 503);
    }
    return res.json(record);
  }
  await record.update({ status: transitions[action], ...(action === "cancel" ? { completedAt: new Date() } : {}) });
  return res.json(record);
};

export const attempts = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const campaign = await Campaign.findOne({ where: { id: req.params.id, companyId, campaignType: "voice" } });
  if (!campaign) throw new AppError("Campanha não encontrada.", 404);
  if (req.query.details === "1") {
    const page = safeInt(req.query.pageNumber, 1, 100000);
    const where = { companyId, campaignId: campaign.id };
    const [records, counts] = await Promise.all([
      VoiceCampaignCall.findAll({ where, order: [["id", "ASC"]], limit: 25, offset: (page - 1) * 25,
        include: [{ model: ContactListItem, as: "contactListItem", attributes: ["id", "name", "number"], where: { companyId }, required: false }] }),
      VoiceCampaignCall.findAll({ where, attributes: ["status", [fn("COUNT", col("id")), "total"]], group: ["status"], raw: true })
    ]);
    const summary: Record<string, number> = (counts as any[]).reduce((result: Record<string, number>, row) => ({ ...result, [row.status]: Number(row.total) }), {});
    const total = Object.values(summary).reduce((sum, count) => sum + count, 0);
    return res.json({ records, summary, total, hasMore: page * 25 < total, executionEnabled: process.env.VOICE_OUTBOUND_ENABLED === "true" });
  }
  const rows = await VoiceCampaignCall.findAll({ where: { companyId, campaignId: campaign.id }, order: [["createdAt", "DESC"]], limit: 100 });
  return res.json(rows);
};
