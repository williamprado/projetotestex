import * as Yup from "yup";
import { Op } from "sequelize";
import AppError from "../../errors/AppError";
import CompanyKnowledgeSource from "../../models/CompanyKnowledgeSource";
import { isSafeWebhookUrl } from "../../helpers/isSafeWebhookUrl";
import CompanyProfile from "../../models/CompanyProfile";
import { buildCompanyKnowledgeItem } from "../CompanyProfileService/CompanyProfileService";
import { extractPdfText } from "../../helpers/extractPdfText";
import { parseKnowledgeCsv } from "../../helpers/parseKnowledgeCsv";
import { parseKnowledgeXlsx } from "../../helpers/parseKnowledgeXlsx";
import { createCompanyKnowledgeTableIndex } from "../../helpers/companyKnowledgeTableIndex";
import { enqueueCompanyKnowledgeIndex } from "./CompanyKnowledgeIndexQueueService";

const sourceSchema = Yup.object({
  type: Yup.string().oneOf(["text", "link", "pdf", "faq", "table"]).required(),
  title: Yup.string().trim().required().max(255),
  content: Yup.string().max(100000).nullable(),
  url: Yup.string().trim().max(2048).nullable(),
  metadata: Yup.object({
    fileName: Yup.string().max(255),
    pageCount: Yup.number().integer().min(0).max(100000),
    extractedPages: Yup.number().integer().min(0).max(20),
    rowCount: Yup.number().integer().min(0).max(500),
    columnCount: Yup.number().integer().min(0).max(30),
    truncated: Yup.boolean(),
    crawlEnabled: Yup.boolean(),
    maxPages: Yup.number().integer().min(1).max(5),
    googleSheets: Yup.object({
      spreadsheetId: Yup.string().matches(/^[A-Za-z0-9_-]{10,200}$/).required(),
      sheetName: Yup.string().trim().max(100).required(),
      importedAt: Yup.string().max(40).required()
    }).noUnknown(true),
    tableIndex: Yup.object({
      version: Yup.number().oneOf([1]).required(),
      contentHash: Yup.string().matches(/^[a-f0-9]{64}$/).required(),
      headers: Yup.array().of(Yup.string().trim().min(1).max(255)).min(1).max(30).required(),
      rows: Yup.array().of(Yup.array().of(Yup.string().max(100000)).max(30).required()).min(1).max(500).required()
    }).noUnknown(true)
  }).noUnknown(true).nullable(),
  active: Yup.boolean()
}).test("source-payload", "Informe conteúdo ou URL HTTPS válida.", value => {
  if (value?.type === "text") return Boolean(String(value.content || "").trim()) && String(value.content || "").length <= 20000;
  if (value?.type === "pdf") return Boolean(String(value.content || "").trim()) && String(value.content || "").length <= 20000;
  if (value?.type === "faq") return Boolean(String(value.title || "").trim()) && Boolean(String(value.content || "").trim()) && String(value.content || "").length <= 20000;
  if (value?.type === "table") {
    const tableIndex: any = value.metadata?.tableIndex;
    if (tableIndex && Array.isArray(tableIndex.headers) && Array.isArray(tableIndex.rows)) {
      const tableSize = tableIndex.headers.reduce((sum: number, header: string) => sum + header.length, 0) +
        tableIndex.rows.reduce((total: number, row: string[]) => total + row.reduce((sum, cell) => sum + cell.length, 0), 0);
      if (tableSize > 100000) return false;
    }
    return Boolean(String(value.content || "").trim()) && String(value.content || "").length <= 100000;
  }
  if (value?.type !== "link" || !value.url) return false;
  try {
    return new URL(value.url).protocol === "https:" && isSafeWebhookUrl(value.url);
  } catch { return false; }
});

const serializeKnowledgeSource = (source: any) => {
  const result: any = source?.toJSON ? source.toJSON() : { ...source };
  if (result?.metadata) delete result.metadata.tableIndex;
  return result;
};

