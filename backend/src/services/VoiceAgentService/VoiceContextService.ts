import axios from "axios";
import { createHash } from "crypto";
import AppError from "../../errors/AppError";
import { getCategoryAiChain, resolveAIProviderConfig } from "../AIProviderService/AIProviderService";
import ListPromptToolSettingsService from "../PromptToolSettingService/ListPromptToolSettingsService";
import buildAgentActionInstructions from "../AgentActionService/BuildAgentActionInstructions";
import { resolveAgentKnowledgeBase } from "../CompanyKnowledgeService/CompanyKnowledgeService";
import { processKnowledgeBaseItems } from "../KnowledgeBaseService/KnowledgeBaseProcessor";
import resolveVoiceAgentPrompt from "./ResolveVoiceAgentPrompt";
import resolveVoiceKnowledgeMode from "./ResolveVoiceKnowledgeMode";

type ModelConfig = { provider: string; model: string; apiKey: string };
type ModelLimit = { contextWindow: number | null; contextSource: string; expires: number };
const limits = new Map<string, ModelLimit>();
const positiveLimit = (value: unknown): number | null =>
  Number.isSafeInteger(value) && Number(value) > 0 && Number(value) <= 10000000 ? Number(value) : null;

// Metadata only, with bounded requests and a key-scoped cache. No completions or credits.
const modelLimit = async (config: ModelConfig): Promise<ModelLimit> => {
  const key = `${config.provider}:${config.model}:${createHash("sha256").update(config.apiKey).digest("hex")}`;
  const cached = limits.get(key);
  if (cached && cached.expires > Date.now()) return cached;
  let contextWindow: number | null = null;
  let contextSource = "unknown";
  if (config.provider === "groq") {
    try {
      const { data } = await axios.get(`https://api.groq.com/openai/v1/models/${encodeURIComponent(config.model)}`, {
        headers: { Authorization: `Bearer ${config.apiKey}` }, timeout: 2500,
        maxContentLength: 65536, maxRedirects: 0
      });
      contextWindow = positiveLimit(data?.context_window);
      if (contextWindow) contextSource = "provider";
    } catch (_) { /* Unknown limits remain visible; provider errors are handled at execution. */ }
    // Verified provider metadata; keeps this known small model protected during metadata outages.
    if (!contextWindow && config.model === "allam-2-7b") {
      contextWindow = 4096;
      contextSource = "catalog";
    }
  }
  const result = { contextWindow, contextSource, expires: Date.now() + (contextWindow ? 300000 : 30000) };
  if (limits.size >= 128) limits.delete(limits.keys().next().value as string);
  limits.set(key, result);
  return result;
};

export const voiceMessages = (agent: any, history: Array<{ role: string; content: string }> = [], transcript = "Olá.", allowedTools: string[] = []) => {
  const knowledge = (Array.isArray(agent.knowledgeBase) ? agent.knowledgeBase : [])
    .filter((entry: any) => entry && entry.active !== false).slice(0, 20);
  const actionInstructions = buildAgentActionInstructions(allowedTools, "voice");
  return {
    systemMsg: `${resolveVoiceAgentPrompt(agent)}\nResponda somente JSON: {"text":"...","intent":"conversation|handoff|end_call","handoff":false,"end_call":false,"crm":{},"appointment":null}.\nNunca escreva texto, comentários ou blocos de código fora do JSON.\n${actionInstructions}\nBase de conhecimento: ${JSON.stringify(knowledge)}`,
    userMsg: `${history.map(item => `${item.role}: ${item.content}`).join("\n")}\nuser: ${transcript}`.slice(-12000),
    maxOutputTokens: Math.max(1, Math.min(Math.floor(Number(agent.maxTokens)) || 180, 1000))
  };
};

export const inspectVoiceContext = async (config: ModelConfig, systemMsg: string, userMsg: string, maxOutputTokens: number) => {
  const limit = await modelLimit(config);
  // Conservative multilingual estimate, not a provider-specific tokenizer.
  const estimatedInputTokens = Math.ceil(Buffer.byteLength(systemMsg + userMsg, "utf8") / 3) + 16;
  return {
    provider: config.provider, model: config.model, contextWindow: limit.contextWindow,
    contextSource: limit.contextSource, estimatedInputTokens, maxOutputTokens,
    contextFits: limit.contextWindow ? estimatedInputTokens + maxOutputTokens <= limit.contextWindow : null
  };
};

