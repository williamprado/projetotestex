import { QWEN_DEFAULT_MODEL } from "./QwenChatClient";
import Company from "../../models/Company";
import Plan from "../../models/Plan";
import Setting from "../../models/Setting";
import AIUsageLog from "../../models/AIUsageLog";
import Prompt from "../../models/Prompt";
import AiProviderKey from "../../models/AiProviderKey";
import logger from "../../utils/logger";
import AppError from "../../errors/AppError";
import { AzureVoiceConfig } from "./speech/types";
import {
  getCreditInfo,
  consumeCredit,
  type CreditInfo
} from "../AiCreditService/AiCreditService";

export type AIUsageMode = "system" | "own";
export type PromptUsageMode = "company_default" | AIUsageMode;
export type AIProviderName = "openai" | "gemini" | "openrouter" | "groq" | "claude" | "nvidia" | "elevenlabs" | "qwen";

type CompanyWithPlan = Company & { plan?: Plan };

interface ResolveConfigParams {
  companyId: number;
  provider?: string | null;
  promptId?: number | null;
  promptUsageMode?: PromptUsageMode | null;
  requestType?: string;
  model?: string | null;
}

interface LogUsageParams {
  companyId: number;
  provider: string;
  usageMode: AIUsageMode;
  requestType: string;
  promptId?: number | null;
  model?: string | null;
  status: "success" | "error";
  errorCode?: string | null;
  creditsConsumed?: number;
  metadata?: Record<string, any>;
  forceCreditConsumption?: boolean;
}

export interface ResolvedAIConfig {
  provider: AIProviderName;
  model: string;
  usageMode: AIUsageMode;
  apiKey: string;
  shouldConsumeCredits: boolean;
  creditInfo: CreditInfo;
  plan: Plan | null;
  company: Company;
}

const AI_KEY_SETTING_MAP: Record<AIProviderName, string> = {
  openai: "openaiApiKey",
  gemini: "geminiApiKey",
  openrouter: "openrouterApiKey",
  qwen: "qwenApiKey",
  groq: "groqApiKey",
  claude: "claudeApiKey",
  nvidia: "nvidiaApiKey",
  elevenlabs: "elevenlabsApiKey"
};

const DEFAULT_SYSTEM_PROVIDER: AIProviderName = "openai";

const loadCompanyWithPlan = async (companyId: number): Promise<CompanyWithPlan> => {
  const company = await Company.findByPk(companyId, {
    include: [{ model: Plan, as: "plan" }]
  });

  if (!company) {
    throw new AppError("Empresa não encontrada.", 404);
  }

  return company as CompanyWithPlan;
};

const getProviderSetting = async (
  companyId: number,
  key: string
): Promise<string | null> => {
  const setting = await Setting.findOne({
    where: { companyId, key }
  }).catch(() => null);

  return setting?.value?.trim() || null;
};

const normalizeProvider = (provider?: string | null): AIProviderName => {
  if (
    provider === "gemini" ||
    provider === "openrouter" ||
    provider === "groq" ||
    provider === "claude" ||
    provider === "qwen" ||
    provider === "nvidia"
  ) {
    return provider;
  }
  return "openai";
};

export const getProviderDisplayName = (provider?: string | null): string => {
  if (provider === "gemini") return "Google Gemini";
  if (provider === "openrouter") return "OpenRouter";
  if (provider === "qwen") return "Qwen (servidor próprio)";
  if (provider === "groq") return "Groq";
  if (provider === "claude") return "Claude (Anthropic)";
  if (provider === "nvidia") return "NVIDIA NIM";
  if (provider === "elevenlabs") return "ElevenLabs";
  return "OpenAI";
};

const getEnvKeyForProvider = (provider: AIProviderName): string | undefined => {
  if (provider === "gemini") return process.env.GEMINI_API_KEY;
  if (provider === "openrouter") return process.env.OPENROUTER_API_KEY;
  if (provider === "qwen") return process.env.QWEN_API_KEY;
  if (provider === "groq") return process.env.GROQ_API_KEY;
  if (provider === "claude") return process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY;
  if (provider === "nvidia") return process.env.NVIDIA_API_KEY;
  if (provider === "elevenlabs") return process.env.ELEVENLABS_API_KEY;
  return process.env.OPENAI_API_KEY;
};

