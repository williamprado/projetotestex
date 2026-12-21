import crypto from "crypto";
import OpenAI from "openai";
import { QueryTypes } from "sequelize";
import AppError from "../../errors/AppError";
import sequelize from "../../database";
import CompanyKnowledgeSource from "../../models/CompanyKnowledgeSource";
import { resolveAIProviderConfig, registerAIUsage } from "../AIProviderService/AIProviderService";
import { consumeCredit } from "../AiCreditService/AiCreditService";
import { extractKnowledgeLinkText } from "../KnowledgeBaseService/KnowledgeBaseProcessor";
import { extractKnowledgeSiteText } from "./CompanyKnowledgeCrawler";
import { buildCompanyKnowledgeTableChunks } from "../../helpers/companyKnowledgeTableIndex";

const MODEL = "text-embedding-3-small";
const DIMENSIONS = 1536;
const CHUNK_SIZE = 1200;
const CHUNK_OVERLAP = 150;
const MAX_INDEXED_CONTENT = 105000;
const vectorLiteral = (values: number[]) => `[${values.join(",")}]`;

const getEmbeddingClient = async (companyId: number, input: string | string[], timeoutMs = 30000, surface = "unknown") => {
  const config = await resolveAIProviderConfig({ companyId, provider: "openai", requestType: "rag_embedding" });
  if (config.provider !== "openai") throw new AppError("A indexação semântica requer uma chave OpenAI configurada.", 400);
  const credits = config.shouldConsumeCredits ? 1 : 0;
  if (credits) await consumeCredit(companyId);
  const client = new OpenAI({ apiKey: config.apiKey, maxRetries: 0, timeout: Math.max(500, Math.min(timeoutMs, 30000)) });
  try {
    const result = await client.embeddings.create({ model: MODEL, input });
    const embeddings = result.data.map(item => item.embedding);
    if (!embeddings.length || embeddings.some(value => value.length !== DIMENSIONS || value.some(n => !Number.isFinite(n)))) throw new Error("INVALID_EMBEDDING");
    await registerAIUsage({ companyId, provider: "openai", usageMode: config.usageMode, requestType: "rag_embedding", model: MODEL, status: "success", creditsConsumed: credits, metadata: { inputs: embeddings.length, surface } });
    return embeddings;
  } catch {
    await registerAIUsage({ companyId, provider: "openai", usageMode: config.usageMode, requestType: "rag_embedding", model: MODEL, status: "error", errorCode: "EMBEDDING_FAILED", creditsConsumed: credits, metadata: { surface } });
    throw new AppError("Não foi possível gerar embeddings para a base de conhecimento.", 502);
  }
};

const splitIntoChunks = (text: string): string[] => {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const chunks: string[] = [];
  for (let start = 0; start < normalized.length; start += CHUNK_SIZE - CHUNK_OVERLAP) {
    const chunk = normalized.slice(start, start + CHUNK_SIZE).trim();
    if (chunk) chunks.push(chunk);
    if (start + CHUNK_SIZE >= normalized.length) break;
  }
  return chunks;
};