export const assertVoiceContext = async (config: ModelConfig, systemMsg: string, userMsg: string, maxOutputTokens: number) => {
  const context = await inspectVoiceContext(config, systemMsg, userMsg, maxOutputTokens);
  if (context.contextFits === false) throw new AppError(
    `O contexto estimado do agente (${context.estimatedInputTokens} tokens de entrada + ${maxOutputTokens} de resposta) supera o limite de ${context.contextWindow} do modelo ${config.model}. Reduza as instruções/base/histórico ou peça ao administrador um modelo com contexto maior. A contagem é aproximada.`, 422
  );
  return context;
};

export const prepareVoiceRuntime = async (companyId: number, agent: any, history: Array<{ role: string; content: string }> = [], transcript = "Olá.") => {
  if (!Number.isSafeInteger(companyId) || companyId <= 0 || Number(agent.companyId) !== companyId)
    throw new AppError("Agente de voz não encontrado.", 404);
  const voiceAi = agent.config?.voiceAgent || {};
  const resolved = await resolveAIProviderConfig({
    companyId,
    requestType: "external_agent",
    promptUsageMode: voiceAi.aiUsageMode || "company_default",
    provider: voiceAi.aiUsageMode === "own" ? voiceAi.provider : null,
    model: voiceAi.aiUsageMode === "own" ? voiceAi.model : null
  });
  const allowedTools = await ListPromptToolSettingsService({ companyId, promptId: agent.id, surface: "voice" }) || [];
  const knowledgeBase = await resolveAgentKnowledgeBase(
    companyId,
    resolveVoiceKnowledgeMode(agent),
    agent.knowledgeBase,
    transcript,
    { limit: 3, timeoutMs: 1200, surface: "voice" }
  );
  const linkSources = knowledgeBase.filter((item: any) => item?.active !== false && item.type === "link" && item.url);
  const processedLinks = await processKnowledgeBaseItems(linkSources.slice(0, 1), {
    companyId,
    maxLinkCharacters: 1800,
    maxLinkFetchMs: 1200
  });
  const voiceKnowledge = [
    ...knowledgeBase.filter((item: any) => item?.active !== false && !(item.type === "link" && item.url)),
    ...processedLinks
  ].slice(0, 12);
  const messages = voiceMessages({ ...agent, knowledgeBase: voiceKnowledge }, history, transcript, allowedTools);
  const context = await inspectVoiceContext(resolved, messages.systemMsg, messages.userMsg, messages.maxOutputTokens);
  const chain = await getCategoryAiChain("audio");
  return {
    resolved, ...messages, chain,
    runtime: { ...context, usageMode: resolved.usageMode, audioProviders: chain.map(entry => entry.provider) }
  };
};

export const voiceExecutionError = (error: any, config?: { provider: string; model: string }): AppError => {
  if (error instanceof AppError) return error;
  const status = Number(error?.status || error?.statusCode || error?.response?.status || 0);
  const message = String(error?.error?.message || error?.response?.data?.error?.message || error?.message || "");
  if (message === "NO_CREDITS") return new AppError("Créditos de IA insuficientes para realizar o teste.", 402);
  if (message === "global_ai_provider_not_configured") return new AppError("Configure o provedor de IA no Super Admin antes de testar o agente.", 503);
  if ([400, 413, 422].includes(status) && /reduce.*length|context.{0,30}(length|window)|too many tokens|prompt.{0,20}too long|token.{0,20}limit/i.test(message))
    return new AppError(`O provedor recusou o contexto por exceder o limite do modelo ${config?.model || "configurado"}. Reduza as instruções/base/histórico ou revise o modelo com o administrador.`, 422);
  if (error?.code === "SPEECH_CHAIN_EXHAUSTED")
    return new AppError("A IA respondeu, mas a geração de áudio falhou. Verifique a configuração de voz e os provedores de áudio.", 503);
  if (status === 429) return new AppError("O provedor de IA atingiu um limite de uso. Aguarde ou revise a contingência com o administrador.", 503);
  if ([401, 403].includes(status)) return new AppError("O provedor de IA recusou a autenticação. Peça ao administrador para revisar a credencial configurada.", 503);
  if (status === 400 || status === 422) return new AppError("O provedor recusou a configuração do teste. Revise o modelo e seus parâmetros com o administrador.", 422);
  return new AppError("Não foi possível concluir o teste de voz. Verifique a disponibilidade da IA e dos serviços de áudio.", 502);
};
