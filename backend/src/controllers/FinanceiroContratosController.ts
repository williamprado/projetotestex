import { Request, Response } from "express";
import { Op } from "sequelize";
import * as Yup from "yup";
import AppError from "../errors/AppError";
import logger from "../utils/logger";
import Company from "../models/Company";
import Setting from "../models/Setting";
import CrmClient from "../models/CrmClient";
import CrmLead from "../models/CrmLead";
import FinanceiroFatura from "../models/FinanceiroFatura";
import FinanceiroContrato, {
  CONTRATO_STATUSES,
  ContratoClausula,
  ContratoParte,
  ContratoSignatario,
  ContratoStatus
} from "../models/FinanceiroContrato";
import { getAutentiqueConfig } from "../helpers/IntegrationSettings";
import {
  AutentiqueDocument,
  AutentiqueError,
  AutentiqueSignerInput,
  createDocument,
  deleteDocument,
  fetchDocument,
  fetchMe,
  resendSignatures
} from "../services/AutentiqueService/AutentiqueClient";
import { buildContractHtml } from "../services/AutentiqueService/ContractTemplateService";

// Módulo Contratos do Gestor Financeiro IA: o usuário preenche os campos
// (partes, objeto, valor, prazo, cláusulas, signatários), o sistema monta o
// HTML do contrato e o envia para assinatura eletrônica pela API do
// Autentique (chave configurada em Sistema > Configurações). Tudo escopado
// pela empresa do token; nenhum campo do corpo é espalhado no modelo.

const CONTRATADA_SETTING_KEY = "contratoContratadaPadrao";
const SIGNER_DELIVERIES = ["email", "whatsapp", "sms", "link"] as const;
const SIGNER_ACTIONS = ["SIGN", "SIGN_AS_A_WITNESS", "APPROVE"] as const;
const EDITABLE_STATUSES: ContratoStatus[] = ["rascunho", "erro", "cancelado"];

type SignerDelivery = (typeof SIGNER_DELIVERIES)[number];

const includes = [
  { model: CrmClient, as: "client", attributes: ["id", "name", "companyName", "document", "email", "phone"] },
  { model: CrmLead, as: "lead", attributes: ["id", "name", "email", "phone"] },
  { model: FinanceiroFatura, as: "fatura", attributes: ["id", "descricao", "valor", "status"] }
];

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const parteSchema = Yup.object().shape({
  nome: Yup.string().trim().max(200).nullable(),
  documento: Yup.string().trim().max(40).nullable(),
  email: Yup.string().trim().email("E-mail inválido").max(160).nullable(),
  telefone: Yup.string().trim().max(40).nullable(),
  endereco: Yup.string().trim().max(400).nullable(),
  representante: Yup.string().trim().max(200).nullable()
});

const signatarioSchema = Yup.object().shape({
  nome: Yup.string().trim().max(200).required("Informe o nome do signatário"),
  email: Yup.string().trim().email("E-mail do signatário inválido").max(160).nullable(),
  telefone: Yup.string().trim().max(40).nullable(),
  envio: Yup.mixed<SignerDelivery>().oneOf([...SIGNER_DELIVERIES]).required(),
  acao: Yup.mixed().oneOf([...SIGNER_ACTIONS]).required(),
  papel: Yup.string().trim().max(120).nullable()
});

