import { Request, Response } from "express";
import { Op } from "sequelize";
import fs from "fs";
import path from "path";
import * as Yup from "yup";
import AppError from "../errors/AppError";
import logger from "../utils/logger";
import FinanceiroNotaFiscal from "../models/FinanceiroNotaFiscal";
import FinanceiroFatura from "../models/FinanceiroFatura";
import CrmClient from "../models/CrmClient";
import CrmLead from "../models/CrmLead";
import uploadConfig from "../config/upload";
import { getCompanyNfseUrl, DEFAULT_NFSE_EMISSOR_URL } from "../helpers/IntegrationSettings";
import { getCompanyTimezone } from "../helpers/GetCompanyTimezone";

// Notas fiscais (NFS-e) do Gestor Financeiro IA. A emissão acontece no site
// do emissor configurado em Sistema > Configurações (padrão: Emissor Nacional
// do gov.br); aqui o usuário registra a nota emitida, anexa PDF/XML e a
// vincula à fatura paga. Tudo escopado pela empresa do token.

export const NOTAS_FOLDER = "notas-fiscais";

type UploadedFiles = { pdf?: Express.Multer.File[]; xml?: Express.Multer.File[] };

const publicUrlFor = (companyId: number, filename?: string | null): string | null => {
  if (!filename) return null;
  const base = String(process.env.BACKEND_URL || "").replace(/\/+$/, "");
  return `${base}/public/company${companyId}/${NOTAS_FOLDER}/${encodeURIComponent(filename)}`;
};

const serialize = (nota: FinanceiroNotaFiscal) => {
  const json = nota.toJSON() as Record<string, any>;
  json.pdfUrl = publicUrlFor(nota.companyId, nota.pdfFilename);
  json.xmlUrl = publicUrlFor(nota.companyId, nota.xmlFilename);
  return json;
};

const removeStoredFile = (companyId: number, filename?: string | null) => {
  if (!filename) return;
  const safeName = path.basename(filename);
  const target = path.resolve(uploadConfig.directory, `company${companyId}`, NOTAS_FOLDER, safeName);
  fs.promises.unlink(target).catch(() => undefined);
};

const parseMoney = (value: unknown): number => {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") return value;
  const text = String(value).trim();
  const normalized = text.includes(",")
    ? text.replace(/\./g, "").replace(",", ".")
    : text;
  const parsed = Number(normalized.replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

const notaSchema = Yup.object().shape({
  numero: Yup.string().trim().max(60).required("Informe o número da nota"),
  chaveAcesso: Yup.string().trim().max(80).nullable(),
  tomador: Yup.string().trim().max(255).nullable(),
  tomadorDocumento: Yup.string().trim().max(40).nullable(),
  descricao: Yup.string().trim().max(2000).nullable(),
  dataEmissao: Yup.string()
    .trim()
    .matches(/^\d{4}-\d{2}-\d{2}$/, "Data de emissão inválida")
    .nullable(),
  observacoes: Yup.string().trim().max(2000).nullable(),
  faturaId: Yup.number().integer().positive().nullable(),
  clientId: Yup.number().integer().positive().nullable(),
  leadId: Yup.number().integer().positive().nullable()
});

const includes = [
  {
    model: FinanceiroFatura,
    as: "fatura",
    attributes: ["id", "descricao", "valor", "status", "dataVencimento", "dataPagamento", "clientId", "leadId"]
  },
  { model: CrmClient, as: "client", attributes: ["id", "name", "companyName", "document", "email"] },
  { model: CrmLead, as: "lead", attributes: ["id", "name", "email", "phone"] }
];

const toNullableNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "" || value === "null") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

const resolveLinks = async (companyId: number, body: Record<string, any>) => {
  const faturaId = toNullableNumber(body.faturaId);
  let clientId = toNullableNumber(body.clientId);
  let leadId = toNullableNumber(body.leadId);
  let fatura: FinanceiroFatura | null = null;

  if (faturaId) {
    fatura = await FinanceiroFatura.findOne({ where: { id: faturaId, companyId } });
    if (!fatura) throw new AppError("ERR_FATURA_NOT_FOUND", 404);
    if (!clientId && fatura.clientId) clientId = Number(fatura.clientId);
    if (!leadId && fatura.leadId) leadId = Number(fatura.leadId);
  }
  if (clientId) {
    const client = await CrmClient.findOne({ where: { id: clientId, companyId }, attributes: ["id"] });
    if (!client) throw new AppError("ERR_CLIENT_NOT_FOUND", 404);
  }
  if (leadId) {
    const lead = await CrmLead.findOne({ where: { id: leadId, companyId }, attributes: ["id"] });
    if (!lead) throw new AppError("ERR_LEAD_NOT_FOUND", 404);
  }
  return { faturaId, clientId, leadId, fatura };
};

export const config = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const url = await getCompanyNfseUrl(Number(companyId));
  return res.status(200).json({ emissorUrl: url, isDefault: url === DEFAULT_NFSE_EMISSOR_URL });
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { searchParam = "", pageNumber = "1", faturaId } = req.query as Record<string, string>;
  const limit = 30;
  const offset = (Math.max(1, Number(pageNumber) || 1) - 1) * limit;

  const where: any = { companyId };
  if (faturaId) where.faturaId = Number(faturaId);
  const term = String(searchParam || "").trim();
  if (term) {
    where[Op.or] = [
      { numero: { [Op.iLike]: `%${term}%` } },
      { tomador: { [Op.iLike]: `%${term}%` } },
      { tomadorDocumento: { [Op.iLike]: `%${term}%` } },
      { descricao: { [Op.iLike]: `%${term}%` } }
    ];
  }

  const { rows, count } = await FinanceiroNotaFiscal.findAndCountAll({
    where,
    include: includes,
    order: [["createdAt", "DESC"]],
    limit,
    offset
  });

  return res.status(200).json({
    notas: rows.map(serialize),
    count,
    hasMore: offset + rows.length < count
  });
};

