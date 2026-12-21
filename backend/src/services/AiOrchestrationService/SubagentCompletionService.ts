import { QWEN_DEFAULT_MODEL } from "../AIProviderService/QwenChatClient";
import {
  AIProviderName,
  isRetryableProviderError,
  registerAIUsage,
  resolveAIProviderConfig,
  resolveRuntimeFallbackConfig
} from "../AIProviderService/AIProviderService";
import { runSingleCompletion } from "../AiExternalAgentServices/SystemPromptAiService";
import logger from "../../utils/logger";

// Chamada de IA dos subagentes e guardas (orquestrador, roteamento, idioma,
// anti-alucinação, agendamento, mídia). Usa a MESMA chave/provedor do agente
// que está atendendo (quando informado) e registra o uso sem consumir
// crédito extra: a conversa já paga 1 crédito na resposta principal.

export interface AiRuntime {
  provider: string;
  apiKey: string;
  model?: string | null;
  usageMode?: "system" | "own";
}

const DEFAULT_MODELS: Record<string, string> = {
  openai: "gpt-4o-mini",
  gemini: "gemini-2.0-flash",
  openrouter: "openai/gpt-4o-mini",
  qwen: QWEN_DEFAULT_MODEL,
  groq: "llama-3.3-70b-versatile",
  claude: "claude-haiku-4-5",
  nvidia: "meta/llama-3.3-70b-instruct"
};

interface CompletionOptions {
  temperature?: number;
  maxTokens?: number;
  requestType?: string;
  metadata?: Record<string, any>;
  // Sem runtime informado, resolve pelo provedor da empresa (modo agente).
  runtime?: AiRuntime | null;
  registerUsage?: boolean;
}

export const resolveRuntime = async (companyId: number, runtime?: AiRuntime | null, requestType = "agent"): Promise<AiRuntime> => {
  if (runtime?.apiKey && runtime.provider) return runtime;
  const resolved = await resolveAIProviderConfig({ companyId, requestType });
  return {
    provider: resolved.provider,
    apiKey: resolved.apiKey,
    model: resolved.model,
    usageMode: resolved.usageMode
  };
};

export const runSubagentCompletion = async (
  companyId: number,
  systemMsg: string,
  userMsg: string,
  options: CompletionOptions = {}
): Promise<{ text: string; provider: string; model: string }> => {
  const requestType = options.requestType || "ai_subagent";
  const runtime = await resolveRuntime(companyId, options.runtime, requestType);

  let provider = String(runtime.provider || "openai");
  let apiKey = String(runtime.apiKey || "");
  let model = String(runtime.model || "").trim() || DEFAULT_MODELS[provider] || "gpt-4o-mini";
  let failureTag = provider;
  const failed: string[] = [];

  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      const text = await runSingleCompletion(
        provider,
        apiKey,
        model,
        systemMsg,
        userMsg,
        options.temperature ?? 0.2,
        options.maxTokens ?? 700
      );
      if (options.registerUsage !== false) await registerAIUsage({
        companyId,
        provider,
        usageMode: runtime.usageMode || "system",
        requestType,
        model,
        status: "success",
        creditsConsumed: 0,
        metadata: { ...(options.metadata || {}), fallbackUsed: failed.length > 0 }
      }).catch(() => undefined);
      return { text: String(text || ""), provider, model };
    } catch (err: any) {
      if (!isRetryableProviderError(err)) {
        if (options.registerUsage !== false) await registerAIUsage({
          companyId,
          provider,
          usageMode: runtime.usageMode || "system",
          requestType,
          model,
          status: "error",
          errorCode: err?.message || "AI_ERROR",
          creditsConsumed: 0,
          metadata: options.metadata || {}
        }).catch(() => undefined);
        throw err;
      }
      failed.push(failureTag);
      const fallback = await resolveRuntimeFallbackConfig(failed);
      if (!fallback) throw err;
      logger.warn(
        `[AiSubagent] contingência companyId=${companyId} de=${provider} para=${fallback.provider} motivo=${err?.message}`
      );
      provider = fallback.provider as AIProviderName;
      apiKey = fallback.apiKey;
      model = String(fallback.model || "").trim() || DEFAULT_MODELS[provider] || "gpt-4o-mini";
      failureTag = fallback.failureTag || fallback.provider;
    }
  }
};

// Extrai o primeiro objeto JSON da resposta (com ou sem cerca markdown).
export const extractJson = (text: string): Record<string, any> | null => {
  const clean = String(text || "").replace(/```json\s*|```/gi, "").trim();
  try {
    const parsed = JSON.parse(clean);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    const match = clean.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      const parsed = JSON.parse(match[0]);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }
};
