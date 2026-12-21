import { createProviderChatClient, QWEN_BASE_URL, QWEN_DEFAULT_MODEL } from "../AIProviderService/QwenChatClient";
import {
  finalizeAIUsage,
  getCompanyAiSettings,
  resolveAIProviderConfig,
  resolveRuntimeFallbackConfig,
  getSystemProviderKey,
  type AIProviderName
} from "../AIProviderService/AIProviderService";
import { getCreditInfo } from "../AiCreditService/AiCreditService";
import AppError from "../../errors/AppError";
import logger from "../../utils/logger";

export interface VariationResult {
  message: string | null;
  reason: "ok" | "no_credits" | "error";
}

const getProviderBaseURL = (provider: string): string | undefined => {
  if (provider === "qwen") return QWEN_BASE_URL;
  if (provider === "openrouter") return "https://openrouter.ai/api/v1";
  if (provider === "groq") return "https://api.groq.com/openai/v1";
  if (provider === "nvidia") return "https://integrate.api.nvidia.com/v1";
  return undefined;
};

const getProviderDefaultModel = (provider: string, model?: string | null): string => {
  if (model && model.trim()) return model.trim();
  if (provider === "nvidia") return "nvidia/nemotron-3-super-120b-a12b";
  if (provider === "groq") return "llama-3.1-70b-versatile";
  if (provider === "qwen") return QWEN_DEFAULT_MODEL;
  if (provider === "openrouter") return "deepseek/deepseek-chat-v3.1:free";
  if (provider === "gemini") return "gemini-1.5-flash";
  return "gpt-4o-mini";
};

const CAMPAIGN_AI_SYSTEM_PROMPT = `Você é um assistente especializado em marketing conversacional para WhatsApp.

Sua tarefa é criar variações atraentes e persuasivas de uma mensagem comercial fornecida pelo usuário.

Regras obrigatórias:
- Preserve o contexto, tom e a intenção da mensagem original
- Não invente preços, promoções ou promessas que não estejam na mensagem base
- Não use linguagem agressiva, spam ou enganosa
- Preserve EXATAMENTE todas as variáveis dinâmicas presentes na mensagem original, como {{ms}}, {{firstName}}, {{name}}, {{number}}, {{email}}, {{date}}, {{hour}} — nunca as remova, traduza ou altere
- Preserve e use emojis expressivos e naturais adequados para WhatsApp (não remova emojis presentes na mensagem base)
- Mantenha as mensagens objetivas, adequadas para WhatsApp (máximo 300 caracteres cada)
- Varie estrutura de frases, saudações, palavras e chamada para ação
- Retorne SOMENTE um array JSON com as variações, sem nenhum texto adicional
- Formato exato: ["mensagem1", "mensagem2", "mensagem3", "mensagem4", "mensagem5"]`;

const executeAICompletion = async (
  provider: string,
  apiKey: string,
  modelName: string | null | undefined,
  systemPrompt: string,
  userPrompt: string
): Promise<string> => {
  const baseURL = getProviderBaseURL(provider);
  const model = getProviderDefaultModel(provider, modelName);

  if (provider === "gemini") {
    const { GoogleGenerativeAI } = await import("@google/generative-ai");
    const genAI = new GoogleGenerativeAI(apiKey);
    const geminiModel = genAI.getGenerativeModel({ model });
    const result = await geminiModel.generateContent(
      `${systemPrompt}\n\n${userPrompt}`
    );
    return result.response.text().trim();
  }

  const { default: OpenAI } = await import("openai");
  const openai = createProviderChatClient(provider, {
    apiKey,
    baseURL,
    defaultHeaders:
      provider === "openrouter"
        ? {
            "HTTP-Referer": process.env.FRONTEND_URL || "https://atendzappy.com",
            "X-Title": "AtendZappy Campaign"
          }
        : undefined
  });

  const completion = await openai.chat.completions.create({
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ],
    temperature: 0.85,
    max_tokens: 800
  });

  return (completion.choices[0]?.message?.content || "").trim();
};

const getFallbackExecutionConfig = async (
  primaryProvider: AIProviderName
): Promise<{ provider: AIProviderName; apiKey: string; model: string } | null> => {
  const runtimeFallback = await resolveRuntimeFallbackConfig(primaryProvider);
  if (runtimeFallback && runtimeFallback.apiKey) {
    return runtimeFallback;
  }

  // Backup direto: se o provedor primário falhar, tenta OpenAI ou Gemini do sistema
  const candidateProviders: AIProviderName[] = ["openai", "gemini", "groq"];
  for (const candidate of candidateProviders) {
    if (candidate === primaryProvider) continue;
    const apiKey = await getSystemProviderKey(candidate);
    if (apiKey) {
      return {
        provider: candidate,
        apiKey,
        model: getProviderDefaultModel(candidate)
      };
    }
  }

  return null;
};