// Faturas pagas que ainda não têm nota anexada: a fila "aguardando emissão".
export const pending = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { searchParam = "" } = req.query as Record<string, string>;

  const linked = await FinanceiroNotaFiscal.findAll({
    where: { companyId, faturaId: { [Op.ne]: null } },
    attributes: ["faturaId"]
  });
  const linkedIds = linked.map(n => Number(n.faturaId)).filter(Boolean);

  const where: any = { companyId, status: "paga" };
  if (linkedIds.length) where.id = { [Op.notIn]: linkedIds };
  const term = String(searchParam || "").trim();
  if (term) {
    where[Op.or] = [
      { descricao: { [Op.iLike]: `%${term}%` } },
      { "$client.name$": { [Op.iLike]: `%${term}%` } },
      { "$lead.name$": { [Op.iLike]: `%${term}%` } }
    ];
  }

  const faturas = await FinanceiroFatura.findAll({
    where,
    include: [
      { model: CrmClient, as: "client", attributes: ["id", "name", "companyName", "document", "email"] },
      { model: CrmLead, as: "lead", attributes: ["id", "name", "email", "phone"] }
    ],
    order: [["dataPagamento", "DESC"], ["id", "DESC"]],
    limit: 200,
    subQuery: false
  });

  return res.status(200).json({ faturas });
};

export const metrics = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const timezone = await getCompanyTimezone(Number(companyId));
  const now = new Date();
  const monthKey = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit" })
    .format(now)
    .substring(0, 7);

  const [notas, linked, pagas] = await Promise.all([
    FinanceiroNotaFiscal.findAll({ where: { companyId }, attributes: ["id", "valor", "dataEmissao"] }),
    FinanceiroNotaFiscal.count({ where: { companyId, faturaId: { [Op.ne]: null } } }),
    FinanceiroFatura.findAll({ where: { companyId, status: "paga" }, attributes: ["id", "valor"] })
  ]);

  const emitidasMes = notas.filter(n => String(n.dataEmissao || "").substring(0, 7) === monthKey);
  const totalEmitido = notas.reduce((sum, n) => sum + Number(n.valor || 0), 0);
  const totalMes = emitidasMes.reduce((sum, n) => sum + Number(n.valor || 0), 0);
  const aguardando = Math.max(0, pagas.length - linked);

  return res.status(200).json({
    emitidas: { count: notas.length, valor: totalEmitido },
    emitidasMes: { count: emitidasMes.length, valor: totalMes },
    aguardando: { count: aguardando },
    faturasPagas: { count: pagas.length, valor: pagas.reduce((s, f) => s + Number(f.valor || 0), 0) }
  });
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const nota = await FinanceiroNotaFiscal.findOne({ where: { id: Number(req.params.id), companyId }, include: includes });
  if (!nota) throw new AppError("ERR_NOTA_NOT_FOUND", 404);
  return res.status(200).json(serialize(nota));
};

