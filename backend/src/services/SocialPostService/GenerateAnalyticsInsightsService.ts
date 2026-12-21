import {
  finalizeAIUsage,
  getCompanyAiSettings,
  resolveAIProviderConfig,
  type AIProviderName
} from "../AIProviderService/AIProviderService";
import {
  executeAICompletion,
  getFallbackExecutionConfig
} from "./GenerateSocialPostContentService";
import { getCreditInfo } from "../AiCreditService/AiCreditService";
import AppError from "../../errors/AppError";
import logger from "../../utils/logger";

// Insights de desempenho pela IA do sistema. Mesma cadeia de provedores que o
// superadmin configura para os Agentes de Atendimento e mesmo débito de 1
// crédito por análise — o módulo não tem chave nem provedor próprios.
//
// A IA recebe SOMENTE números já apurados pelo Zernio (nenhum texto de
// cliente, nenhum dado pessoal) e devolve leitura, alertas e recomendações.

export type InsightsScope = "posting" | "inbox";

export interface AnalyticsInsightsParams {
  companyId: number;
  scope: InsightsScope;
  periodLabel: string;
  // Resumo numérico montado no controller a partir da resposta do Zernio.
  summary: Record<string, any>;
}

export interface AnalyticsInsightItem {
  titulo: string;
  descricao: string;
  tipo: "ponto_forte" | "alerta" | "oportunidade";
}

export interface AnalyticsInsightsResult {
  resumo: string;
  insights: AnalyticsInsightItem[];
  recomendacoes: string[];
  provider: string;
  creditInfo: Awaited<ReturnType<typeof getCreditInfo>>;
}

const SYSTEM_PROMPT = `Você é um analista de social media e atendimento brasileiro, especialista em ler métricas e transformar números em decisões práticas.

Regras obrigatórias:
- Responda SEMPRE em português do Brasil
- Baseie-se EXCLUSIVAMENTE nos números recebidos. Nunca invente métricas, valores, comparações com concorrentes ou benchmarks de mercado
- Quando um dado não estiver disponível, diga que não há dado suficiente em vez de estimar
- Cite os números que sustentam cada afirmação
- Seja direto e específico: nada de conselho genérico do tipo "poste mais conteúdo de qualidade"
- Cada recomendação precisa ser uma ação executável nesta semana

Responda SOMENTE com um JSON válido, sem markdown e sem texto fora do JSON, neste formato:
{
  "resumo": "2 a 3 frases com a leitura geral do período",
  "insights": [
    { "titulo": "curto", "descricao": "o que os números mostram e por quê", "tipo": "ponto_forte" }
  ],
  "recomendacoes": ["ação prática 1", "ação prática 2"]
}

O campo "tipo" aceita apenas: ponto_forte, alerta, oportunidade.
Entregue de 3 a 5 insights e de 3 a 5 recomendações.`;

const SCOPE_BRIEF: Record<InsightsScope, string> = {
  posting:
    "Analise o desempenho das PUBLICAÇÕES nas redes sociais: alcance, impressões, engajamento, formatos que funcionam, melhor horário e frequência de postagem.",
  inbox:
    "Analise o ATENDIMENTO nas redes sociais: volume de mensagens recebidas e enviadas, conversas sem resposta, tempo até a primeira resposta, horários de pico e contas mais demandadas."
};

const buildUserPrompt = ({
  scope,
  periodLabel,
  summary
}: Omit<AnalyticsInsightsParams, "companyId">): string =>
  [
    SCOPE_BRIEF[scope],
    `Período analisado: ${periodLabel}.`,
    "Métricas apuradas (JSON):",
    JSON.stringify(summary, null, 2),
    "Responda apenas com o JSON no formato pedido."
  ].join("\n\n");

// A IA às vezes embrulha o JSON em ```json ... ``` ou acrescenta um parágrafo
// antes. Limpamos a cerca e, se ainda assim não for JSON, recortamos do
// primeiro { até o último } antes de desistir.
const parseInsights = (raw: string): Omit<AnalyticsInsightsResult, "provider" | "creditInfo"> => {
  const cleaned = raw
    .trim()
    .replace(/^```[a-z]*\n?/i, "")
    .replace(/```$/, "")
    .trim();

  const candidates = [cleaned];
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first >= 0 && last > first) {
    candidates.push(cleaned.slice(first, last + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      const insights = Array.isArray(parsed?.insights) ? parsed.insights : [];
      return {
        resumo: String(parsed?.resumo || "").trim(),
        insights: insights
          .map((item: any) => ({
            titulo: String(item?.titulo || "").trim(),
            descricao: String(item?.descricao || "").trim(),
            tipo: ["ponto_forte", "alerta", "oportunidade"].includes(item?.tipo)
              ? item.tipo
              : "oportunidade"
          }))
          .filter((item: AnalyticsInsightItem) => item.titulo || item.descricao),
        recomendacoes: (Array.isArray(parsed?.recomendacoes)
          ? parsed.recomendacoes
          : []
        )
          .map((item: any) => String(item || "").trim())
          .filter(Boolean)
      };
    } catch (_err) {
      // tenta o próximo recorte
    }
  }

  throw new AppError(
    "A IA não devolveu a análise no formato esperado. Tente novamente.",
    502
  );
};

export const generateAnalyticsInsights = async ({
  companyId,
  scope,
  periodLabel,
  summary
}: AnalyticsInsightsParams): Promise<AnalyticsInsightsResult> => {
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
      requestType: "social_analytics"
    });

    activeProvider = resolvedConfig.provider;
    const userPrompt = buildUserPrompt({ scope, periodLabel, summary });
    // Temperatura baixa: aqui a IA está lendo números, não escrevendo copy.
    const options = { temperature: 0.3, maxTokens: 1400 };

    let text = "";
    try {
      text = await executeAICompletion(
        resolvedConfig.provider,
        resolvedConfig.apiKey,
        resolvedConfig.model,
        SYSTEM_PROMPT,
        userPrompt,
        options
      );
    } catch (primaryErr: any) {
      logger.warn(
        `[SocialAnalyticsAI] falha no provedor primário (${resolvedConfig.provider}): ${primaryErr.message}. Tentando contingência...`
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
        options
      );
    }

    const parsed = parseInsights(text);
    if (!parsed.resumo && !parsed.insights.length) {
      throw new AppError("A IA não retornou análise. Tente novamente.", 502);
    }

    const updatedCreditInfo = await finalizeAIUsage({
      companyId,
      provider: activeProvider,
      usageMode: resolvedConfig.usageMode,
      requestType: "social_analytics",
      status: "success"
    });

    return { ...parsed, provider: activeProvider, creditInfo: updatedCreditInfo };
  } catch (err: any) {
    if (resolvedConfig) {
      await finalizeAIUsage({
        companyId,
        provider: activeProvider || resolvedConfig.provider,
        usageMode: resolvedConfig.usageMode,
        requestType: "social_analytics",
        status: "error",
        errorCode: err?.message || "unknown"
      }).catch(() => undefined);
    }

    if (err instanceof AppError) throw err;
    logger.error(`[SocialAnalyticsAI] erro ao gerar análise: ${err.message}`);
    throw new AppError(
      `Falha ao gerar a análise com IA: ${err.message || "Tente novamente."}`,
      500
    );
  }
};

export default generateAnalyticsInsights;
