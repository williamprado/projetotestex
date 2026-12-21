import { QueryTypes } from "sequelize";
import sequelize from "../../database";
import { resolveAIProviderConfig } from "../AIProviderService/AIProviderService";
import logger from "../../utils/logger";

// Embedding é melhor-esforço: exige chave OpenAI (mesmo padrão do RAG externo).
// Sem chave, a memória funciona com busca textual (ILIKE) — nunca bloqueia o fluxo.
const createEmbedding = async (
  companyId: number,
  content: string
): Promise<number[] | null> => {
  try {
    const resolved = await resolveAIProviderConfig({
      companyId,
      provider: "openai",
      requestType: "copilot"
    });
    if (resolved.provider !== "openai") return null;

    const { default: OpenAI } = await import("openai");
    const openai = new OpenAI({ apiKey: resolved.apiKey });
    const response = await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: content.slice(0, 8000)
    });
    return response.data[0].embedding;
  } catch (err: any) {
    logger.warn(
      `[AiCopilotMemory] Embedding indisponível para company ${companyId}: ${err?.message}`
    );
    return null;
  }
};

const vectorLiteral = (embedding: number[]) => `[${embedding.join(",")}]`;

// agent_key NULL = memória da empresa (compartilhada por todos os agentes).
// O agente "geral" é o orquestrador: tudo que ele salva é memória da empresa.
const normalizeAgentKey = (agentKey?: string | null): string | null => {
  const key = String(agentKey || "").trim().slice(0, 64);
  if (!key || key === "geral") return null;
  return key;
};

export interface CopilotMemory {
  id: number;
  content: string;
  createdAt: string;
  agentKey?: string | null;
  similarity?: number;
}

export const saveMemory = async (
  companyId: number,
  content: string,
  userId?: number | null,
  agentKey?: string | null
): Promise<CopilotMemory> => {
  const trimmed = content.trim().slice(0, 2000);
  const scopedAgentKey = normalizeAgentKey(agentKey);
  const embedding = await createEmbedding(companyId, trimmed);

  const rows = await sequelize.query(
    `INSERT INTO ai_copilot_memories (company_id, agent_key, content, embedding, created_by_user_id, created_at, updated_at)
     VALUES (:companyId, :agentKey, :content, ${embedding ? ":embedding::vector" : "NULL"}, :userId, now(), now())
     RETURNING id, content, agent_key as "agentKey", created_at as "createdAt"`,
    {
      replacements: {
        companyId,
        agentKey: scopedAgentKey,
        content: trimmed,
        ...(embedding ? { embedding: vectorLiteral(embedding) } : {}),
        userId: userId || null
      },
      type: QueryTypes.SELECT
    }
  );

  return rows[0] as CopilotMemory;
};

// Escopo de leitura:
// - agente específico: memória da empresa (agent_key NULL) + memórias dele;
// - "geral"/sem agente: todas as memórias da empresa (orquestrador tem visão
//   completa da operação).
const agentScopeClause = (agentKey?: string | null): string => {
  const scopedAgentKey = normalizeAgentKey(agentKey);
  if (!scopedAgentKey) return "";
  return "AND (agent_key IS NULL OR agent_key = :agentKey)";
};

export const searchMemories = async (
  companyId: number,
  query: string,
  limit = 5,
  agentKey?: string | null
): Promise<CopilotMemory[]> => {
  const embedding = await createEmbedding(companyId, query);
  const scope = agentScopeClause(agentKey);
  const scopedAgentKey = normalizeAgentKey(agentKey);
  const scopeReplacements = scopedAgentKey ? { agentKey: scopedAgentKey } : {};

  if (embedding) {
    const rows = await sequelize.query(
      `SELECT id, content, agent_key as "agentKey", created_at as "createdAt",
              1 - (embedding <=> :embedding::vector) AS similarity
       FROM ai_copilot_memories
       WHERE company_id = :companyId AND embedding IS NOT NULL ${scope}
       ORDER BY embedding <=> :embedding::vector
       LIMIT :limit`,
      {
        replacements: {
          companyId,
          embedding: vectorLiteral(embedding),
          limit,
          ...scopeReplacements
        },
        type: QueryTypes.SELECT
      }
    );
    if ((rows as any[]).length > 0) return rows as CopilotMemory[];
  }

  // Fallback textual (sem embedding ou sem resultados vetoriais)
  const words = query
    .split(/\s+/)
    .map(word => word.trim())
    .filter(word => word.length >= 3)
    .slice(0, 5);
  const pattern = `%${(words[0] || query).replace(/[%_]/g, "")}%`;

  const rows = await sequelize.query(
    `SELECT id, content, agent_key as "agentKey", created_at as "createdAt"
     FROM ai_copilot_memories
     WHERE company_id = :companyId ${scope} AND content ILIKE :pattern
     ORDER BY created_at DESC
     LIMIT :limit`,
    {
      replacements: { companyId, pattern, limit, ...scopeReplacements },
      type: QueryTypes.SELECT
    }
  );

  return rows as CopilotMemory[];
};

export const listMemories = async (
  companyId: number,
  limit = 100,
  agentKey?: string | null
): Promise<CopilotMemory[]> => {
  const scope = agentScopeClause(agentKey);
  const scopedAgentKey = normalizeAgentKey(agentKey);
  const rows = await sequelize.query(
    `SELECT id, content, agent_key as "agentKey", created_at as "createdAt"
     FROM ai_copilot_memories
     WHERE company_id = :companyId ${scope}
     ORDER BY created_at DESC
     LIMIT :limit`,
    {
      replacements: {
        companyId,
        limit,
        ...(scopedAgentKey ? { agentKey: scopedAgentKey } : {})
      },
      type: QueryTypes.SELECT
    }
  );
  return rows as CopilotMemory[];
};

export const getRecentMemories = async (
  companyId: number,
  limit = 5,
  agentKey?: string | null
): Promise<CopilotMemory[]> => listMemories(companyId, limit, agentKey);

export const deleteMemory = async (
  companyId: number,
  memoryId: number
): Promise<boolean> => {
  const [, meta]: any = await sequelize.query(
    `DELETE FROM ai_copilot_memories WHERE id = :memoryId AND company_id = :companyId`,
    { replacements: { memoryId, companyId } }
  );
  return (meta?.rowCount ?? 0) > 0;
};