const contratoSchema = Yup.object().shape({
  titulo: Yup.string().trim().max(200).required("Informe o título do contrato"),
  tipo: Yup.string().trim().max(120).nullable(),
  objeto: Yup.string().trim().max(20000).nullable(),
  formaPagamento: Yup.string().trim().max(255).nullable(),
  vigenciaInicio: Yup.string().trim().matches(dateRegex, "Data de início inválida").nullable(),
  vigenciaFim: Yup.string().trim().matches(dateRegex, "Data de término inválida").nullable(),
  prazoDescricao: Yup.string().trim().max(255).nullable(),
  foro: Yup.string().trim().max(160).nullable(),
  cidade: Yup.string().trim().max(160).nullable(),
  dataDocumento: Yup.string().trim().matches(dateRegex, "Data do documento inválida").nullable(),
  observacoes: Yup.string().trim().max(20000).nullable(),
  mensagemAssinatura: Yup.string().trim().max(2000).nullable(),
  contratante: parteSchema.required(),
  contratada: parteSchema.required(),
  clausulas: Yup.array()
    .of(
      Yup.object().shape({
        titulo: Yup.string().trim().max(200).nullable(),
        texto: Yup.string().trim().max(20000).nullable()
      })
    )
    .max(60),
  signatarios: Yup.array().of(signatarioSchema).max(20),
  clientId: Yup.number().integer().positive().nullable(),
  leadId: Yup.number().integer().positive().nullable(),
  faturaId: Yup.number().integer().positive().nullable()
});

const parseMoney = (value: unknown): number => {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") return value;
  const text = String(value).trim();
  const normalized = text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text;
  const parsed = Number(normalized.replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

const cleanText = (value: unknown, max = 20000): string | null => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text ? text.substring(0, max) : null;
};

const cleanDate = (value: unknown): string | null => {
  const text = String(value || "").trim().substring(0, 10);
  return dateRegex.test(text) ? text : null;
};

const toNullableId = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "" || value === "null") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

const cleanParte = (raw: any): ContratoParte => ({
  nome: cleanText(raw?.nome, 200) || "",
  documento: cleanText(raw?.documento, 40) || "",
  email: cleanText(raw?.email, 160) || "",
  telefone: cleanText(raw?.telefone, 40) || "",
  endereco: cleanText(raw?.endereco, 400) || "",
  representante: cleanText(raw?.representante, 200) || ""
});

const cleanClausulas = (raw: any): ContratoClausula[] =>
  (Array.isArray(raw) ? raw : [])
    .map(c => ({ titulo: cleanText(c?.titulo, 200) || "", texto: cleanText(c?.texto, 20000) || "" }))
    .filter(c => c.titulo || c.texto)
    .slice(0, 60);

// Telefone no formato E.164 exigido pelo Autentique (+55DDDNÚMERO)
export const normalizePhoneE164 = (value: unknown): string => {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("55") && digits.length >= 12 && digits.length <= 13) return `+${digits}`;
  if (digits.length >= 10 && digits.length <= 11) return `+55${digits}`;
  if (digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return "";
};

const cleanSignatarios = (raw: any, previous: ContratoSignatario[] = []): ContratoSignatario[] =>
  (Array.isArray(raw) ? raw : [])
    .map((s, index) => {
      const envio = (SIGNER_DELIVERIES as readonly string[]).includes(String(s?.envio)) ? (String(s.envio) as SignerDelivery) : "email";
      const acao = (SIGNER_ACTIONS as readonly string[]).includes(String(s?.acao)) ? String(s.acao) : "SIGN";
      const before = previous[index];
      return {
        nome: cleanText(s?.nome, 200) || "",
        email: cleanText(s?.email, 160)?.toLowerCase() || "",
        telefone: cleanText(s?.telefone, 40) || "",
        envio,
        acao: acao as ContratoSignatario["acao"],
        papel: cleanText(s?.papel, 120) || "",
        publicId: before?.publicId || null,
        link: before?.link || null,
        viewedAt: before?.viewedAt || null,
        signedAt: before?.signedAt || null,
        rejectedAt: before?.rejectedAt || null,
        rejectReason: before?.rejectReason || null,
        emailStatus: before?.emailStatus || null
      };
    })
    .filter(s => s.nome)
    .slice(0, 20);