export const generateCampaignVariations = async (
  baseMessage: string,
  quantity: number,
  companyId: number
): Promise<string[]> => {
  const safeQuantity = Math.min(Math.max(1, quantity), 5);

  const creditInfo = await getCreditInfo(companyId);
  if (!creditInfo.hasCredits) {
    throw new AppError("NO_CREDITS", 402);
  }

  const companyAiSettings = await getCompanyAiSettings(companyId);
  let resolvedConfig: Awaited<ReturnType<typeof resolveAIProviderConfig>> | null = null;
  let activeProvider: AIProviderName = "openai";

  try {
    resolvedConfig = await resolveAIProviderConfig({
      companyId,
      provider: companyAiSettings.preferredProvider,
      requestType: "crm_assistant"
    });

    activeProvider = resolvedConfig.provider;
    const userPrompt = `Crie ${safeQuantity} variações diferentes da mensagem abaixo para uma campanha de WhatsApp. Preserve rigorosamente todas as variáveis dinâmicas {{...}} e emojis. Retorne SOMENTE o array JSON com as ${safeQuantity} variações.\n\nMensagem base:\n"${baseMessage}"`;

    let text = "";
    try {
      text = await executeAICompletion(
        resolvedConfig.provider,
        resolvedConfig.apiKey,
        resolvedConfig.model,
        CAMPAIGN_AI_SYSTEM_PROMPT,
        userPrompt
      );
    } catch (primaryErr: any) {
      logger.warn(
        `[CampaignAI] Falha no provedor primário (${resolvedConfig.provider}): ${primaryErr.message}. Tentando contingência...`
      );
      const fallback = await getFallbackExecutionConfig(resolvedConfig.provider);
      if (fallback) {
        activeProvider = fallback.provider;
        text = await executeAICompletion(
          fallback.provider,
          fallback.apiKey,
          fallback.model,
          CAMPAIGN_AI_SYSTEM_PROMPT,
          userPrompt
        );
      } else {
        throw primaryErr;
      }
    }

    let variations = parseVariationsResponse(text, safeQuantity);
    if (variations.length === 0 && baseMessage) {
      variations = [baseMessage];
    }

    await finalizeAIUsage({
      companyId,
      provider: activeProvider,
      usageMode: resolvedConfig.usageMode,
      requestType: "crm_assistant",
      status: "success"
    });

    return variations;
  } catch (err: any) {
    if (resolvedConfig) {
      await finalizeAIUsage({
        companyId,
        provider: activeProvider || resolvedConfig.provider,
        usageMode: resolvedConfig.usageMode,
        requestType: "crm_assistant",
        status: "error",
        errorCode: err?.message || "unknown"
      }).catch(() => undefined);
    }

    if (err instanceof AppError) throw err;
    logger.error(`[CampaignAI] generateVariations error: ${err.message}`);
    throw new AppError(`Falha ao gerar variações com IA: ${err.message || "Tente novamente."}`, 500);
  }
};

const parseVariationsResponse = (text: string, quantity: number): string[] => {
  try {
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (Array.isArray(parsed)) {
        return parsed
          .slice(0, quantity)
          .map((v: any) => String(v || "").trim())
          .filter(Boolean);
      }
    }
  } catch {
    // fall through to line-based parse
  }

  return text
    .split("\n")
    .map(line => line.replace(/^[\d\.\-\*\s"]+/, "").replace(/[",]$/, "").trim())
    .filter(Boolean)
    .slice(0, quantity);
};

export const generateSingleVariation = async (
  message: string,
  companyId: number
): Promise<VariationResult> => {
  const creditInfo = await getCreditInfo(companyId);
  if (!creditInfo.hasCredits) {
    return { message: null, reason: "no_credits" };
  }

  const companyAiSettings = await getCompanyAiSettings(companyId);
  let resolvedConfig: Awaited<ReturnType<typeof resolveAIProviderConfig>> | null = null;
  let activeProvider: AIProviderName = "openai";

  try {
    resolvedConfig = await resolveAIProviderConfig({
      companyId,
      provider: companyAiSettings.preferredProvider,
      requestType: "crm_assistant"
    });

    activeProvider = resolvedConfig.provider;
    const prompt = `Você recebe uma mensagem de WhatsApp que pode conter variáveis dinâmicas (ex: {{ms}}, {{firstName}}, {{name}}, {{number}}, {{email}}, {{date}}, {{hour}}) e emojis.
Crie UMA variação atraente preservando EXATAMENTE todas as variáveis {{...}} encontradas e mantendo/adaptando emojis naturais para WhatsApp. Varie a estrutura, o tom e as palavras.
Retorne SOMENTE a mensagem variada, sem explicações.\n\nMensagem: "${message}"`;

    let variation = "";
    try {
      variation = await executeAICompletion(
        resolvedConfig.provider,
        resolvedConfig.apiKey,
        resolvedConfig.model,
        "Você é um assistente de copywriting para WhatsApp. Preserve EXATAMENTE todas as variáveis {{...}} da mensagem original e preserve/adapte emojis. Responda APENAS com a mensagem variada, sem explicações.",
        prompt
      );
    } catch (primaryErr: any) {
      logger.warn(
        `[CampaignAI] generateSingleVariation primário (${resolvedConfig.provider}) falhou: ${primaryErr.message}. Tentando contingência...`
      );
      const fallback = await getFallbackExecutionConfig(resolvedConfig.provider);
      if (fallback) {
        activeProvider = fallback.provider;
        variation = await executeAICompletion(
          fallback.provider,
          fallback.apiKey,
          fallback.model,
          "Você é um assistente de copywriting para WhatsApp. Preserve EXATAMENTE todas as variáveis {{...}} da mensagem original e preserve/adapte emojis. Responda APENAS com a mensagem variada, sem explicações.",
          prompt
        );
      } else {
        throw primaryErr;
      }
    }

    await finalizeAIUsage({
      companyId,
      provider: activeProvider,
      usageMode: resolvedConfig.usageMode,
      requestType: "crm_assistant",
      status: "success"
    });

    return { message: variation || null, reason: "ok" };
  } catch (err: any) {
    if (resolvedConfig) {
      await finalizeAIUsage({
        companyId,
        provider: activeProvider || resolvedConfig.provider,
        usageMode: resolvedConfig.usageMode,
        requestType: "crm_assistant",
        status: "error",
        errorCode: err?.message || "unknown"
      }).catch(() => undefined);
    }
    logger.warn(`[CampaignAI] generateSingleVariation error: ${err.message}`);
    return { message: null, reason: "error" };
  }
};
