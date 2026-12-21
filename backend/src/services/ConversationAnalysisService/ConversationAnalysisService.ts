import Ticket from "../../models/Ticket";
import Message from "../../models/Message";
import Contact from "../../models/Contact";
import ConversationAnalysis from "../../models/ConversationAnalysis";
import AppError from "../../errors/AppError";
import logger from "../../utils/logger";
import { runSubagentCompletion } from "../AiOrchestrationService/SubagentCompletionService";
import { consumeCredit, getCreditInfo } from "../AiCreditService/AiCreditService";
import { resolveAIProviderConfig, registerAIUsage } from "../AIProviderService/AIProviderService";
import { getIO } from "../../libs/socket";
import cache from "../../libs/cache";
import { acquireConversationAnalysisLock } from "./ConversationAnalysisLock";

interface AnalysisResultJSON {
  score: number;
  classification: "hot" | "warm" | "cold";
  sentiment: "positive" | "neutral" | "negative" | "mixed";
  summary: string;
  primaryIntent: string;
  nextAction: string;
  interests: string[];
  objections: string[];
  suggestedTags: string[];
}

export const analyzeConversation = async (
  ticketId: number,
  companyId: number,
  forceReanalysis = false
): Promise<ConversationAnalysis> => {
  const ticket = await Ticket.findOne({
    where: { id: ticketId, companyId },
    include: [{ model: Contact, as: "contact" }]
  });

  if (!ticket) {
    throw new AppError("Atendimento não encontrado.", 404);
  }

  // Obter últimas 50 mensagens
  const messages = await Message.findAll({
    where: { ticketId, companyId },
    order: [["createdAt", "DESC"]],
    limit: 50
  });

  if (!messages || messages.length === 0) {
    throw new AppError("Não há mensagens suficientes para analisar este atendimento.", 400);
  }

  messages.reverse();
  const lastMessage = messages[messages.length - 1];
  const lastMessageId = String(lastMessage.id || lastMessage.createdAt.getTime());

  const lockKey = `conversation-analysis:${companyId}:${ticketId}:${lastMessageId}`;
  const redis = cache.getRedisInstance();
  let analysisLock: { release: () => Promise<void> } | null = null;

  // Checar idempotência
  if (!forceReanalysis) {
    const existing = await ConversationAnalysis.findOne({
      where: { ticketId, companyId },
      order: [["createdAt", "DESC"]]
    });

    if (existing && existing.lastMessageId === lastMessageId) {
      return existing;
    }
  }

  // Validar entitlements e cota de IA
  const config = await resolveAIProviderConfig({
    companyId,
    requestType: "conversation_analysis"
  });

  if (config.usageMode === "system" && config.plan?.aiDailyCredits && config.plan.aiDailyCredits > 0) {
    const creditInfo = await getCreditInfo(companyId);
    if (!creditInfo.hasCredits) {
      throw new AppError("Empresa sem créditos de IA suficientes.", 402);
    }
  }

  // Formatar histórico de conversa
  const conversationHistory = messages
    .map(m => ({ fromMe: m.fromMe, body: String(m.body || "").replace(/\s+/g, " ").trim().slice(0, 2000) }))
    .filter(m => m.body)
    .map(m => `${m.fromMe ? "Atendente/Agente" : "Cliente"}: ${m.body}`)
    .join("\n")
    .slice(-30000);
  if (!conversationHistory) throw new AppError("Não há conteúdo textual para analisar este atendimento.", 400);

  const systemPrompt = `Você é um Analista de Inteligência Comercial e Lead Scoring especialista em CRM.
Sua missão é analisar o histórico de conversa entre a empresa e o cliente e retornar ESTRITAMENTE um objeto JSON válido no seguinte formato:

{
  "score": <número de 0 a 100 indicando a intenção de compra / engajamento>,
  "classification": <"hot" se score >= 70, "warm" se entre 40 e 69, "cold" se < 40>,
  "sentiment": <"positive", "neutral", "negative" ou "mixed">,
  "summary": "<resumo executivo da conversa em até 3 frases>",
  "primaryIntent": "<intenção principal do cliente, ex: cotação de produto X, suporte técnico, agendamento>",
  "nextAction": "<próxima ação recomendada para o vendedor/atendente fechar o negócio ou prosseguir>",
  "interests": ["<item 1>", "<item 2>"],
  "objections": ["<objeção 1 se houver>", "<objeção 2>"],
  "suggestedTags": ["<tag 1>", "<tag 2>"]
}

REGRA CRÍTICA: Responda APENAS com o JSON puro, sem marcação markdown (sem \`\`\`json), sem explicações antes ou depois.`;

  const userPrompt = `DADOS DO CLIENTE:
Nome: ${ticket.contact?.name || "Não informado"}
HISTÓRICO DA CONVERSA:
${conversationHistory}`;

  // Um lock distribuído e limitado impede duas réplicas de chamarem o provider
  // e debitarem crédito para a mesma versão da conversa.
  analysisLock = await acquireConversationAnalysisLock(redis, lockKey);
  if (!analysisLock) throw new AppError("Análise já está em andamento para este atendimento.", 429);

  // Revalida o cache depois de adquirir o lock: outra execução pode ter
  // terminado entre a primeira leitura e a aquisição.
  if (!forceReanalysis) {
    const existing = await ConversationAnalysis.findOne({ where: { ticketId, companyId, lastMessageId }, order: [["createdAt", "DESC"]] });
    if (existing) {
      await analysisLock.release();
      return existing;
    }
  }


  try {
    const completion = await runSubagentCompletion(companyId, systemPrompt, userPrompt, {
      temperature: 0.2,
      maxTokens: 1000,
      requestType: "conversation_analysis",
      metadata: { ticketId, contactId: ticket.contactId },
      runtime: { provider: config.provider, apiKey: config.apiKey, model: config.model, usageMode: config.usageMode },
      registerUsage: false
    });

    let jsonResult: AnalysisResultJSON;
    try {
      const cleanedText = completion.text.replace(/```json\s*|```/gi, "").trim();
      jsonResult = JSON.parse(cleanedText);
      if (!jsonResult || typeof jsonResult !== "object" || Array.isArray(jsonResult)) {
        throw new Error("Invalid analysis object");
      }
    } catch {
      logger.warn(`[ConversationAnalysisService] invalid provider response companyId=${companyId} ticketId=${ticketId}`);
      throw new AppError("A IA retornou uma análise inválida. Tente novamente.", 502);
    }
    const score = Number(jsonResult.score);
    const stringFields = [jsonResult.summary, jsonResult.primaryIntent, jsonResult.nextAction];
    const arrays = [jsonResult.interests, jsonResult.objections, jsonResult.suggestedTags];
    if (!Number.isFinite(score) || score < 0 || score > 100 ||
        !["hot", "warm", "cold"].includes(jsonResult.classification) ||
        !["positive", "neutral", "negative", "mixed"].includes(jsonResult.sentiment) ||
        stringFields.some(value => typeof value !== "string" || value.length > 2000) ||
        arrays.some(value => !Array.isArray(value) || value.length > 20 || value.some(item => typeof item !== "string" || item.length > 120))) {
      logger.warn(`[ConversationAnalysisService] schema validation failed companyId=${companyId} ticketId=${ticketId}`);
      throw new AppError("A IA retornou uma análise fora do formato esperado.", 502);
    }
    const classification = score >= 70 ? "hot" : score >= 40 ? "warm" : "cold";
    const sentiment = jsonResult.sentiment;

    // Persiste antes do débito para que uma falha de banco nunca cobre por um
    // resultado que não ficou disponível. O lock distribuído impede duplicata.
    const analysis = await ConversationAnalysis.create({
      ticketId,
      contactId: ticket.contactId,
      companyId,
      lastMessageId,
      score,
      classification,
      sentiment,
      summary: jsonResult.summary || "",
      primaryIntent: jsonResult.primaryIntent || "",
      nextAction: jsonResult.nextAction || "",
      interests: Array.isArray(jsonResult.interests) ? jsonResult.interests : [],
      objections: Array.isArray(jsonResult.objections) ? jsonResult.objections : [],
      suggestedTags: Array.isArray(jsonResult.suggestedTags) ? jsonResult.suggestedTags : [],
      providerUsed: completion.provider,
      modelUsed: completion.model,
      tokensUsed: null,
      creditsConsumed: 0
    });

    let creditsConsumed = 0;
    if (config.shouldConsumeCredits) {
      try {
        await consumeCredit(companyId, 1);
        creditsConsumed = 1;
        await analysis.update({ creditsConsumed });
      } catch (creditErr) {
        await analysis.destroy();
        if ((creditErr as Error)?.message === "NO_CREDITS") {
          throw new AppError("Empresa sem créditos de IA suficientes.", 402);
        }
        throw creditErr;
      }
    }

    // Registrar no AIUsageLog
    await registerAIUsage({
      companyId,
      provider: completion.provider,
      usageMode: config.usageMode,
      requestType: "conversation_analysis",
      model: completion.model,
      status: "success",
      creditsConsumed,
      metadata: { ticketId, analysisId: analysis.id }
    }).catch(() => undefined);

    // Emitir via Socket
    try {
      const io = getIO();
      io.to(String(ticketId)).emit("ticket-analysis", {
        action: "update",
        ticketId,
        analysis
      });
    } catch (socketErr) {
      logger.warn(`[ConversationAnalysisService] Falha ao emitir evento via Socket: ${socketErr}`);
    }

    return analysis;
  } catch (err: any) {
    logger.error(`[ConversationAnalysisService] failed companyId=${companyId} ticketId=${ticketId} code=${err?.statusCode || "AI_ERROR"}`);
    await registerAIUsage({
      companyId,
      provider: config.provider,
      usageMode: config.usageMode,
      requestType: "conversation_analysis",
      model: config.model,
      status: "error",
      errorCode: err instanceof AppError ? `HTTP_${err.statusCode}` : "AI_ERROR",
      creditsConsumed: 0,
      metadata: { ticketId }
    }).catch(() => undefined);
    if (err instanceof AppError) throw err;
    throw new AppError("Erro ao gerar inteligência de conversa.", err?.statusCode || 500);
  } finally {
    await analysisLock?.release().catch(() => undefined);
  }
};

export const getLatestAnalysis = async (
  ticketId: number,
  companyId: number
): Promise<ConversationAnalysis | null> => {
  return ConversationAnalysis.findOne({
    where: { ticketId, companyId },
    order: [["createdAt", "DESC"]]
  });
};