const validateSignersForSending = (signers: ContratoSignatario[]) => {
  if (!signers.length) throw new AppError("Adicione ao menos um signatário antes de enviar.", 400);
  signers.forEach(s => {
    if (s.envio === "email" && !s.email) throw new AppError(`Informe o e-mail do signatário ${s.nome}.`, 400);
    if ((s.envio === "whatsapp" || s.envio === "sms") && !normalizePhoneE164(s.telefone)) {
      throw new AppError(`Informe um telefone válido (com DDD) para o signatário ${s.nome}.`, 400);
    }
  });
};

const toAutentiqueSigners = (signers: ContratoSignatario[]): AutentiqueSignerInput[] =>
  signers.map(s => {
    const action = s.acao || "SIGN";
    if (s.envio === "whatsapp") return { phone: normalizePhoneE164(s.telefone), delivery_method: "DELIVERY_METHOD_WHATSAPP", action };
    if (s.envio === "sms") return { phone: normalizePhoneE164(s.telefone), delivery_method: "DELIVERY_METHOD_SMS", action };
    if (s.envio === "link") return { name: s.nome, action };
    return { email: s.email, action };
  });

const resolveLinks = async (companyId: number, body: Record<string, any>) => {
  const clientId = toNullableId(body.clientId);
  const leadId = toNullableId(body.leadId);
  const faturaId = toNullableId(body.faturaId);
  if (clientId && !(await CrmClient.findOne({ where: { id: clientId, companyId }, attributes: ["id"] }))) {
    throw new AppError("ERR_CLIENT_NOT_FOUND", 404);
  }
  if (leadId && !(await CrmLead.findOne({ where: { id: leadId, companyId }, attributes: ["id"] }))) {
    throw new AppError("ERR_LEAD_NOT_FOUND", 404);
  }
  if (faturaId && !(await FinanceiroFatura.findOne({ where: { id: faturaId, companyId }, attributes: ["id"] }))) {
    throw new AppError("ERR_FATURA_NOT_FOUND", 404);
  }
  return { clientId, leadId, faturaId };
};

const buildHtml = (contrato: FinanceiroContrato): string =>
  buildContractHtml({
    titulo: contrato.titulo,
    tipo: contrato.tipo || undefined,
    objeto: contrato.objeto || undefined,
    valor: contrato.valor,
    formaPagamento: contrato.formaPagamento || undefined,
    vigenciaInicio: contrato.vigenciaInicio,
    vigenciaFim: contrato.vigenciaFim,
    prazoDescricao: contrato.prazoDescricao || undefined,
    clausulas: contrato.clausulas || [],
    foro: contrato.foro || undefined,
    cidade: contrato.cidade || undefined,
    dataDocumento: contrato.dataDocumento,
    observacoes: contrato.observacoes || undefined,
    contratante: contrato.contratante || {},
    contratada: contrato.contratada || {},
    signatarios: (contrato.signatarios || []).map(s => ({ nome: s.nome, email: s.email, papel: s.papel }))
  });

const applyBodyToContract = async (companyId: number, body: Record<string, any>, current?: FinanceiroContrato) => {
  try {
    await contratoSchema.validate(body, { abortEarly: true });
  } catch (err: any) {
    throw new AppError(err?.message || "Dados do contrato inválidos", 400);
  }
  const { clientId, leadId, faturaId } = await resolveLinks(companyId, body);
  return {
    clientId,
    leadId,
    faturaId,
    titulo: cleanText(body.titulo, 200) || "Contrato",
    tipo: cleanText(body.tipo, 120),
    objeto: cleanText(body.objeto),
    valor: String(parseMoney(body.valor)),
    formaPagamento: cleanText(body.formaPagamento, 255),
    vigenciaInicio: cleanDate(body.vigenciaInicio),
    vigenciaFim: cleanDate(body.vigenciaFim),
    prazoDescricao: cleanText(body.prazoDescricao, 255),
    foro: cleanText(body.foro, 160),
    cidade: cleanText(body.cidade, 160),
    dataDocumento: cleanDate(body.dataDocumento),
    observacoes: cleanText(body.observacoes),
    mensagemAssinatura: cleanText(body.mensagemAssinatura, 2000),
    contratante: cleanParte(body.contratante),
    contratada: cleanParte(body.contratada),
    clausulas: cleanClausulas(body.clausulas),
    signatarios: cleanSignatarios(body.signatarios, current?.signatarios || [])
  };
};

