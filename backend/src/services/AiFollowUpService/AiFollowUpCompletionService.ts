import { QWEN_DEFAULT_MODEL } from "../AIProviderService/QwenChatClient";
import {
  finalizeAIUsage,
  isRetryableProviderError,
  resolveAIProviderConfig,
  resolveRuntimeFallbackConfig
} from "../AIProviderService/AIProviderService";
import { runSingleCompletion } from "../AiExternalAgentServices/SystemPromptAiService";
import logger from "../../utils/logger";

// Chamada de IA do follow-up autônomo: resolve o provedor da empresa (modo
// sistema = configuração do superadmin com cadeia de contingência), roda a
// completion, aplica a contingência em erro elegível e registra o uso
// (1 crédito por análise no modo sistema).

const DEFAULT_MODELS: Record<string, string> = {
  openai: "gpt-4o-mini",
  gemini: "gemini-2.0-flash",
  openrouter: "openai/gpt-4o-mini",
  qwen: QWEN_DEFAULT_MODEL,
  groq: "llama-3.3-70b-versatile",
  claude: "claude-haiku-4-5",
  nvidia: "meta/llama-3.3-70b-instruct"
};

export interface CompletionResult {
  text: string;
  provider: string;
  model: string;
}

export const runAiFollowUpCompletion = async (
  companyId: number,
  systemMsg: string,
  userMsg: string,
  options: { temperature?: number; maxTokens?: number; requestType?: string; metadata?: Record<string, any> } = {}
): Promise<CompletionResult> => {
  const requestType = options.requestType || "ai_followup_analysis";
  const resolved = await resolveAIProviderConfig({ companyId, requestType: "agent" });

  let provider = String(resolved.provider);
  let apiKey = String(resolved.apiKey);
  let model = String(resolved.model || "").trim() || DEFAULT_MODELS[provider] || "gpt-4o-mini";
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
        options.temperature ?? 0.4,
        options.maxTokens ?? 900
      );
      await finalizeAIUsage({
        companyId,
        provider,
        usageMode: resolved.usageMode,
        requestType,
        model,
        status: "success",
        metadata: { ...(options.metadata || {}), fallbackUsed: failed.length > 0 }
      }).catch(() => undefined);
      return { text: String(text || ""), provider, model };
    } catch (err: any) {
      if (!isRetryableProviderError(err)) {
        await finalizeAIUsage({
          companyId,
          provider,
          usageMode: resolved.usageMode,
          requestType,
          model,
          status: "error",
          errorCode: err?.message || "AI_ERROR",
          metadata: options.metadata || {}
        }).catch(() => undefined);
        throw err;
      }
      failed.push(failureTag);
      const fallback = await resolveRuntimeFallbackConfig(failed);
      if (!fallback) throw err;
      logger.warn(
        `[AiFollowUp] contingência acionada companyId=${companyId} de=${provider} para=${fallback.provider} motivo=${err?.message}`
      );
      provider = fallback.provider;
      apiKey = fallback.apiKey;
      model = String(fallback.model || "").trim() || DEFAULT_MODELS[provider] || "gpt-4o-mini";
      failureTag = fallback.failureTag || fallback.provider;
    }
  }
};

// Extrai o primeiro objeto JSON de uma resposta de modelo (com ou sem cerca
// de markdown). Devolve null quando não há JSON válido.
export const extractJsonObject = (text: string): Record<string, any> | null => {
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