const cleanupUploads = (files?: UploadedFiles, companyId?: number) => {
  if (!files || !companyId) return;
  [...(files.pdf || []), ...(files.xml || [])].forEach(f => removeStoredFile(companyId, f.filename));
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId } = req.user;
  const files = (req.files || {}) as UploadedFiles;
  const body = req.body || {};

  try {
    await notaSchema.validate(body);
    const { faturaId, clientId, leadId, fatura } = await resolveLinks(Number(companyId), body);

    if (faturaId) {
      const existing = await FinanceiroNotaFiscal.findOne({ where: { companyId, faturaId } });
      if (existing) throw new AppError("ERR_FATURA_ALREADY_HAS_NOTA", 409);
    }

    const pdf = files.pdf?.[0];
    const xml = files.xml?.[0];

    const nota = await FinanceiroNotaFiscal.create({
      companyId: Number(companyId),
      userId: Number(userId) || null,
      faturaId,
      clientId,
      leadId,
      numero: String(body.numero || "").trim(),
      chaveAcesso: body.chaveAcesso ? String(body.chaveAcesso).trim() : null,
      tomador: String(body.tomador || "").trim(),
      tomadorDocumento: body.tomadorDocumento ? String(body.tomadorDocumento).trim() : null,
      descricao: body.descricao ? String(body.descricao).trim() : fatura?.descricao || null,
      valor: String(body.valor !== undefined && body.valor !== "" ? parseMoney(body.valor) : Number(fatura?.valor || 0)),
      dataEmissao: body.dataEmissao || null,
      pdfFilename: pdf?.filename || null,
      pdfOriginalName: pdf?.originalname || null,
      xmlFilename: xml?.filename || null,
      xmlOriginalName: xml?.originalname || null,
      observacoes: body.observacoes ? String(body.observacoes).trim() : null
    } as any);

    const full = await FinanceiroNotaFiscal.findByPk(nota.id, { include: includes });
    return res.status(201).json(serialize(full || nota));
  } catch (err: any) {
    cleanupUploads(files, Number(companyId));
    if (err instanceof Yup.ValidationError) throw new AppError(err.message, 400);
    if (err instanceof AppError) throw err;
    logger.error(`[NotasFiscais] erro ao criar nota: ${err?.message || err}`);
    throw new AppError("ERR_NOTA_CREATE", 500);
  }
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const files = (req.files || {}) as UploadedFiles;
  const body = req.body || {};

  const nota = await FinanceiroNotaFiscal.findOne({ where: { id: Number(req.params.id), companyId } });
  if (!nota) {
    cleanupUploads(files, Number(companyId));
    throw new AppError("ERR_NOTA_NOT_FOUND", 404);
  }

  try {
    await notaSchema.validate({ ...nota.toJSON(), ...body });
    const { faturaId, clientId, leadId } = await resolveLinks(Number(companyId), {
      faturaId: body.faturaId !== undefined ? body.faturaId : nota.faturaId,
      clientId: body.clientId !== undefined ? body.clientId : nota.clientId,
      leadId: body.leadId !== undefined ? body.leadId : nota.leadId
    });

    if (faturaId && faturaId !== nota.faturaId) {
      const existing = await FinanceiroNotaFiscal.findOne({ where: { companyId, faturaId, id: { [Op.ne]: nota.id } } });
      if (existing) throw new AppError("ERR_FATURA_ALREADY_HAS_NOTA", 409);
    }

    const pdf = files.pdf?.[0];
    const xml = files.xml?.[0];
    const removePdf = body.removePdf === "true" || body.removePdf === true;
    const removeXml = body.removeXml === "true" || body.removeXml === true;

    const previousPdf = nota.pdfFilename;
    const previousXml = nota.xmlFilename;

    const patch: Record<string, any> = { faturaId, clientId, leadId };
    if (body.numero !== undefined) patch.numero = String(body.numero).trim();
    if (body.chaveAcesso !== undefined) patch.chaveAcesso = body.chaveAcesso ? String(body.chaveAcesso).trim() : null;
    if (body.tomador !== undefined) patch.tomador = String(body.tomador || "").trim();
    if (body.tomadorDocumento !== undefined) patch.tomadorDocumento = body.tomadorDocumento ? String(body.tomadorDocumento).trim() : null;
    if (body.descricao !== undefined) patch.descricao = body.descricao ? String(body.descricao).trim() : null;
    if (body.valor !== undefined && body.valor !== "") patch.valor = String(parseMoney(body.valor));
    if (body.dataEmissao !== undefined) patch.dataEmissao = body.dataEmissao || null;
    if (body.observacoes !== undefined) patch.observacoes = body.observacoes ? String(body.observacoes).trim() : null;
    if (pdf) {
      patch.pdfFilename = pdf.filename;
      patch.pdfOriginalName = pdf.originalname;
    } else if (removePdf) {
      patch.pdfFilename = null;
      patch.pdfOriginalName = null;
    }
    if (xml) {
      patch.xmlFilename = xml.filename;
      patch.xmlOriginalName = xml.originalname;
    } else if (removeXml) {
      patch.xmlFilename = null;
      patch.xmlOriginalName = null;
    }

    await nota.update(patch);

    if ((pdf || removePdf) && previousPdf && previousPdf !== nota.pdfFilename) removeStoredFile(Number(companyId), previousPdf);
    if ((xml || removeXml) && previousXml && previousXml !== nota.xmlFilename) removeStoredFile(Number(companyId), previousXml);

    const full = await FinanceiroNotaFiscal.findByPk(nota.id, { include: includes });
    return res.status(200).json(serialize(full || nota));
  } catch (err: any) {
    cleanupUploads(files, Number(companyId));
    if (err instanceof Yup.ValidationError) throw new AppError(err.message, 400);
    if (err instanceof AppError) throw err;
    logger.error(`[NotasFiscais] erro ao atualizar nota ${nota.id}: ${err?.message || err}`);
    throw new AppError("ERR_NOTA_UPDATE", 500);
  }
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const nota = await FinanceiroNotaFiscal.findOne({ where: { id: Number(req.params.id), companyId } });
  if (!nota) throw new AppError("ERR_NOTA_NOT_FOUND", 404);

  const { pdfFilename, xmlFilename } = nota;
  await nota.destroy();
  removeStoredFile(Number(companyId), pdfFilename);
  removeStoredFile(Number(companyId), xmlFilename);

  return res.status(200).json({ id: Number(req.params.id) });
};