const serialize = (contrato: FinanceiroContrato) => {
  const json = contrato.toJSON() as Record<string, any>;
  delete json.htmlContent;
  const signers: ContratoSignatario[] = json.signatarios || [];
  json.assinaturas = {
    total: signers.length,
    assinadas: signers.filter(s => s.signedAt).length,
    recusadas: signers.filter(s => s.rejectedAt).length,
    visualizadas: signers.filter(s => s.viewedAt).length
  };
  return json;
};

// Espelha o estado das assinaturas devolvido pelo Autentique no contrato.
const applyRemoteDocument = (contrato: FinanceiroContrato, doc: AutentiqueDocument): Partial<FinanceiroContrato> => {
  const remote = doc.signatures || [];
  const signers: ContratoSignatario[] = (contrato.signatarios || []).map((s, index) => {
    const byId = s.publicId ? remote.find(r => r.public_id === s.publicId) : undefined;
    const byEmail = !byId && s.email ? remote.find(r => String(r.email || r.user?.email || "").toLowerCase() === s.email) : undefined;
    const byPhone =
      !byId && !byEmail && s.telefone
        ? remote.find(r => normalizePhoneE164(r.user?.phone || "") === normalizePhoneE164(s.telefone))
        : undefined;
    const byIndex = !byId && !byEmail && !byPhone && remote.length === (contrato.signatarios || []).length ? remote[index] : undefined;
    const match = byId || byEmail || byPhone || byIndex;
    if (!match) return s;
    const emailEvents = match.email_events || null;
    const emailStatus = emailEvents?.refused
      ? `erro: ${emailEvents.reason || "envio recusado"}`
      : emailEvents?.opened
      ? "aberto"
      : emailEvents?.delivered
      ? "entregue"
      : emailEvents?.sent
      ? "enviado"
      : s.emailStatus || null;
    return {
      ...s,
      publicId: match.public_id || s.publicId || null,
      link: match.link?.short_link || s.link || null,
      viewedAt: match.viewed?.created_at || s.viewedAt || null,
      signedAt: match.signed?.created_at || null,
      rejectedAt: match.rejected?.created_at || null,
      rejectReason: match.rejected?.reason || null,
      emailStatus
    };
  });

  const allSigned = signers.length > 0 && signers.every(s => s.signedAt);
  const anyRejected = signers.some(s => s.rejectedAt);
  const anySigned = signers.some(s => s.signedAt);
  let status: ContratoStatus = "enviado";
  if (anyRejected) status = "recusado";
  else if (allSigned) status = "assinado";
  else if (anySigned) status = "parcialmente_assinado";

  const signedAtCandidates = signers.map(s => s.signedAt).filter(Boolean) as string[];
  const signedAt = allSigned && signedAtCandidates.length ? new Date(signedAtCandidates.sort().slice(-1)[0]) : null;

  return {
    signatarios: signers,
    status,
    autentiqueFiles: doc.files ? { original: doc.files.original || null, signed: doc.files.signed || null, pades: doc.files.pades || null } : contrato.autentiqueFiles,
    signedAt,
    lastSyncAt: new Date(),
    lastError: null
  } as Partial<FinanceiroContrato>;
};

const requireContract = async (companyId: number, id: unknown, withIncludes = true) => {
  const contrato = await FinanceiroContrato.findOne({
    where: { id: Number(id), companyId },
    include: withIncludes ? includes : undefined
  });
  if (!contrato) throw new AppError("ERR_CONTRATO_NOT_FOUND", 404);
  return contrato;
};