export const reindexCompanyKnowledgeSource = async (companyId: number, sourceId: number, expectedUpdatedAt?: Date, finalAttempt = true) => {
  const source = await CompanyKnowledgeSource.findOne({ where: { id: sourceId, companyId, active: true } });
  if (!source) throw new AppError("Fonte ativa não encontrada nesta empresa.", 404);
  const version = expectedUpdatedAt || source.updatedAt;
  if (new Date(version).getTime() !== new Date(source.updatedAt).getTime())
    return { sourceId, chunks: 0, stale: true };
  const [claimed] = await CompanyKnowledgeSource.update({
    knowledgeIndexStatus: "processing", knowledgeIndexError: null
  }, { where: { id: sourceId, companyId, active: true, updatedAt: version, knowledgeIndexStatus: "pending" }, silent: true });
  if (!claimed) return { sourceId, chunks: 0, stale: true };
  let transaction: any;
  try {
    const content = source.type === "link"
      ? source.metadata?.crawlEnabled === true
        ? await extractKnowledgeSiteText(String(source.url || ""), Number(source.metadata?.maxPages || 5))
        : await extractKnowledgeLinkText(String(source.url || ""), 15000)
      : source.content;
    if (!content?.trim()) throw new AppError("Não foi possível extrair texto desta fonte. Verifique a URL pública ou o conteúdo do documento.", 422);
    const boundedContent = content.slice(0, MAX_INDEXED_CONTENT);
    const rowChunks = source.type === "table" ? buildCompanyKnowledgeTableChunks(boundedContent, source.metadata?.tableIndex) : null;
    const chunks = rowChunks || splitIntoChunks(boundedContent);
    const maxChunks = rowChunks ? 650 : 100;
    if (!chunks.length || chunks.length > maxChunks) throw new AppError(`Esta fonte não contém trechos indexáveis ou excede o limite de ${maxChunks} trechos.`, 413);
    const embeddings = await getEmbeddingClient(companyId, chunks, 30000, "knowledge_index");
    const contentHash = crypto.createHash("sha256").update(boundedContent).digest("hex");
    transaction = await sequelize.transaction();
    const current = await CompanyKnowledgeSource.findOne({
      where: { id: sourceId, companyId, active: true, updatedAt: version },
      transaction,
      lock: transaction.LOCK.UPDATE
    });
    if (!current) {
      await transaction.rollback();
      return { sourceId, chunks: 0, stale: true };
    }
    await sequelize.query("DELETE FROM company_knowledge_chunks WHERE company_id = :companyId AND source_id = :sourceId", {
      replacements: { companyId, sourceId }, transaction
    });
    for (let index = 0; index < chunks.length; index += 1) {
      await sequelize.query(`INSERT INTO company_knowledge_chunks
        (company_id, source_id, chunk_index, content, content_hash, embedding, embedding_model, source_updated_at)
        VALUES (:companyId, :sourceId, :index, :content, :hash, :embedding::vector, :model, :updatedAt)`, {
        replacements: { companyId, sourceId, index, content: chunks[index], hash: contentHash, embedding: vectorLiteral(embeddings[index]), model: MODEL, updatedAt: source.updatedAt }, transaction
      });
    }
    await current.update({ knowledgeIndexStatus: "ready", knowledgeIndexError: null, knowledgeIndexedAt: new Date() }, { transaction, silent: true });
    await transaction.commit();
    return { sourceId, chunks: chunks.length, indexedAt: new Date().toISOString() };
  } catch (error) {
    if (transaction && !transaction.finished) await transaction.rollback();
    const statusCode = Number((error as any)?.statusCode || 0);
    const permanentFailure = (statusCode >= 400 && statusCode < 500) || finalAttempt;
    await CompanyKnowledgeSource.update({
      knowledgeIndexStatus: permanentFailure ? "failed" : "pending",
      knowledgeIndexError: permanentFailure
        ? (error instanceof AppError ? error.message : "Falha técnica ao indexar a fonte. Tente novamente ou contate o suporte.")
        : "Falha temporária ao indexar. Uma nova tentativa será feita automaticamente."
    }, { where: { id: sourceId, companyId, updatedAt: version } }).catch(() => undefined);
    throw error;
  }
};