export const listCompanyKnowledge = async (companyId: number, search = "") => {
  if (!Number.isSafeInteger(companyId) || companyId < 1) throw new AppError("Empresa inválida.", 400);
  const query = String(search || "").trim().slice(0, 120);
  const sources = await CompanyKnowledgeSource.findAll({
    where: {
      companyId,
      ...(query ? { [Op.or]: [
        { title: { [Op.iLike]: `%${query}%` } },
        { content: { [Op.iLike]: `%${query}%` } },
        { url: { [Op.iLike]: `%${query}%` } }
      ] } : {})
    },
    order: [["updatedAt", "DESC"], ["id", "DESC"]],
    limit: 200
  });
  // Structured rows are duplicated in the canonical text and kept private from UI payloads.
  return sources.map(serializeKnowledgeSource);
};

export const saveCompanyKnowledge = async (
  companyId: number,
  input: Record<string, unknown>,
  sourceId?: number,
  options: { trustedTableIndex?: boolean } = {}
) => {
  if (!Number.isSafeInteger(companyId) || companyId < 1) throw new AppError("Empresa inválida.", 400);
  let value: any;
  try { value = await sourceSchema.validate(input, { abortEarly: false, stripUnknown: true }); }
  catch (error: any) { throw new AppError((error.errors || ["Revise os dados da fonte."]).join(" "), 400); }
  const source = sourceId
    ? await CompanyKnowledgeSource.findOne({ where: { id: sourceId, companyId } })
    : null;
  if (sourceId && !source) throw new AppError("Fonte de conhecimento não encontrada.", 404);
  const metadata = { ...(value.metadata ?? source?.metadata ?? {}) };
  // Only the CSV/XLSX/Sheets parsers may provide structured rows; never trust CRUD payloads.
  if (!options.trustedTableIndex) delete metadata.tableIndex;
  if (value.type === "table" && source?.type === "table" && !metadata.tableIndex && value.content.trim() === String(source.content || "").trim()) {
    if (source.metadata?.tableIndex) metadata.tableIndex = source.metadata.tableIndex;
  }
  if (!options.trustedTableIndex && (value.type !== "table" || value.content.trim() !== String(source?.content || "").trim())) delete metadata.tableIndex;
  const payload = {
    companyId,
    type: value.type,
    title: value.title.trim(),
    content: value.type === "text" || value.type === "pdf" || value.type === "faq" || value.type === "table" ? value.content.trim() : null,
    url: value.type === "link" ? value.url.trim() : null,
    metadata: Object.keys(metadata).length ? metadata : null,
    active: value.active !== false,
    knowledgeIndexStatus: value.active === false ? "not_indexed" : "pending",
    knowledgeIndexError: null
  };
  if (source) {
    await source.update(payload);
    await source.reload();
    if (source.active) await enqueueCompanyKnowledgeIndex(source);
    return serializeKnowledgeSource(await source.reload());
  }
  const created = await CompanyKnowledgeSource.create(payload);
  if (created.active) await enqueueCompanyKnowledgeIndex(created);
  return serializeKnowledgeSource(await created.reload());
};