const handleAutentiqueError = (err: unknown, fallback: string): never => {
  if (err instanceof AutentiqueError) throw new AppError(err.message, err.status);
  if (err instanceof AppError) throw err;
  logger.error(`[Contratos] ${fallback}: ${(err as any)?.message || err}`);
  throw new AppError(fallback, 500);
};

// ---------- Integração ----------

export const integrationStatus = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const config = await getAutentiqueConfig(Number(companyId));
  return res.status(200).json({ configured: config.configured, sandbox: config.sandbox });
};

export const integrationTest = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const config = await getAutentiqueConfig(Number(companyId));
  if (!config.configured) throw new AppError("Configure a chave da API do Autentique em Sistema > Configurações.", 400);
  try {
    const me = await fetchMe(config.apiKey);
    return res.status(200).json({
      ok: true,
      sandbox: config.sandbox,
      conta: { nome: me.name || "", email: me.email || "", organizacao: me.organization?.name || "", cnpj: me.organization?.cnpj || "" },
      plano: {
        premium: Boolean(me.subscription?.has_premium_features),
        documentos: me.subscription?.documents ?? null,
        creditos: me.subscription?.credits ?? null
      }
    });
  } catch (err) {
    return handleAutentiqueError(err, "Não foi possível validar a chave do Autentique.");
  }
};

// Dados padrão da CONTRATADA (a própria empresa), reaproveitados em todo
// contrato novo. Semeados pelo cadastro da empresa e editáveis no módulo.
export const contratadaDefault = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const [company, setting] = await Promise.all([
    Company.findByPk(companyId, { attributes: ["id", "name", "document", "email", "phone"] }),
    Setting.findOne({ where: { companyId, key: CONTRATADA_SETTING_KEY } })
  ]);
  let saved: ContratoParte = {};
  try {
    saved = setting?.value ? JSON.parse(setting.value) : {};
  } catch {
    saved = {};
  }
  const merged = cleanParte({
    nome: saved.nome || company?.name || "",
    documento: saved.documento || company?.document || "",
    email: saved.email || company?.email || "",
    telefone: saved.telefone || company?.phone || "",
    endereco: saved.endereco || "",
    representante: saved.representante || ""
  });
  return res.status(200).json(merged);
};

export const saveContratadaDefault = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  try {
    await parteSchema.validate(req.body || {});
  } catch (err: any) {
    throw new AppError(err?.message || "Dados inválidos", 400);
  }
  const parte = cleanParte(req.body || {});
  const [setting] = await Setting.findOrCreate({
    where: { companyId, key: CONTRATADA_SETTING_KEY },
    defaults: { companyId, key: CONTRATADA_SETTING_KEY, value: JSON.stringify(parte) } as any
  });
  await setting.update({ value: JSON.stringify(parte) });
  return res.status(200).json(parte);
};

// ---------- CRUD ----------

