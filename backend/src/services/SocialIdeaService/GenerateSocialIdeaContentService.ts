import AppError from "../../errors/AppError";
import logger from "../../utils/logger";
import {
  finalizeAIUsage,
  getCompanyAiSettings,
  resolveAIProviderConfig,
  type AIProviderName
} from "../AIProviderService/AIProviderService";
import { getCreditInfo } from "../AiCreditService/AiCreditService";
import {
  executeAICompletion,
  getFallbackExecutionConfig
} from "../SocialPostService/GenerateSocialPostContentService";
import type { SocialIdeaLink } from "../../models/SocialIdea";

// Elabora uma ideia de conteúdo (módulo Postagens > Ideias) com a IA da
// empresa: recebe o trecho da ideia, os links de referência (só as URLs,
// nunca o conteúdo deles), as plataformas e o formato, e devolve um texto
// pronto para virar publicação. Mesmo provedor, contingência e créditos do
// gerador de posts (requestType "social_post" para a liberação do plano).

export interface GenerateIdeaParams {
  companyId: number;
  title?: string;
  summary: string;
  currentContent?: string;
  platforms?: string[];
  contentFormat?: string;
  tone?: string;
  links?: SocialIdeaLink[];
}

export interface GenerateIdeaResult {
  content: string;
  provider: AIProviderName;
  creditInfo: any;
}

const SYSTEM_PROMPT = `Você é um estrategista de conteúdo para redes sociais de uma empresa brasileira.
Recebe uma IDEIA (título, trecho e referências) e devolve o conteúdo pronto para publicar.
Regras:
- Escreva em português do Brasil, no tom pedido, com gancho forte na primeira linha.
- Respeite o formato: post (legenda completa), story (frases curtas, uma por tela), reel (roteiro com cenas/falas e legenda), carousel (slide a slide, com título e texto de cada slide, mais a legenda).
- Adapte ao limite e ao estilo de cada plataforma informada. Se houver mais de uma, gere uma versão por plataforma, separadas por um título em maiúsculas com o nome da plataforma.
- Use os links de referência apenas como inspiração de tema; não invente dados, números ou citações que não estejam no trecho da ideia.
- Termine com uma chamada para ação e, quando fizer sentido, 3 a 6 hashtags relevantes.
- Devolva SOMENTE o conteúdo final, sem explicações, sem aspas ao redor e sem markdown de código.`;

const FORMAT_LABEL: Record<string, string> = {
  post: "post (legenda)",
  story: "story",
  reel: "reel (roteiro + legenda)",
  carousel: "carrossel (slide a slide + legenda)"
};

const buildUserPrompt = (params: GenerateIdeaParams): string => {
  const lines: string[] = [];
  if (params.title) lines.push(`Título da ideia: ${params.title}`);
  lines.push(`Trecho da ideia: ${params.summary}`);
  lines.push(`Formato: ${FORMAT_LABEL[params.contentFormat || "post"] || "post"}`);
  if (params.platforms?.length) lines.push(`Plataformas: ${params.platforms.join(", ")}`);
  if (params.tone) lines.push(`Tom de voz: ${params.tone}`);
  if (params.links?.length) {
    lines.push(
      `Referências (apenas como inspiração de tema):\n${params.links
        .map(link => `- ${link.label ? `${link.label}: ` : ""}${link.url}`)
        .join("\n")}`
    );
  }
  if (params.currentContent) {
    lines.push(`Rascunho atual (melhore e complete, mantendo o que estiver bom):\n${params.currentContent}`);
  }
  return lines.join("\n\n");
};

const stripWrapping = (text: string): string =>
  String(text || "")
    .trim()
    .replace(/^```[a-z]*\n?/i, "")
    .replace(/```$/, "")
    .replace(/^"+|"+$/g, "")
    .trim();

export const generateSocialIdeaContent = async (
  params: GenerateIdeaParams
): Promise<GenerateIdeaResult> => {
  const { companyId } = params;
  if (!params.summary || !params.summary.trim()) {
    throw new AppError("Escreva um trecho da ideia para a IA elaborar.", 400);
  }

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
      requestType: "social_post"
    });
    activeProvider = resolvedConfig.provider;
    const userPrompt = buildUserPrompt(params);

    let text = "";
    try {
      text = await executeAICompletion(
        resolvedConfig.provider,
        resolvedConfig.apiKey,
        resolvedConfig.model,
        SYSTEM_PROMPT,
        userPrompt,
        { maxTokens: 1400 }
      );
    } catch (primaryErr: any) {
      logger.warn(
        `[SocialIdeaAI] falha no provedor primário (${resolvedConfig.provider}): ${primaryErr.message}. Tentando contingência...`
      );
      const fallback = await getFallbackExecutionConfig(resolvedConfig.provider);
      if (!fallback) throw primaryErr;
      activeProvider = fallback.provider;
      text = await executeAICompletion(
        fallback.provider,
        fallback.apiKey,
        fallback.model,
        SYSTEM_PROMPT,
        userPrompt,
        { maxTokens: 1400 }
      );
    }

    const content = stripWrapping(text);
    if (!content) throw new AppError("A IA não retornou texto. Tente novamente.", 502);

    const updatedCreditInfo = await finalizeAIUsage({
      companyId,
      provider: activeProvider,
      usageMode: resolvedConfig.usageMode,
      requestType: "social_idea",
      status: "success"
    });

    return { content, provider: activeProvider, creditInfo: updatedCreditInfo };
  } catch (err: any) {
    if (resolvedConfig) {
      await finalizeAIUsage({
        companyId,
        provider: activeProvider || resolvedConfig.provider,
        usageMode: resolvedConfig.usageMode,
        requestType: "social_idea",
        status: "error",
        errorCode: err?.message || "unknown"
      }).catch(() => undefined);
    }
    if (err instanceof AppError) throw err;
    logger.error(`[SocialIdeaAI] erro ao elaborar ideia: ${err.message}`);
    throw new AppError(`Falha ao elaborar a ideia com IA: ${err.message || "Tente novamente."}`, 500);
  }
};

export default generateSocialIdeaContent;