export const uploadCompanyKnowledgeTable = async (
  companyId: number,
  file?: { buffer?: Buffer; originalname?: string; size?: number }
) => {
  if (!Number.isSafeInteger(companyId) || companyId < 1) throw new AppError("Empresa inválida.", 400);
  if (!file?.buffer?.length) throw new AppError("Selecione um arquivo CSV ou XLSX.", 400);
  const originalName = String(file.originalname || "");
  const isXlsx = /\.xlsx$/i.test(originalName);
  if (!isXlsx && !/\.csv$/i.test(originalName)) throw new AppError("Envie uma tabela CSV UTF-8 ou XLSX sem macros.", 415);
  try {
    const parsed = isXlsx ? await parseKnowledgeXlsx(file.buffer) : parseKnowledgeCsv(file.buffer);
    const fileName = originalName.replace(/[\\/\0-\x1f]/g, "_").slice(0, 255);
    return saveCompanyKnowledge(companyId, {
      type: "table",
      title: fileName.replace(/\.(csv|xlsx)$/i, "") || "Tabela",
      content: parsed.content,
      metadata: { fileName, rowCount: parsed.rowCount, columnCount: parsed.columnCount, tableIndex: createCompanyKnowledgeTableIndex(parsed) }
    }, undefined, { trustedTableIndex: true });
  } catch (error: any) {
    const code = String(error?.code || "");
    const message: Record<string, string> = {
      EMPTY_CSV: "O arquivo CSV está vazio.", CSV_TOO_LARGE: "O arquivo deve ter no máximo 15 MB.",
      EMPTY_XLSX: "O arquivo XLSX está vazio.", XLSX_TOO_LARGE: "O arquivo deve ter no máximo 15 MB.",
      INVALID_XLSX: "O XLSX está inválido, corrompido ou protegido por senha.", XLSX_LIMIT_EXCEEDED: "A planilha excede os limites seguros de leitura.",
      XLSX_MACRO_UNSUPPORTED: "Planilhas com macros não são aceitas.", XLSX_INVALID_XML: "O XML interno da planilha é inválido ou não permitido.",
      XLSX_NO_SHEET: "Não foi encontrada uma planilha legível no arquivo.", XLSX_EMPTY_TABLE: "A primeira aba não contém uma tabela com cabeçalho e dados.",
      XLSX_INVALID_RELATIONSHIP: "A estrutura de abas do arquivo XLSX não é válida.", XLSX_INVALID_SHARED_STRING: "A planilha contém referências de texto inválidas.",
      XLSX_INVALID_CELL_REFERENCE: "A planilha contém uma referência de célula inválida.",
      INVALID_CSV_ENCODING: "Salve a tabela como CSV UTF-8 e tente novamente.", CSV_TOO_MANY_COLUMNS: "A tabela pode ter no máximo 30 colunas.",
      XLSX_TOO_MANY_COLUMNS: "A tabela pode ter no máximo 30 colunas.", XLSX_TOO_MANY_ROWS: "A tabela pode ter no máximo 500 linhas de dados.",
      CSV_TOO_MANY_ROWS: "A tabela pode ter no máximo 500 linhas de dados.", CSV_CONTENT_TOO_LARGE: "O conteúdo da tabela excede o limite de 100 mil caracteres.",
      INVALID_CSV_QUOTES: "As aspas da tabela CSV estão inválidas.", CSV_EMPTY_TABLE: "A tabela não contém linhas de dados.",
      CSV_MISSING_HEADERS: "A primeira linha deve conter os nomes das colunas.", CSV_EMPTY_HEADER: "Todos os nomes das colunas precisam estar preenchidos.",
      CSV_DUPLICATE_HEADERS: "Os nomes das colunas devem ser únicos.", CSV_ROW_WIDTH_MISMATCH: "Uma linha contém valores além das colunas declaradas.",
      CSV_HEADER_TOO_LONG: "Os nomes das colunas podem ter no máximo 255 caracteres."
    };
    if (code) throw new AppError(message[code] || "Não foi possível processar esta tabela.", [
      "CSV_TOO_LARGE", "CSV_TOO_MANY_ROWS", "CSV_TOO_MANY_COLUMNS", "CSV_CONTENT_TOO_LARGE",
      "XLSX_TOO_LARGE", "XLSX_LIMIT_EXCEEDED", "XLSX_TOO_MANY_ROWS", "XLSX_TOO_MANY_COLUMNS"
    ].includes(code) ? 413 : 400);
    throw error;
  }
};