// ── Chaves nomeadas por provedor (tabela AiProviderKeys, tela APIs) ────────
// Um provedor pode ter várias chaves. A cadeia do módulo IA pode apontar para
// uma chave específica (keyId); vazio = chave padrão do provedor. Ordem de
// resolução: chave pedida → chave padrão do provedor → Setting legado
// ("<provedor>ApiKey") → variável de ambiente.
const normalizeKeyId = (keyId?: string | number | null): number | null => {
  const parsed = Number(keyId);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

let providerKeysTableMissingWarned = false;

const findProviderKeyRecord = async (
  provider: AIProviderName,
  keyId?: string | number | null
): Promise<AiProviderKey | null> => {
  try {
    const id = normalizeKeyId(keyId);
    if (id) {
      const record = await AiProviderKey.findOne({ where: { id, provider, active: true } });
      if (record?.apiKey?.trim()) return record;
      // Chave apontada foi removida/desativada: cai para a padrão do provedor.
    }
    const [record] = await AiProviderKey.findAll({
      where: { provider, active: true },
      order: [["isDefault", "DESC"], ["id", "ASC"]],
      limit: 1
    });
    return record?.apiKey?.trim() ? record : null;
  } catch (err: any) {
    if (!providerKeysTableMissingWarned) {
      providerKeysTableMissingWarned = true;
      logger.warn(
        `[AIProvider] tabela AiProviderKeys indisponível (${err?.message}); usando a chave legada de Settings. Rode as migrations.`
      );
    }
    return null;
  }
};

export const getSystemProviderKey = async (
  provider: AIProviderName,
  keyId?: string | number | null
): Promise<string | undefined> => {
  const record = await findProviderKeyRecord(provider, keyId);
  if (record) return record.apiKey.trim();
  return (
    (await getProviderSetting(SYSTEM_COMPANY_ID, AI_KEY_SETTING_MAP[provider])) ||
    getEnvKeyForProvider(provider)
  );
};

// Identificador de uma posição da cadeia para controle de falhas em runtime:
// "openai" (chave padrão) ou "openai:12" (chave específica). Permite que a
// contingência seja o MESMO provedor com OUTRA chave.
export const buildProviderFailureTag = (
  provider: string,
  keyId?: string | number | null
): string => {
  const id = normalizeKeyId(keyId);
  return id ? `${provider}:${id}` : provider;
};

// Carrega a configuração padrão definida pelo SuperAdmin para os agentes de atendimento interno.
// Esses valores não são acessíveis pelo usuário final — são 100% server-side.
const getAttendanceAiConfig = async (): Promise<{
  primaryProvider: AIProviderName;
  primaryModel: string;
  primaryKeyId: string;
  fallbackProvider: AIProviderName | null;
  fallbackModel: string;
  fallbacks: Array<{ provider: AIProviderName; model: string; keyId: string }>;
  strategy: string;
}> => {
  const primary = await getProviderSetting(SYSTEM_COMPANY_ID, "attendanceAiPrimaryProvider");
  const primaryModel = (await getProviderSetting(SYSTEM_COMPANY_ID, "attendanceAiPrimaryModel")) || "";
  const primaryKeyId = (await getProviderSetting(SYSTEM_COMPANY_ID, "attendanceAiPrimaryKeyId")) || "";
  const strategy = (await getProviderSetting(SYSTEM_COMPANY_ID, "attendanceAiStrategy")) || "primary_only";

  // Cadeia de contingência: até 10 provedores reserva, tentados em ordem
  // (contingência 1 → 2 → ... → 10) quando o anterior falha por cota/limite.
  // O slot 1 usa as chaves legadas sem número (attendanceAiFallbackProvider).
  // Cada slot pode apontar para uma chave nomeada específica (…KeyId).
  const fallbackKeys: Array<[string, string, string]> = [];
  for (let i = 1; i <= 10; i += 1) {
    fallbackKeys.push(
      i === 1
        ? ["attendanceAiFallbackProvider", "attendanceAiFallbackModel", "attendanceAiFallbackKeyId"]
        : [`attendanceAiFallback${i}Provider`, `attendanceAiFallback${i}Model`, `attendanceAiFallback${i}KeyId`]
    );
  }
  const fallbacks: Array<{ provider: AIProviderName; model: string; keyId: string }> = [];
  for (const [providerKey, modelKey, keyIdKey] of fallbackKeys) {
    const raw = await getProviderSetting(SYSTEM_COMPANY_ID, providerKey);
    if (!raw) continue;
    fallbacks.push({
      provider: normalizeProvider(raw),
      model: (await getProviderSetting(SYSTEM_COMPANY_ID, modelKey)) || "",
      keyId: (await getProviderSetting(SYSTEM_COMPANY_ID, keyIdKey)) || ""
    });
  }

  return {
    primaryProvider: normalizeProvider(primary),
    primaryModel,
    primaryKeyId,
    fallbackProvider: fallbacks[0]?.provider || null,
    fallbackModel: fallbacks[0]?.model || "",
    fallbacks,
    strategy,
  };
};

// Erros que justificam acionar a contingência em RUNTIME: cota/limite de
// taxa/instabilidade do provedor. Erro de configuração (401 chave inválida)
// fica de fora de propósito — alternar silenciosamente mascararia o problema.
export const isRetryableProviderError = (err: any): boolean => {
  const status = Number(
    err?.status || err?.statusCode || err?.response?.status || 0
  );
  const message = String(
    err?.response?.data?.error?.message || err?.message || ""
  ).toLowerCase();

  if ([402, 429, 500, 502, 503, 529].includes(status)) return true;

  return (
    message.includes("quota") ||
    message.includes("exceeded") ||
    message.includes("insufficient_quota") ||
    message.includes("insufficient credit") ||
    message.includes("no_credits") ||
    message.includes("resource_exhausted") ||
    message.includes("rate limit") ||
    message.includes("overloaded")
  );
};

// Contingência dos Agentes de Atendimento aplicada em RUNTIME. O resolve
// inicial (resolveAIProviderConfig) só troca de provedor quando a chave do
// principal está AUSENTE; quando o principal TEM chave mas falha na execução
// (cota/429 — ex.: OpenAI sem crédito), os chamadores usam esta função para
// obter o PRÓXIMO provedor da cadeia de contingência (até 3 reservas) que
// ainda não falhou e tem chave. Retorna null quando a cadeia se esgotou.
//
// `failedProviders` aceita o nome do provedor ("openai" = posição com a chave
// padrão) ou a tag da posição ("openai:12" = chave nomeada específica, ver
// buildProviderFailureTag). Assim a contingência pode ser o mesmo provedor
// com outra chave. Os chamadores devem registrar `failureTag` do resultado.
export const resolveRuntimeFallbackConfig = async (
  failedProviders: string | string[]
): Promise<{ provider: AIProviderName; model: string; apiKey: string; keyId: string; failureTag: string } | null> => {
  const attendanceConfig = await getAttendanceAiConfig();
  if (attendanceConfig.strategy !== "fallback_on_error") return null;

  const failed = Array.isArray(failedProviders)
    ? failedProviders
    : [failedProviders];

  for (const fallback of attendanceConfig.fallbacks) {
    const failureTag = buildProviderFailureTag(fallback.provider, fallback.keyId);
    if (failed.includes(failureTag)) continue;
    const apiKey = await getSystemProviderKey(fallback.provider, fallback.keyId);
    if (!apiKey) continue;
    return {
      provider: fallback.provider,
      model: fallback.model || "",
      apiKey,
      keyId: fallback.keyId || "",
      failureTag
    };
  }

  return null;
};

// ── Categorias de IA: Mídia (leitura de imagem/doc/PDF) e Áudio (voz) ──────
// Cada categoria tem provedor principal + até 10 contingências + estratégia,
// configurados pelo superadmin (Setting companyId=1, prefixos mediaAi/audioAi).
export type AiCategory = "media" | "audio" | "transcription";

export interface CategoryChainEntry {
  provider: string;
  model: string;
  apiKey: string;
  keyId?: string;
  azure?: AzureVoiceConfig;
}

const CATEGORY_PREFIX: Record<AiCategory, string> = {
  media: "mediaAi",
  audio: "audioAi",
  transcription: "transcriptionAi"
};

// Cadeia ORDENADA (principal → contingências) apenas com provedores que têm
// chave resolvida. Providers internos e Azure não exigem chave global.
export const getCategoryAiChain = async (
  category: AiCategory
): Promise<CategoryChainEntry[]> => {
  const prefix = CATEGORY_PREFIX[category];
  const primaryProvider = (await getProviderSetting(SYSTEM_COMPANY_ID, `${prefix}PrimaryProvider`)) || "";
  if (!primaryProvider) return category === "transcription" ? getCategoryAiChain("media") : [];

  const strategy = (await getProviderSetting(SYSTEM_COMPANY_ID, `${prefix}Strategy`)) || "primary_only";

  const entries: Array<{ provider: string; model: string; keyId: string }> = [
    {
      provider: primaryProvider,
      model: (await getProviderSetting(SYSTEM_COMPANY_ID, `${prefix}PrimaryModel`)) || "",
      keyId: (await getProviderSetting(SYSTEM_COMPANY_ID, `${prefix}PrimaryKeyId`)) || ""
    }
  ];

  if (strategy === "fallback_on_error") {
    for (let i = 1; i <= 10; i += 1) {
      const provider = await getProviderSetting(SYSTEM_COMPANY_ID, `${prefix}Fallback${i}Provider`);
      if (!provider) continue;
      entries.push({
        provider,
        model: (await getProviderSetting(SYSTEM_COMPANY_ID, `${prefix}Fallback${i}Model`)) || "",
        keyId: (await getProviderSetting(SYSTEM_COMPANY_ID, `${prefix}Fallback${i}KeyId`)) || ""
      });
    }
  }

  const chain: CategoryChainEntry[] = [];
  for (const entry of entries) {
    if (entry.provider === "qwen") continue;
    if (category === "audio" && entry.provider === "azure") {
      const key = await getProviderSetting(SYSTEM_COMPANY_ID, "azureSpeechKey");
      const region = await getProviderSetting(SYSTEM_COMPANY_ID, "azureSpeechRegion");
      if (key && region) {
        chain.push({
          ...entry,
          apiKey: "",
          azure: {
            key,
            region,
            voice: (await getProviderSetting(SYSTEM_COMPANY_ID, "azureSpeechVoice")) || undefined
          }
        });
      }
      continue;
    }
    if (category === "audio" && entry.provider === "wa_voice_local") {
      chain.push({ ...entry, apiKey: "" });
      continue;
    }
    const apiKey = await getSystemProviderKey(entry.provider as AIProviderName, entry.keyId);
    if (apiKey) chain.push({ ...entry, apiKey });
  }
  return chain;
};

export const getElevenLabsVoiceId = async (): Promise<string> =>
  (await getProviderSetting(SYSTEM_COMPANY_ID, "elevenlabsVoiceId")) ||
  "21m00Tcm4TlvDq8ikWAM"; // voz padrão (Rachel, multilíngue)

const resolveCompanyUsageMode = (company: Company): AIUsageMode => {
  return company.aiUsageMode === "own" ? "own" : "system";
};

const resolveUsageMode = (
  company: Company,
  promptUsageMode?: PromptUsageMode | null
): AIUsageMode => {
  if (promptUsageMode === "own" || promptUsageMode === "system") {
    return promptUsageMode;
  }

  return resolveCompanyUsageMode(company);
};

const resolvePlanAiEnabled = (plan?: Plan | null): boolean => {
  if (!plan) return false;
  if (typeof plan.aiEnabled === "boolean") {
    return Boolean(plan.aiEnabled);
  }
  return Boolean(plan.useOpenAi);
};

const resolvePlanAiAgentEnabled = (plan?: Plan | null): boolean => {
  if (!plan) return false;
  if (typeof plan.aiAgentEnabled === "boolean") {
    return Boolean(plan.aiAgentEnabled);
  }
  return Boolean(plan.useOpenAi);
};

export const getMaskedSecret = (value?: string | null): string => {
  if (!value) return "";
  if (value.length <= 8) return "********";
  return `${value.slice(0, 4)}********${value.slice(-4)}`;
};

export const getPlanAiSnapshot = (plan?: Plan | null) => ({
  aiEnabled: resolvePlanAiEnabled(plan),
  aiAgentEnabled: resolvePlanAiAgentEnabled(plan),
  aiDailyCredits:
    typeof plan?.aiDailyCredits === "number" ? plan.aiDailyCredits : (plan?.aiCredits || 0)
});

const SYSTEM_COMPANY_ID = 1;

export const getCompanyAiSettings = async (companyId: number) => {
  const company = await loadCompanyWithPlan(companyId);

  // Cascade: if the company has no own aiProvider setting, fall back to the system (companyId=1) setting
  const ownProviderSetting = await getProviderSetting(companyId, "aiProvider");
  const systemProviderSetting = companyId !== SYSTEM_COMPANY_ID
    ? await getProviderSetting(SYSTEM_COMPANY_ID, "aiProvider")
    : null;
  const preferredProviderSetting = ownProviderSetting || systemProviderSetting;

  const ownOpenAiKey = await getProviderSetting(companyId, AI_KEY_SETTING_MAP.openai);
  const ownGeminiKey = await getProviderSetting(companyId, AI_KEY_SETTING_MAP.gemini);
  const ownOpenRouterKey = await getProviderSetting(companyId, AI_KEY_SETTING_MAP.openrouter);
  const ownQwenKey = await getProviderSetting(companyId, AI_KEY_SETTING_MAP.qwen);
  const ownGroqKey = await getProviderSetting(companyId, AI_KEY_SETTING_MAP.groq);
  const ownClaudeKey = await getProviderSetting(companyId, AI_KEY_SETTING_MAP.claude);
  const ownNvidiaKey = await getProviderSetting(companyId, AI_KEY_SETTING_MAP.nvidia);
  const creditInfo = await getCreditInfo(companyId);

  return {
    company,
    plan: company.plan || null,
    companyId,
    usageMode: resolveCompanyUsageMode(company),
    preferredProvider: normalizeProvider(
      preferredProviderSetting || company.aiPreferredProvider || DEFAULT_SYSTEM_PROVIDER
    ),
    ownKeys: {
      openai: ownOpenAiKey,
      gemini: ownGeminiKey,
      openrouter: ownOpenRouterKey,
      qwen: ownQwenKey,
      groq: ownGroqKey,
      claude: ownClaudeKey,
      nvidia: ownNvidiaKey
    },
    maskedKeys: {
      openai: getMaskedSecret(ownOpenAiKey),
      gemini: getMaskedSecret(ownGeminiKey),
      openrouter: getMaskedSecret(ownOpenRouterKey),
      qwen: getMaskedSecret(ownQwenKey),
      groq: getMaskedSecret(ownGroqKey),
      claude: getMaskedSecret(ownClaudeKey),
      nvidia: getMaskedSecret(ownNvidiaKey)
    },
    creditInfo,
    planInfo: getPlanAiSnapshot(company.plan)
  };
};

export const assertAiFeatureAccess = async (
  companyId: number,
  feature: "general" | "agent" | "external_agent" | "conversation_analysis" = "general"
) => {
  const company = await loadCompanyWithPlan(companyId);
  const planInfo = getPlanAiSnapshot(company.plan);

  if (!planInfo.aiEnabled) {
    throw new AppError("Seu plano não possui acesso ao módulo de IA.", 403);
  }

  if (feature === "agent" && !planInfo.aiAgentEnabled) {
    throw new AppError("Seu plano não possui acesso a agentes de IA internos.", 403);
  }

  if (feature === "external_agent") {
    if (!planInfo.aiAgentEnabled) {
      throw new AppError("Seu plano não possui acesso ao módulo de agentes de IA.", 403);
    }
    const aiExternalAgentEnabled = typeof company.plan?.aiExternalAgentEnabled === "boolean"
      ? company.plan.aiExternalAgentEnabled
      : true;
    if (!aiExternalAgentEnabled) {
      throw new AppError("Seu plano não possui acesso a agentes externos N8N.", 403);
    }
  }

  return { company, plan: company.plan || null, planInfo };
};

// Modelo usado no modo sistema quando o superadmin configurou o provedor mas
// deixou o modelo em branco. Sem isto, o modelo vazio fazia cada caminho
// (agente do WhatsApp, agente do hub, teste do agente) cair no modelo gravado
// no PROMPT, que é de outro provedor: "allam-2-7b" do Groq indo para a OpenAI
// vira 404, e o gestor lê "Internal server error" sem nenhuma pista.
const SYSTEM_DEFAULT_MODELS: Record<AIProviderName, string> = {
  openai: "gpt-4o-mini",
  gemini: "gemini-2.0-flash",
  openrouter: "deepseek/deepseek-chat-v3.1:free",
  qwen: QWEN_DEFAULT_MODEL,
  groq: "llama-3.1-8b-instant",
  claude: "claude-sonnet-4-5",
  nvidia: "meta/llama-3.3-70b-instruct",
  elevenlabs: ""
};

export const resolveAIProviderConfig = async ({
  companyId,
  provider,
  promptId = null,
  promptUsageMode = "company_default",
  requestType = "agent",
  model = null
}: ResolveConfigParams): Promise<ResolvedAIConfig> => {
  const featureToCheck = requestType === "crm_assistant" || requestType === "copilot" || requestType === "social_post" || requestType === "social_analytics" || requestType === "conversation_analysis"
    ? "general"
    : requestType === "external_agent"
      ? "external_agent"
      : "agent";

  const { company, planInfo } = await assertAiFeatureAccess(companyId, featureToCheck);

  const usageMode = resolveUsageMode(company, promptUsageMode);
  const creditInfo = await getCreditInfo(companyId);

  if (usageMode === "system" && planInfo.aiDailyCredits > 0 && !creditInfo.hasCredits) {
    throw new AppError("NO_CREDITS", 402);
  }

  // Centralização: quando a empresa usa créditos do SISTEMA, TODAS as IAs
  // internas (agentes, copilotos, assistente CRM, ferramentas de prompt)
  // resolvem provedor/modelo pela "Configuração padrão dos Agentes de
  // Atendimento" do SuperAdmin — módulo único, com cadeia de contingência.
  // O provider/model vindo do frontend é IGNORADO neste modo.
  if (usageMode === "system") {
    const attendanceConfig = await getAttendanceAiConfig();
    let resolvedProvider = attendanceConfig.primaryProvider;
    let resolvedModel = attendanceConfig.primaryModel;
    let systemKey = await getSystemProviderKey(resolvedProvider, attendanceConfig.primaryKeyId);

    if (!systemKey && attendanceConfig.strategy === "fallback_on_error") {
      // Percorre a cadeia de contingência (até 10 reservas) atrás do primeiro
      // provedor com chave de sistema configurada.
      for (const fallback of attendanceConfig.fallbacks) {
        const fallbackKey = await getSystemProviderKey(fallback.provider, fallback.keyId);
        if (fallbackKey) {
          resolvedProvider = fallback.provider;
          resolvedModel = fallback.model;
          systemKey = fallbackKey;
          break;
        }
      }
    }

    if (systemKey) {
      return {
        provider: resolvedProvider,
        model:
          String(resolvedModel || "").trim() ||
          SYSTEM_DEFAULT_MODELS[resolvedProvider] ||
          "",
        usageMode,
        apiKey: systemKey,
        shouldConsumeCredits: true,
        creditInfo,
        plan: company.plan || null,
        company
      };
    }

    // Agentes de atendimento seguem exigindo chave de sistema (comportamento
    // original). Os demais fluxos caem para a cascata abaixo, que ainda cobre
    // o fallback transparente para a chave própria da empresa.
    if (requestType === "agent" || requestType === "agent_test") {
      throw new AppError(
        `Nenhuma chave de sistema ${getProviderDisplayName(resolvedProvider)} configurada para agentes de atendimento.`,
        503
      );
    }
  }

  // Cascade provider for non-agent or own-key scenarios:
  // frontend provider → company setting → system (companyId=1) setting → company column → global default
  const companyProviderSetting = await getProviderSetting(companyId, "aiProvider");
  const systemProviderSetting = companyId !== SYSTEM_COMPANY_ID
    ? await getProviderSetting(SYSTEM_COMPANY_ID, "aiProvider")
    : null;
  const selectedProvider = normalizeProvider(
    provider || companyProviderSetting || systemProviderSetting || company.aiPreferredProvider
  );

  if (usageMode === "own") {
    const ownKey = await getProviderSetting(companyId, AI_KEY_SETTING_MAP[selectedProvider]);
    if (!ownKey) {
      throw new AppError(
        `Nenhuma chave ${getProviderDisplayName(selectedProvider)} foi configurada para esta empresa.`,
        503
      );
    }

    return {
      provider: selectedProvider,
      model: model || "",
      usageMode,
      apiKey: ownKey,
      shouldConsumeCredits: false,
      creditInfo,
      plan: company.plan || null,
      company
    };
  }

  const systemKey = await getSystemProviderKey(selectedProvider);

  if (systemKey) {
    return {
      provider: selectedProvider,
      model: model || "",
      usageMode,
      apiKey: systemKey,
      shouldConsumeCredits: true,
      creditInfo,
      plan: company.plan || null,
      company
    };
  }

  // Fallback: if company saved their own key but aiUsageMode was never switched to "own",
  // use the company key transparently so the assistant works regardless of mode configuration.
  if (companyId !== SYSTEM_COMPANY_ID) {
    const ownKeyFallback = await getProviderSetting(companyId, AI_KEY_SETTING_MAP[selectedProvider]);
    if (ownKeyFallback) {
      return {
        provider: selectedProvider,
        model: model || "",
        usageMode: "own",
        apiKey: ownKeyFallback,
        shouldConsumeCredits: false,
        creditInfo,
        plan: company.plan || null,
        company
      };
    }
  }

  throw new AppError(
    `Nenhuma chave de sistema ${getProviderDisplayName(selectedProvider)} foi configurada.`,
    503
  );
};

export const registerAIUsage = async ({
  companyId,
  provider,
  usageMode,
  requestType,
  promptId = null,
  model = null,
  status,
  errorCode = null,
  creditsConsumed = 0,
  metadata = {}
}: LogUsageParams): Promise<void> => {
  await AIUsageLog.create({
    companyId,
    promptId,
    provider,
    usageMode,
    requestType,
    model,
    status,
    errorCode,
    creditsConsumed,
    metadata
  }).catch(() => undefined);
};

export const finalizeAIUsage = async ({
  companyId,
  provider,
  usageMode,
  requestType,
  promptId = null,
  model = null,
  status,
  errorCode = null,
  metadata = {},
  forceCreditConsumption = false
}: Omit<LogUsageParams, "creditsConsumed">) => {
  let creditsConsumed = 0;

  if (status === "success" && (usageMode === "system" || forceCreditConsumption)) {
    await consumeCredit(companyId);
    creditsConsumed = 1;
  }

  await registerAIUsage({
    companyId,
    provider,
    usageMode,
    requestType,
    promptId,
    model,
    status,
    errorCode,
    creditsConsumed,
    metadata
  });

  return getCreditInfo(companyId);
};

export const buildPromptRuntimeConfig = async (prompt: Prompt, companyId: number) => {
  // Note: when usageMode === "system", resolveAIProviderConfig ignores prompt.provider/model
  // and uses the SuperAdmin attendance config instead. This is enforced server-side.
  const resolved = await resolveAIProviderConfig({
    companyId,
    provider: prompt.provider,
    promptUsageMode: (prompt.aiUsageMode as PromptUsageMode) || "company_default",
    promptId: prompt.id,
    requestType: "agent",
    model: prompt.model
  });

  return {
    // For system mode: resolved.provider = attendanceAiPrimaryProvider (SuperAdmin-controlled)
    // For own mode: resolved.provider = prompt.provider (company-configured)
    provider: resolved.provider,
    model: resolved.model,
    apiKey: resolved.apiKey,
    usageMode: resolved.usageMode,
    shouldConsumeCredits: resolved.shouldConsumeCredits,
    creditInfo: resolved.creditInfo
  };
};

export const upsertCompanyAiSetting = async (
  companyId: number,
  key: string,
  value?: string | null
) => {
  const normalizedValue = value?.trim() || "";
  const setting = await Setting.findOne({ where: { companyId, key } });

  if (setting) {
    await setting.update({ value: normalizedValue });
    return setting;
  }

  return Setting.create({
    companyId,
    key,
    value: normalizedValue
  });
};

export const getPromptSafeResponse = (prompt: Prompt) => {
  const payload = prompt.toJSON() as Record<string, any>;
  payload.apiKey = "";
  payload.voiceKey = "";
  payload.hasLegacyVoiceKey = Boolean(prompt.getDataValue("voiceKey"));
  payload.hasLegacyApiKey = Boolean(prompt.getDataValue("apiKey"));
  return payload;
};
