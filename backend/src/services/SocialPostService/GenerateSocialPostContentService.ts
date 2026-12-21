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
import { providerRequestExtras, stripReasoning } from "../../helpers/aiReplySanitizer";

// Geração do texto da publicação pela IA do sistema. Usa a mesma cadeia de
// provedores configurada pelo superadmin (Configuração padrão dos Agentes de
// Atendimento) e debita 1 crédito da empresa por geração bem-sucedida —
// exatamente como as demais ferramentas de IA do produto.

export interface GeneratePostParams {
  companyId: number;
  prompt: string;
  platforms?: string[];
  tone?: string;
  currentContent?: string | null;
}

export interface GeneratePostResult {
  content: string;
  provider: string;
  creditInfo: Awaited<ReturnType<typeof getCreditInfo>>;
}

const PLATFORM_HINTS: Record<string, string> = {
  instagram: "Instagram (visual, até 2.200 caracteres, hashtags no final)",
  facebook: "Facebook (texto conversacional, sem excesso de hashtags)",
  tiktok: "TikTok (linguagem jovem e direta, até 2.200 caracteres)",
  linkedin: "LinkedIn (tom profissional, sem gírias, foco em valor de negócio)",
  youtube: "YouTube (descrição informativa com chamada para inscrição)",
  threads: "Threads (texto curto e conversacional, até 500 caracteres)",
  twitter: "X/Twitter (máximo 280 caracteres, direto ao ponto)",
  pinterest: "Pinterest (descrição descritiva com palavras-chave)",
  bluesky: "Bluesky (texto curto, até 300 caracteres)",
  reddit: "Reddit (texto informativo, sem tom publicitário)",
  telegram: "Telegram (texto direto, pode usar emojis)",
  google_business: "Google Empresas (texto institucional e objetivo)"
};

const TONE_HINTS: Record<string, string> = {
  profissional: "profissional e confiável",
  descontraido: "descontraído e próximo",
  vendedor: "persuasivo, com chamada para ação clara",
  informativo: "informativo e didático",
  inspirador: "inspirador e motivacional"
};

const SYSTEM_PROMPT = `Você é um social media brasileiro especialista em conteúdo para redes sociais.

Regras obrigatórias:
- Escreva SEMPRE em português do Brasil
- Entregue SOMENTE o texto final da publicação, sem títulos, aspas, comentários ou explicações
- Não invente preços, datas, promoções, prêmios ou dados que não estejam no pedido
- Use emojis com naturalidade, sem exagero
- Quando fizer sentido, encerre com uma chamada para ação curta
- Coloque hashtags apenas no final, no máximo 8, e só quando a plataforma pedir`;

export const getProviderBaseURL = (provider: string): string | undefined => {
  if (provider === "qwen") return QWEN_BASE_URL;
  if (provider === "openrouter") return "https://openrouter.ai/api/v1";
  if (provider === "groq") return "https://api.groq.com/openai/v1";
  if (provider === "nvidia") return "https://integrate.api.nvidia.com/v1";
  return undefined;
};

export const getProviderDefaultModel = (
  provider: string,
  model?: string | null
): string => {
  if (model && model.trim()) return model.trim();
  // Llama 3.3 70B Instruct: suporta português oficialmente, chama ferramentas
  // no formato da OpenAI e não é modelo de raciocínio. O Nemotron 3 Super, que
  // era o padrão, pensa por padrão e não lista português: vazava o raciocínio
  // em inglês na conversa com o cliente.
  if (provider === "nvidia") return "meta/llama-3.3-70b-instruct";
  if (provider === "groq") return "llama-3.1-70b-versatile";
  if (provider === "qwen") return QWEN_DEFAULT_MODEL;
  if (provider === "openrouter") return "deepseek/deepseek-chat-v3.1:free";
  if (provider === "gemini") return "gemini-1.5-flash";
  return "gpt-4o-mini";
};

// Teto de espera por resposta do provedor. O proxy na frente da aplicação
// encerra a requisição bem antes do padrão do SDK, então esperar mais do que
// isso não traz resposta nenhuma — só troca um erro explicável por um 504 mudo.
const AI_REQUEST_TIMEOUT_MS = Number(process.env.AI_REQUEST_TIMEOUT_MS) || 45000;

const withTimeout = async <T>(
  promise: Promise<T>,
  ms: number,
  provider: string
): Promise<T> => {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(
            `O provedor de IA (${provider}) não respondeu em ${Math.round(
              ms / 1000
            )}s. Verifique a chave e o modelo configurados.`
          )
        ),
      ms
    );
  });

  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer!);
  }
};

export const executeAICompletion = async (
  provider: string,
  apiKey: string,
  modelName: string | null | undefined,
  systemPrompt: string,
  userPrompt: string,
  // Padrões pensados para redação de post. A análise de métricas reaproveita
  // a mesma execução pedindo menos criatividade e mais espaço de resposta.
  options?: { temperature?: number; maxTokens?: number; timeoutMs?: number }
): Promise<string> => {
  const baseURL = getProviderBaseURL(provider);
  const model = getProviderDefaultModel(provider, modelName);
  const timeout = options?.timeoutMs ?? AI_REQUEST_TIMEOUT_MS;

  if (provider === "gemini") {
    const { GoogleGenerativeAI } = await import("@google/generative-ai");
    const genAI = new GoogleGenerativeAI(apiKey);
    const geminiModel = genAI.getGenerativeModel({ model });
    const result = await withTimeout(
      geminiModel.generateContent(`${systemPrompt}\n\n${userPrompt}`),
      timeout,
      provider
    );
    return result.response.text().trim();
  }

  const { default: OpenAI } = await import("openai");
  const openai = createProviderChatClient(provider, {
    apiKey,
    baseURL,
    // Sem estes dois o SDK espera 10 minutos e ainda repete a chamada duas
    // vezes: um provedor lento ou com chave inválida segurava a requisição
    // muito além do tempo do proxy, que devolvia 504 ao navegador. O usuário
    // via "ocorreu um erro" sem motivo nenhum, porque o 504 não é JSON e não
    // carrega mensagem. Falhar rápido e com texto é melhor que pendurar.
    timeout,
    maxRetries: 1,
    defaultHeaders:
      provider === "openrouter"
        ? {
            "HTTP-Referer": process.env.FRONTEND_URL || "https://atendzappy.com",
            "X-Title": "AtendZappy Postagens"
          }
        : undefined
  });

  const completion = await withTimeout(
    openai.chat.completions.create({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      temperature: options?.temperature ?? 0.8,
      max_tokens: options?.maxTokens ?? 900,
      ...(providerRequestExtras(provider) as any)
    }),
    timeout,
    provider
  );

  return stripReasoning(completion.choices[0]?.message?.content);
};