export const metrics = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const rows = await FinanceiroContrato.findAll({ where: { companyId }, attributes: ["id", "status", "valor"] });
  const by = (statuses: ContratoStatus[]) => rows.filter(r => statuses.includes(r.status));
  const sum = (list: FinanceiroContrato[]) => list.reduce((acc, r) => acc + Number(r.valor || 0), 0);
  const rascunhos = by(["rascunho", "erro"]);
  const aguardando = by(["enviado", "parcialmente_assinado"]);
  const assinados = by(["assinado"]);
  const recusados = by(["recusado", "cancelado"]);
  return res.status(200).json({
    total: rows.length,
    rascunhos: { count: rascunhos.length, valor: sum(rascunhos) },
    aguardando: { count: aguardando.length, valor: sum(aguardando) },
    assinados: { count: assinados.length, valor: sum(assinados) },
    recusados: { count: recusados.length, valor: sum(recusados) }
  });
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { searchParam = "", status = "", pageNumber = "1" } = req.query as Record<string, string>;
  const limit = 30;
  const offset = (Math.max(1, Number(pageNumber) || 1) - 1) * limit;

  const where: any = { companyId };
  if (status === "aguardando") where.status = { [Op.in]: ["enviado", "parcialmente_assinado"] };
  else if (status === "rascunho") where.status = { [Op.in]: ["rascunho", "erro"] };
  else if (status === "recusado") where.status = { [Op.in]: ["recusado", "cancelado"] };
  else if ((CONTRATO_STATUSES as readonly string[]).includes(status)) where.status = status;

  const term = String(searchParam || "").trim();
  if (term) {
    where[Op.or] = [
      { titulo: { [Op.iLike]: `%${term}%` } },
      { tipo: { [Op.iLike]: `%${term}%` } },
      { "contratante.nome": { [Op.iLike]: `%${term}%` } }
    ];
  }

  const { rows, count } = await FinanceiroContrato.findAndCountAll({
    where,
    include: includes,
    order: [["createdAt", "DESC"]],
    limit,
    offset,
    attributes: { exclude: ["htmlContent"] }
  });

  return res.status(200).json({ contratos: rows.map(serialize), count, hasMore: offset + rows.length < count });
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const contrato = await requireContract(Number(companyId), req.params.id);
  return res.status(200).json(serialize(contrato));
};

export const preview = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const contrato = await requireContract(Number(companyId), req.params.id, false);
  const html = contrato.htmlContent || buildHtml(contrato);
  return res.status(200).json({ html });
};

// Pré-visualização de um formulário ainda não salvo
export const previewDraft = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const data = await applyBodyToContract(Number(companyId), req.body || {});
  const html = buildHtml({ ...data, htmlContent: null } as unknown as FinanceiroContrato);
  return res.status(200).json({ html });
};

const sendToAutentique = async (contrato: FinanceiroContrato, companyId: number) => {
  const config = await getAutentiqueConfig(companyId);
  if (!config.configured) throw new AppError("Configure a chave da API do Autentique em Sistema > Configurações > Assinatura eletrônica.", 400);
  validateSignersForSending(contrato.signatarios || []);

  const html = buildHtml(contrato);
  try {
    const doc = await createDocument({
      apiKey: config.apiKey,
      sandbox: config.sandbox,
      // Só campos básicos do DocumentInput: locale/configs avançadas exigem
      // plano corporativo no Autentique e o padrão já é BR / pt-BR / São Paulo.
      document: {
        name: contrato.titulo,
        message: contrato.mensagemAssinatura || undefined,
        refusable: true,
        sortable: false
      },
      signers: toAutentiqueSigners(contrato.signatarios || []),
      file: { buffer: Buffer.from(html, "utf8"), filename: `contrato-${contrato.id}.html`, contentType: "text/html" }
    });

    const patch = applyRemoteDocument(contrato, doc);
    await contrato.update({
      ...patch,
      status: patch.status === "enviado" || !patch.status ? "enviado" : patch.status,
      htmlContent: html,
      autentiqueDocumentId: doc.id,
      autentiqueSandbox: config.sandbox,
      sentAt: new Date(),
      lastError: null
    } as any);
  } catch (err) {
    const message = err instanceof AutentiqueError || err instanceof AppError ? err.message : "Falha ao enviar para o Autentique.";
    await contrato.update({ status: "erro", lastError: message, htmlContent: html } as any);
    handleAutentiqueError(err, "Falha ao enviar o contrato para assinatura.");
  }
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId } = req.user;
  const body = req.body || {};
  const data = await applyBodyToContract(Number(companyId), body);

  const contrato = await FinanceiroContrato.create({
    companyId: Number(companyId),
    userId: Number(userId) || null,
    ...data,
    status: "rascunho"
  } as any);
  await contrato.update({ htmlContent: buildHtml(contrato) } as any);

  if (body.enviar === true || body.enviar === "true") {
    await sendToAutentique(contrato, Number(companyId));
  }

  const full = await requireContract(Number(companyId), contrato.id);
  return res.status(201).json(serialize(full));
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const contrato = await requireContract(Number(companyId), req.params.id, false);
  if (!EDITABLE_STATUSES.includes(contrato.status)) {
    throw new AppError("Contrato já enviado para assinatura não pode ser editado. Cancele e crie um novo.", 409);
  }
  const body = req.body || {};
  const data = await applyBodyToContract(Number(companyId), body, contrato);
  await contrato.update({ ...data, status: "rascunho", lastError: null } as any);
  await contrato.update({ htmlContent: buildHtml(contrato) } as any);

  if (body.enviar === true || body.enviar === "true") {
    await sendToAutentique(contrato, Number(companyId));
  }

  const full = await requireContract(Number(companyId), contrato.id);
  return res.status(200).json(serialize(full));
};

