import {
  finalizeAIUsage,
  getCompanyAiSettings,
  resolveAIProviderConfig,
  type AIProviderName
} from "../AIProviderService/AIProviderService";
import {
  executeAICompletion,
  getFallbackExecutionConfig
} from "../SocialPostService/GenerateSocialPostContentService";
import { getCreditInfo } from "../AiCreditService/AiCreditService";
import AppError from "../../errors/AppError";
import logger from "../../utils/logger";

// Assistente de configuração do Copiloto.
//
// O gestor responde quatro perguntas simples (nome do assistente, nome da
// empresa, como quer ser tratado, tom) e a IA escreve a persona a partir disso.
// A alternativa era um campo de texto livre pedindo "descreva a personalidade",
// que na prática fica vazio ou vira uma linha sem utilidade nenhuma.
//
// Usa a mesma cadeia de provedores e o mesmo débito de 1 crédito dos demais
// recursos de IA do sistema: o módulo não tem chave própria.

const SYSTEM_PROMPT = `Você escreve a persona de um assistente de gestão empresarial.

Receberá o nome do assistente, o nome da empresa, o tratamento que o gestor prefere e o tom desejado.
Devolva SOMENTE um JSON, sem cercas de código e sem comentários, neste formato:

{"persona": "texto"}

REGRAS DO TEXTO:
- Escreva na segunda pessoa, dirigido ao assistente ("Você é...").
- No máximo 4 frases. É um trecho que entra no prompt do sistema, não um texto de marketing.
- Descreva postura, ritmo e o que ele valoriza ao responder. NÃO repita o nome do assistente nem o da empresa: isso já é informado separadamente.
- Não invente dados da operação, produtos, métricas ou histórico da empresa.
- Escreva no idioma solicitado.`;

export interface GeneratePersonaParams {
  companyId: number;
  assistantName: string;
  companyDisplayName?: string | null;
  ownerTitle?: string | null;
  tone?: string | null;
  language?: string | null;
  extra?: string | null;
}

const buildUserPrompt = (params: GeneratePersonaParams): string =>
  [
    `Nome do assistente: ${params.assistantName}`,
    `Empresa: ${params.companyDisplayName || "(não informado)"}`,
    `Tratamento do gestor: ${params.ownerTitle || "senhor"}`,
    `Tom desejado: ${params.tone || "proximo"}`,
    `Idioma da resposta: ${params.language || "pt-BR"}`,
    params.extra ? `Observações do gestor: ${params.extra}` : ""
  ]
    .filter(Boolean)
    .join("\n");

// O modelo às vezes devolve o JSON dentro de cerca de código mesmo com a regra
// acima. Tentar de novo custaria outro crédito, então limpamos aqui.
const parsePersona = (raw: string): string => {
  const text = String(raw || "").trim();
  if (!text) return "";

  const withoutFence = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    const parsed = JSON.parse(withoutFence);
    if (typeof parsed?.persona === "string") return parsed.persona.trim();
  } catch {
    // Sem JSON válido, o texto corrido ainda serve como persona.
  }

  return withoutFence.slice(0, 600);
};

export const generateCopilotPersona = async (
  params: GeneratePersonaParams
): Promise<{ persona: string; provider: string; creditInfo: any }> => {
  const { companyId } = params;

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
      requestType: "copilot"
    });
    activeProvider = resolvedConfig.provider;

    const userPrompt = buildUserPrompt(params);
    const options = { temperature: 0.6, maxTokens: 500 };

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
        `[CopilotPersona] provedor primário falhou (${resolvedConfig.provider}): ${primaryErr.message}`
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

    const persona = parsePersona(text);
    if (!persona) {
      throw new AppError("A IA não retornou a persona. Tente novamente.", 502);
    }

    const updatedCreditInfo = await finalizeAIUsage({
      companyId,
      provider: activeProvider,
      usageMode: resolvedConfig.usageMode,
      requestType: "copilot",
      status: "success"
    });

    return { persona, provider: activeProvider, creditInfo: updatedCreditInfo };
  } catch (err: any) {
    if (resolvedConfig) {
      await finalizeAIUsage({
        companyId,
        provider: activeProvider || resolvedConfig.provider,
        usageMode: resolvedConfig.usageMode,
        requestType: "copilot",
        status: "error",
        errorCode: err?.message || "unknown"
      }).catch(() => undefined);
    }
    throw err;
  }
};

export default generateCopilotPersona;