export const uploadCompanyKnowledgePdf = async (
  companyId: number,
  file?: { buffer?: Buffer; originalname?: string; size?: number; mimetype?: string }
) => {
  if (!Number.isSafeInteger(companyId) || companyId < 1) throw new AppError("Empresa inválida.", 400);
  if (!file?.buffer?.length) throw new AppError("Selecione um arquivo PDF.", 400);
  if (file.size && file.size > 15 * 1024 * 1024) throw new AppError("O PDF deve ter no máximo 15 MB.", 413);
  if (file.buffer.subarray(0, 1024).indexOf(Buffer.from("%PDF-")) < 0) throw new AppError("O arquivo enviado não é um PDF válido.", 400);

  let extracted;
  try { extracted = await extractPdfText(file.buffer, 20); }
  catch { throw new AppError("Não foi possível ler este PDF. Verifique se o arquivo não está corrompido.", 400); }
  const content = String(extracted.text || "").replace(/\u0000/g, "").trim();
  if (!content) throw new AppError("Este PDF não contém texto extraível. Documentos digitalizados exigem OCR, ainda não disponível.", 422);

  const fileName = String(file.originalname || "documento.pdf").replace(/[\\/\0-\x1f]/g, "_").slice(0, 255);
  return saveCompanyKnowledge(companyId, {
    type: "pdf",
    title: fileName.replace(/\.pdf$/i, "") || "Documento PDF",
    content: content.slice(0, 20000),
    metadata: {
      fileName,
      pageCount: extracted.numpages,
      extractedPages: Math.min(extracted.numpages || 20, 20),
      truncated: content.length > 20000 || extracted.numpages > 20
    }
  });
};

export const deleteCompanyKnowledge = async (companyId: number, sourceId: number) => {
  const deleted = await CompanyKnowledgeSource.destroy({ where: { id: sourceId, companyId } });
  if (!deleted) throw new AppError("Fonte de conhecimento não encontrada.", 404);
};

/** Resolve a base no ponto de uso; dados legados permanecem privados por padrão. */
export const resolveAgentKnowledgeBase = async (
  companyId: number,
  mode: string | null | undefined,
  privateItems: any[] | null | undefined,
  query?: string,
  retrievalOptions: { limit?: number; timeoutMs?: number; surface?: string } = {}
): Promise<any[]> => {
  if (mode !== "company") return Array.isArray(privateItems) ? privateItems : [];

  const [profile, sources] = await Promise.all([
    CompanyProfile.findOne({ where: { companyId } }),
    CompanyKnowledgeSource.findAll({
      where: { companyId, active: true },
      attributes: ["id", "type", "title", "content", "url", "active", "updatedAt"],
      order: [["updatedAt", "DESC"], ["id", "DESC"]],
      limit: 24
    })
  ]);
  const profileItem = buildCompanyKnowledgeItem(profile);
  if (query?.trim()) {
    try {
      const { searchCompanyKnowledge } = await import("./CompanyKnowledgeRagService");
      const matches: any[] = await searchCompanyKnowledge(
        companyId, query, retrievalOptions.limit || 5, retrievalOptions.timeoutMs || 30000,
        retrievalOptions.surface || "chat"
      );
      if (matches.length) {
        return [
          ...(profileItem ? [profileItem] : []),
          ...matches.map(match => ({
            id: `company-kb-${match.sourceId}`,
            // A retrieved URL chunk is already extracted text; don't fetch the page again per chat turn.
            type: "text",
            title: match.title,
            content: match.content,
            url: match.url || undefined,
            active: true,
            similarity: Number(match.similarity)
          }))
        ];
      }
    } catch {
      // Search must not interrupt a customer reply; use the existing bounded context as fallback.
    }
  }
  return [
    ...(profileItem ? [profileItem] : []),
    ...sources.map(source => ({
      id: `company-kb-${source.id}`,
      type: source.type,
      title: source.title,
      content: source.content || undefined,
      url: source.url || undefined,
      active: source.active,
      updatedAt: source.updatedAt?.toISOString?.() || String(source.updatedAt || "")
    }))
  ];
};