export const send = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const contrato = await requireContract(Number(companyId), req.params.id, false);
  if (contrato.autentiqueDocumentId && !["erro", "cancelado"].includes(contrato.status)) {
    throw new AppError("Este contrato já foi enviado para assinatura.", 409);
  }
  await sendToAutentique(contrato, Number(companyId));
  const full = await requireContract(Number(companyId), contrato.id);
  return res.status(200).json(serialize(full));
};

export const sync = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const contrato = await requireContract(Number(companyId), req.params.id, false);
  if (!contrato.autentiqueDocumentId) throw new AppError("Este contrato ainda não foi enviado para assinatura.", 400);
  const config = await getAutentiqueConfig(Number(companyId));
  if (!config.configured) throw new AppError("Configure a chave da API do Autentique em Sistema > Configurações.", 400);
  try {
    const doc = await fetchDocument(config.apiKey, contrato.autentiqueDocumentId);
    if (!doc) {
      await contrato.update({ status: "cancelado", lastSyncAt: new Date(), lastError: "Documento não encontrado no Autentique (excluído?)." } as any);
    } else {
      await contrato.update(applyRemoteDocument(contrato, doc) as any);
    }
  } catch (err) {
    handleAutentiqueError(err, "Falha ao sincronizar o contrato com o Autentique.");
  }
  const full = await requireContract(Number(companyId), contrato.id);
  return res.status(200).json(serialize(full));
};

export const resend = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const contrato = await requireContract(Number(companyId), req.params.id, false);
  if (!contrato.autentiqueDocumentId) throw new AppError("Este contrato ainda não foi enviado para assinatura.", 400);
  const config = await getAutentiqueConfig(Number(companyId));
  if (!config.configured) throw new AppError("Configure a chave da API do Autentique em Sistema > Configurações.", 400);

  const requested = Array.isArray(req.body?.publicIds) ? req.body.publicIds.map(String) : [];
  const pending = (contrato.signatarios || []).filter(s => s.publicId && !s.signedAt && !s.rejectedAt && s.envio !== "link");
  const ids = pending.map(s => String(s.publicId)).filter(id => !requested.length || requested.includes(id));
  if (!ids.length) throw new AppError("Não há assinaturas pendentes para reenviar.", 400);

  try {
    await resendSignatures(config.apiKey, ids);
  } catch (err) {
    handleAutentiqueError(err, "Falha ao reenviar as assinaturas.");
  }
  return res.status(200).json({ ok: true, reenviadas: ids.length });
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const contrato = await requireContract(Number(companyId), req.params.id, false);

  if (contrato.autentiqueDocumentId) {
    const config = await getAutentiqueConfig(Number(companyId));
    if (config.configured) {
      try {
        await deleteDocument(config.apiKey, contrato.autentiqueDocumentId);
      } catch (err) {
        // Documento já apagado lá ou chave trocada: não impede a exclusão local
        logger.warn(`[Contratos] não foi possível excluir o documento ${contrato.autentiqueDocumentId} no Autentique: ${(err as any)?.message || err}`);
      }
    }
  }

  await contrato.destroy();
  return res.status(200).json({ id: Number(req.params.id) });
};