export const searchCompanyKnowledge = async (companyId: number, query: string, limit = 5, timeoutMs = 30000, surface = "chat") => {
  const normalized = String(query || "").trim().slice(0, 4000);
  if (!normalized) return [];
  const indexExists: any[] = await sequelize.query(`SELECT 1
    FROM company_knowledge_chunks c
    INNER JOIN "CompanyKnowledgeSources" s ON s.id = c.source_id AND s."companyId" = c.company_id
      AND s.active = true AND c.source_updated_at = s."updatedAt"
    WHERE c.company_id = :companyId AND c.embedding_model = :model LIMIT 1`, {
    replacements: { companyId, model: MODEL }, type: QueryTypes.SELECT
  });
  if (!indexExists.length) return [];
  const embeddings = await getEmbeddingClient(companyId, normalized, timeoutMs, surface);
  return sequelize.query(`SELECT s.id AS "sourceId", s.title, s.type, s.url,
      c.content, 1 - (c.embedding <=> :embedding::vector) AS similarity
    FROM company_knowledge_chunks c
    INNER JOIN "CompanyKnowledgeSources" s ON s.id = c.source_id
      AND s."companyId" = c.company_id AND s.active = true
    WHERE c.company_id = :companyId AND c.embedding_model = :model
      AND c.source_updated_at = s."updatedAt"
    ORDER BY c.embedding <=> :embedding::vector
    LIMIT :limit`, {
    replacements: { companyId, embedding: vectorLiteral(embeddings[0]), model: MODEL, limit: Math.max(1, Math.min(8, limit)) },
    type: QueryTypes.SELECT
  });
};

/** Evaluator variant: ranks unique sources by their best matching chunk. */
export const searchCompanyKnowledgeBySource = async (companyId: number, query: string, limit = 5) => {
  const normalized = String(query || "").trim().slice(0, 4000);
  if (!normalized) return [];
  const indexExists: any[] = await sequelize.query(`SELECT 1
    FROM company_knowledge_chunks c
    INNER JOIN "CompanyKnowledgeSources" s ON s.id = c.source_id AND s."companyId" = c.company_id
      AND s.active = true AND c.source_updated_at = s."updatedAt"
    WHERE c.company_id = :companyId AND c.embedding_model = :model LIMIT 1`, {
    replacements: { companyId, model: MODEL }, type: QueryTypes.SELECT
  });
  if (!indexExists.length) return [];
  const embeddings = await getEmbeddingClient(companyId, normalized, 10000, "knowledge_evaluation");
  return sequelize.query(`WITH ranked_sources AS (
      SELECT s.id AS "sourceId", s.title, s.type, s.url, c.content,
        1 - (c.embedding <=> :embedding::vector) AS similarity,
        ROW_NUMBER() OVER (PARTITION BY s.id ORDER BY c.embedding <=> :embedding::vector) AS source_rank
      FROM company_knowledge_chunks c
      INNER JOIN "CompanyKnowledgeSources" s ON s.id = c.source_id
        AND s."companyId" = c.company_id AND s.active = true
      WHERE c.company_id = :companyId AND c.embedding_model = :model
        AND c.source_updated_at = s."updatedAt"
    )
    SELECT "sourceId", title, type, url, content, similarity
    FROM ranked_sources WHERE source_rank = 1
    ORDER BY similarity DESC LIMIT :limit`, {
    replacements: {
      companyId, embedding: vectorLiteral(embeddings[0]), model: MODEL,
      limit: Math.max(1, Math.min(5, limit))
    },
    type: QueryTypes.SELECT
  });
};

export const getCompanyKnowledgeIndexStatus = async (companyId: number) => sequelize.query(`
  SELECT s.id AS "sourceId", s.title, s.type, s.active,
    s."knowledgeIndexStatus" AS "indexStatus",
    s."knowledgeIndexError" AS "indexError",
    s."knowledgeIndexedAt" AS "indexedAt",
    COUNT(c.id)::int AS "indexedChunks",
    (COUNT(c.id) > 0 AND MAX(c.source_updated_at) = s."updatedAt") AS indexed
  FROM "CompanyKnowledgeSources" s
  LEFT JOIN company_knowledge_chunks c ON c.company_id = s."companyId" AND c.source_id = s.id
  WHERE s."companyId" = :companyId
  GROUP BY s.id, s.title, s.type, s.active, s."updatedAt", s."knowledgeIndexStatus", s."knowledgeIndexError", s."knowledgeIndexedAt"
  ORDER BY s."updatedAt" DESC, s.id DESC`, { replacements: { companyId }, type: QueryTypes.SELECT });