export const getFallbackExecutionConfig = async (
  primaryProvider: AIProviderName
): Promise<{ provider: AIProviderName; apiKey: string; model: string } | null> => {
  const runtimeFallback = await resolveRuntimeFallbackConfig(primaryProvider);
  if (runtimeFallback && runtimeFallback.apiKey) {
    return runtimeFallback;
  }

  const candidateProviders: AIProviderName[] = ["openai", "gemini", "groq"];
  for (const candidate of candidateProviders) {
    if (candidate === primaryProvider) continue;
    // eslint-disable-next-line no-await-in-loop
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

const buildUserPrompt = ({
  prompt,
  platforms,
  tone,
  currentContent
}: Omit<GeneratePostParams, "companyId">): string => {
  const lines: string[] = [];

  lines.push(`Pedido do usuário: ${prompt.trim()}`);

  const hints = (platforms || [])
    .map(platform => PLATFORM_HINTS[platform])
    .filter(Boolean);
  if (hints.length) {
    lines.push(`Escreva um texto que funcione para: ${hints.join("; ")}.`);
  }

  if (tone && TONE_HINTS[tone]) {
    lines.push(`Tom de voz: ${TONE_HINTS[tone]}.`);
  }

  if (currentContent && currentContent.trim()) {
    lines.push(
      `Reescreva e melhore o texto atual abaixo, preservando a intenção:\n"""\n${currentContent.trim()}\n"""`
    );
  }

  lines.push("Responda apenas com o texto final da publicação.");

  return lines.join("\n\n");
};

const stripWrappingQuotes = (text: string): string =>
  text
    .trim()
    .replace(/^```[a-z]*\n?/i, "")
    .replace(/```$/, "")
    .replace(/^"+|"+$/g, "")
    .trim();

export const generateSocialPostContent = async ({
  companyId,
  prompt,
  platforms = [],
  tone,
  currentContent
}: GeneratePostParams): Promise<GeneratePostResult> => {
  if (!prompt || !prompt.trim()) {
    throw new AppError("Descreva o que a IA deve escrever.", 400);
  }

  const creditInfo = await getCreditInfo(companyId);
  if (!creditInfo.hasCredits) {
    throw new AppError("NO_CREDITS", 402);
  }

  const companyAiSettings = await getCompanyAiSettings(companyId);
  let resolvedConfig: Awaited<ReturnType<typeof resolveAIProviderConfig>> | null =
    null;
  let activeProvider: AIProviderName = "openai";

  try {
    resolvedConfig = await resolveAIProviderConfig({
      companyId,
      provider: companyAiSettings.preferredProvider,
      requestType: "social_post"
    });

    activeProvider = resolvedConfig.provider;
    const userPrompt = buildUserPrompt({
      prompt,
      platforms,
      tone,
      currentContent
    });

    let text = "";
    try {
      text = await executeAICompletion(
        resolvedConfig.provider,
        resolvedConfig.apiKey,
        resolvedConfig.model,
        SYSTEM_PROMPT,
        userPrompt
      );
    } catch (primaryErr: any) {
      logger.warn(
        `[SocialPostAI] falha no provedor primário (${resolvedConfig.provider}): ${primaryErr.message}. Tentando contingência...`
      );
      const fallback = await getFallbackExecutionConfig(resolvedConfig.provider);
      if (!fallback) throw primaryErr;
      activeProvider = fallback.provider;
      text = await executeAICompletion(
        fallback.provider,
        fallback.apiKey,
        fallback.model,
        SYSTEM_PROMPT,
        userPrompt
      );
    }

    const content = stripWrappingQuotes(text);
    if (!content) {
      throw new AppError("A IA não retornou texto. Tente novamente.", 502);
    }

    const updatedCreditInfo = await finalizeAIUsage({
      companyId,
      provider: activeProvider,
      usageMode: resolvedConfig.usageMode,
      requestType: "social_post",
      status: "success"
    });

    return {
      content,
      provider: activeProvider,
      creditInfo: updatedCreditInfo
    };
  } catch (err: any) {
    if (resolvedConfig) {
      await finalizeAIUsage({
        companyId,
        provider: activeProvider || resolvedConfig.provider,
        usageMode: resolvedConfig.usageMode,
        requestType: "social_post",
        status: "error",
        errorCode: err?.message || "unknown"
      }).catch(() => undefined);
    }

    if (err instanceof AppError) throw err;
    logger.error(`[SocialPostAI] erro ao gerar conteúdo: ${err.message}`);
    throw new AppError(
      `Falha ao gerar o texto com IA: ${err.message || "Tente novamente."}`,
      500
    );
  }
};

export default generateSocialPostContent;
