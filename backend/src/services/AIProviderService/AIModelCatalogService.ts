import { QWEN_BASE_URL } from "./QwenChatClient";
import axios from "axios";
import Setting from "../../models/Setting";
import AiProviderKey from "../../models/AiProviderKey";
import AppError from "../../errors/AppError";
import logger from "../../utils/logger";
import { getMaskedSecret, getSystemProviderKey } from "./AIProviderService";

export type AIProviderName = "openai" | "gemini" | "openrouter" | "groq" | "claude" | "nvidia" | "elevenlabs" | "qwen";

export type AIModelCapability = "text" | "tts" | "stt" | "vision";

const CAPABILITIES: AIModelCapability[] = ["text", "tts", "stt", "vision"];

export interface AIModelInfo {
  id: string;
  name: string;
  provider: AIProviderName;
  contextLength?: number | null;
  created?: number | null;
  capabilities?: AIModelCapability[];
}

// Chave nomeada (tabela AiProviderKeys) exposta ao frontend, sem o segredo.
export interface AIProviderKeySummary {
  id: number;
  provider: AIProviderName;
  name: string;
  maskedApiKey: string;
  models: AIModelInfo[];
  modelsCount: number;
  lastSyncAt: string | null;
  isDefault: boolean;
  active: boolean;
  createdAt: string | null;
}

export interface GlobalAIProviderConfig {
  provider: AIProviderName;
  apiKey: string;
  maskedApiKey: string;
  hasApiKey: boolean;
  models: AIModelInfo[];
  lastSyncAt?: string | null;
  keys: AIProviderKeySummary[];
}

const SYSTEM_COMPANY_ID = 1;

const PROVIDERS: AIProviderName[] = ["openai", "gemini", "openrouter", "groq", "claude", "nvidia", "elevenlabs", "qwen"];

// Cadeias de contingência por categoria (Texto/Mídia/Áudio): até 10 reservas.
export const MAX_AI_FALLBACKS = 10;

const KEY_MAP: Record<AIProviderName, string> = {
  openai: "openaiApiKey",
  gemini: "geminiApiKey",
  openrouter: "openrouterApiKey",
  qwen: "qwenApiKey",
  groq: "groqApiKey",
  claude: "claudeApiKey",
  nvidia: "nvidiaApiKey",
  elevenlabs: "elevenlabsApiKey"
};

const MODELS_KEY_MAP: Record<AIProviderName, string> = {
  openai: "openaiModels",
  gemini: "geminiModels",
  openrouter: "openrouterModels",
  qwen: "qwenModels",
  groq: "groqModels",
  claude: "claudeModels",
  nvidia: "nvidiaModels",
  elevenlabs: "elevenlabsModels"
};

const LAST_SYNC_KEY_MAP: Record<AIProviderName, string> = {
  openai: "openaiModelsLastSyncAt",
  gemini: "geminiModelsLastSyncAt",
  openrouter: "openrouterModelsLastSyncAt",
  qwen: "qwenModelsLastSyncAt",
  groq: "groqModelsLastSyncAt",
  claude: "claudeModelsLastSyncAt",
  nvidia: "nvidiaModelsLastSyncAt",
  elevenlabs: "elevenlabsModelsLastSyncAt"
};

// Chaves de Setting das contingências de TEXTO: o slot 1 mantém o nome legado
// (attendanceAiFallbackProvider/Model, sem número) por compatibilidade.
export const textFallbackSettingKeys = (index: number): [string, string, string] =>
  index === 1
    ? ["attendanceAiFallbackProvider", "attendanceAiFallbackModel", "attendanceAiFallbackKeyId"]
    : [`attendanceAiFallback${index}Provider`, `attendanceAiFallback${index}Model`, `attendanceAiFallback${index}KeyId`];

export const categoryFallbackSettingKeys = (
  prefix: "mediaAi" | "audioAi" | "transcriptionAi",
  index: number
): [string, string, string] => [
  `${prefix}Fallback${index}Provider`,
  `${prefix}Fallback${index}Model`,
  `${prefix}Fallback${index}KeyId`
];

export const getSystemCompanyId = () => SYSTEM_COMPANY_ID;

const getSetting = async (key: string): Promise<string> => {
  const setting = await Setting.findOne({ where: { companyId: SYSTEM_COMPANY_ID, key } });
  return setting?.value || "";
};

// Remove definitivamente a chave do provedor da base (Settings do sistema),
// junto com o catálogo de modelos sincronizado e o timestamp de sync — usado
// pelo superadmin quando não quer mais usar o provedor.
export const deleteProviderKey = async (provider: AIProviderName) => {
  await Setting.destroy({
    where: {
      companyId: SYSTEM_COMPANY_ID,
      key: [
        KEY_MAP[provider],
        MODELS_KEY_MAP[provider],
        LAST_SYNC_KEY_MAP[provider]
      ]
    }
  });
};

export const upsertSystemSetting = async (key: string, value?: string | null) => {
  const normalizedValue = value || "";
  const setting = await Setting.findOne({ where: { companyId: SYSTEM_COMPANY_ID, key } });

  if (setting) {
    await setting.update({ value: normalizedValue });
    return setting;
  }

  return Setting.create({
    companyId: SYSTEM_COMPANY_ID,
    key,
    value: normalizedValue
  });
};

// ── Capacidades por modelo (text/tts/stt/vision) ───────────────────────────
// Heurística por id + listas curadas por provedor, avaliada em tempo de
// leitura — catálogos sincronizados antes desta feature também são
// classificados, sem necessidade de re-sincronizar ou migration. Metadados
// reais da API do provedor (quando existem, ex. OpenRouter architecture)
// têm precedência sobre a heurística.
const GEMINI_VISION_EXCLUSIONS = [
  /^imagen/, /^veo/, /embedding/, /aqa/, /-tts/, /native-audio/, /-image(-|$)/
];

export const getModelCapabilities = (
  provider: AIProviderName,
  id: string,
  metadata?: { visionInput?: boolean; audioOutput?: boolean }
): AIModelCapability[] => {
  const modelId = String(id || "").toLowerCase();
  const capabilities = new Set<AIModelCapability>(["text"]);
  if (metadata?.visionInput) capabilities.add("vision");

  const add = (capability: AIModelCapability, patterns: RegExp[]) => {
    if (patterns.some(pattern => pattern.test(modelId))) capabilities.add(capability);
  };

  switch (provider) {
    case "openai":
      add("tts", [/^tts-/, /-tts(-|$)/]);
      add("stt", [/^whisper/, /-transcribe(-|$)/]);
      // Modelos de fala (whisper/transcribe) não leem imagem mesmo tendo "4o" no nome.
      if (!capabilities.has("tts") && !capabilities.has("stt")) {
        add("vision", [/^gpt-4o/, /^chatgpt-4o/, /^gpt-4\.1/, /^gpt-4\.5/, /^gpt-4-turbo/, /^gpt-4-vision/, /^gpt-5/, /^o1(?!-mini)/, /^o3/, /^o4/]);
      }
      break;
    case "groq":
      add("tts", [/orpheus/, /playai-tts/]);
      add("stt", [/whisper/]);
      if (!capabilities.has("tts") && !capabilities.has("stt")) {
        add("vision", [/llama-4/]);
      }
      break;
    case "gemini":
      add("tts", [/-tts/]);
      if (!capabilities.has("tts") && !GEMINI_VISION_EXCLUSIONS.some(pattern => pattern.test(modelId))) {
        add("vision", [/^gemini-/]);
      }
      break;
    case "openrouter":
      // GPT Audio (chat com saída de áudio) sintetiza voz via chat/completions;
      // Lyria gera MÚSICA, não voz — excluída mesmo com output_modalities=audio.
      if (metadata?.audioOutput && !/lyria|music/.test(modelId)) capabilities.add("tts");
      add("tts", [/-tts(-|$)/, /gpt-audio/]);
      add("stt", [/whisper/, /-transcribe/]);
      if (!capabilities.has("tts") && !capabilities.has("stt")) {
        add("vision", [/gpt-4o/, /gpt-4\.1/, /gpt-5/, /llama-4/, /gemini/, /claude-[3-9]/, /pixtral/, /qvq/, /vision/]);
      }
      break;
    case "claude":
      if (!capabilities.has("tts") && !capabilities.has("stt")) {
        add("vision", [/claude-3/, /claude-4/, /claude-(opus|sonnet|haiku)/]);
      }
      break;
    case "nvidia":
      add("vision", [/vision/, /-vl/, /vila/]);
      break;
    case "elevenlabs":
      capabilities.add("tts");
      break;
    case "qwen":
      add("vision", [/-vl/]);
      add("stt", [/audio/]);
      break;
    default:
      break;
  }

  return Array.from(capabilities);
};

const parseModels = (value: string, provider: AIProviderName): AIModelInfo[] => {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(model => {
      const id = String(model.id || model.name || "");
      const storedCapabilities = Array.isArray(model.capabilities)
        ? model.capabilities.filter((capability: any) => CAPABILITIES.includes(capability))
        : [];
      // Segurança de leitura: catálogos sincronizados por versões anteriores
      // podem ter "tts" persistido em modelos de MÚSICA (ex. Lyria do
      // OpenRouter) — nunca são voz, independente do que está gravado.
      const isMusic = /lyria|music/i.test(id);
      const capabilities = storedCapabilities.length
        ? (isMusic ? storedCapabilities.filter(capability => capability !== "tts") : storedCapabilities)
        : getModelCapabilities(provider, id);
      return {
        id,
        name: String(model.name || model.id || ""),
        provider,
        contextLength: model.contextLength ?? null,
        created: model.created ?? null,
        capabilities
      };
    }).filter(model => model.id);
  } catch {
    return [];
  }
};

// ── Chaves nomeadas por provedor (AiProviderKeys) ──────────────────────────
const isValidProvider = (provider: string): provider is AIProviderName =>
  PROVIDERS.includes(provider as AIProviderName);

const toKeySummary = (record: AiProviderKey): AIProviderKeySummary => {
  const models = parseModels(record.models || "", record.provider as AIProviderName);
  return {
    id: record.id,
    provider: record.provider as AIProviderName,
    name: record.name,
    maskedApiKey: getMaskedSecret(record.apiKey),
    models,
    modelsCount: models.length,
    lastSyncAt: record.lastSyncAt ? new Date(record.lastSyncAt).toISOString() : null,
    isDefault: Boolean(record.isDefault),
    active: record.active !== false,
    createdAt: record.createdAt ? new Date(record.createdAt).toISOString() : null
  };
};

let keysTableWarned = false;

const safeListKeyRecords = async (provider?: AIProviderName): Promise<AiProviderKey[]> => {
  try {
    return await AiProviderKey.findAll({
      where: provider ? { provider } : undefined,
      order: [["provider", "ASC"], ["isDefault", "DESC"], ["id", "ASC"]]
    });
  } catch (err: any) {
    if (!keysTableWarned) {
      keysTableWarned = true;
      logger.warn(`[AIModelCatalog] tabela AiProviderKeys indisponível (${err?.message}). Rode as migrations.`);
    }
    return [];
  }
};

export const listProviderKeys = async (provider?: AIProviderName): Promise<AIProviderKeySummary[]> =>
  (await safeListKeyRecords(provider)).map(toKeySummary);

const findKeyRecordOrFail = async (id: number): Promise<AiProviderKey> => {
  const record = await AiProviderKey.findByPk(id);
  if (!record) throw new AppError("Chave de API não encontrada.", 404);
  return record;
};

// Garante uma única chave padrão por provedor. Sem `preferredId`, promove a
// mais antiga ativa quando nenhuma está marcada.
const ensureSingleDefault = async (provider: AIProviderName, preferredId?: number | null) => {
  const records = await AiProviderKey.findAll({
    where: { provider },
    order: [["id", "ASC"]]
  });
  if (!records.length) return;

  let target = preferredId ? records.find(r => r.id === preferredId) : null;
  if (!target) target = records.find(r => r.isDefault && r.active !== false) || null;
  if (!target) target = records.find(r => r.active !== false) || records[0];

  for (const record of records) {
    const shouldBeDefault = record.id === target.id;
    if (Boolean(record.isDefault) !== shouldBeDefault) {
      await record.update({ isDefault: shouldBeDefault });
    }
  }
};

// Mescla o catálogo da chave no catálogo do provedor (Setting
// "<provedor>Models"), que segue sendo a lista usada pelas telas.
const mergeProviderCatalog = async (provider: AIProviderName, models: AIModelInfo[]) => {
  const current = parseModels(await getSetting(MODELS_KEY_MAP[provider]), provider);
  const byId = new Map<string, AIModelInfo>();
  current.forEach(model => byId.set(model.id, model));
  models.forEach(model => byId.set(model.id, model));
  const merged = Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
  await upsertSystemSetting(MODELS_KEY_MAP[provider], JSON.stringify(merged));
  await upsertSystemSetting(LAST_SYNC_KEY_MAP[provider], new Date().toISOString());
};

export const syncProviderKeyModels = async (id: number): Promise<AIProviderKeySummary> => {
  const record = await findKeyRecordOrFail(id);
  const provider = record.provider as AIProviderName;
  let models: AIModelInfo[];
  try {
    models = await fetchProviderModels(provider, record.apiKey);
  } catch (err: any) {
    // Não propaga o erro bruto do axios (carrega headers com a chave): extrai
    // a mensagem do provedor (ex. "invalid_api_key" da ElevenLabs) e devolve
    // AppError com o status HTTP correspondente.
    const data = err?.response?.data;
    const providerDetail = typeof data === "string"
      ? data.slice(0, 200)
      : data?.error?.message || data?.detail?.message || err?.message || "erro desconhecido";
    const httpStatus = Number(err?.response?.status) || 502;
    throw new AppError(
      `Falha ao sincronizar modelos ${provider}: ${String(providerDetail).slice(0, 200)}`,
      httpStatus >= 400 && httpStatus < 500 ? 400 : 502
    );
  }
  await record.update({ models: JSON.stringify(models), lastSyncAt: new Date() });
  await mergeProviderCatalog(provider, models);
  return toKeySummary(record);
};

export const createProviderKey = async (params: {
  provider: string;
  name?: string;
  apiKey: string;
  isDefault?: boolean;
}): Promise<{ key: AIProviderKeySummary; syncError: string | null }> => {
  const provider = String(params.provider || "").trim();
  if (!isValidProvider(provider)) throw new AppError("Provedor de IA inválido.", 400);

  const apiKey = String(params.apiKey || "").trim();
  if (!apiKey || apiKey.includes("****")) {
    throw new AppError("Informe a chave de API.", 400);
  }

  const existingCount = await AiProviderKey.count({ where: { provider } });
  const name = String(params.name || "").trim().slice(0, 120) || `Chave ${existingCount + 1}`;

  const duplicate = await AiProviderKey.findOne({ where: { provider, apiKey } });
  if (duplicate) {
    throw new AppError(`Esta chave já está salva como "${duplicate.name}".`, 409);
  }

  const record = await AiProviderKey.create({
    provider,
    name,
    apiKey,
    isDefault: existingCount === 0 || Boolean(params.isDefault),
    active: true
  } as any);
  await ensureSingleDefault(provider, record.isDefault ? record.id : null);

  // Sincroniza o catálogo já na criação. Falha de sync não impede salvar a
  // chave (a tela mostra o aviso e permite sincronizar depois).
  let syncError: string | null = null;
  try {
    await syncProviderKeyModels(record.id);
  } catch (err: any) {
    syncError = err?.response?.data?.error?.message || err?.response?.data?.detail?.message || err?.message || "falha ao sincronizar modelos";
    logger.warn(`[AIModelCatalog] sync inicial da chave ${record.id} (${provider}) falhou: ${syncError}`);
  }

  await record.reload();
  return { key: toKeySummary(record), syncError };
};

export const updateProviderKey = async (
  id: number,
  params: { name?: string; apiKey?: string; isDefault?: boolean; active?: boolean }
): Promise<AIProviderKeySummary> => {
  const record = await findKeyRecordOrFail(id);
  const patch: Record<string, any> = {};

  if (typeof params.name === "string" && params.name.trim()) {
    patch.name = params.name.trim().slice(0, 120);
  }
  if (typeof params.apiKey === "string" && params.apiKey.trim() && !params.apiKey.includes("****")) {
    patch.apiKey = params.apiKey.trim();
    patch.models = null;
    patch.lastSyncAt = null;
  }
  if (typeof params.active === "boolean") patch.active = params.active;
  if (typeof params.isDefault === "boolean") patch.isDefault = params.isDefault;

  await record.update(patch);
  await ensureSingleDefault(
    record.provider as AIProviderName,
    params.isDefault === true ? record.id : null
  );

  if (patch.apiKey) {
    try {
      await syncProviderKeyModels(record.id);
    } catch (err: any) {
      logger.warn(`[AIModelCatalog] sync da chave ${record.id} após troca falhou: ${err?.message}`);
    }
  }

  await record.reload();
  return toKeySummary(record);
};

export const removeProviderKey = async (id: number): Promise<void> => {
  const record = await findKeyRecordOrFail(id);
  const provider = record.provider as AIProviderName;
  await record.destroy();
  await ensureSingleDefault(provider);
};

export const getGlobalAISettings = async () => {
  const preferredProvider = ((await getSetting("aiProvider")) || "openai") as AIProviderName;
  const crmAiSystemPrompt = await getSetting("crmAiSystemPrompt");
  const crmAiDefaultModel = await getSetting("crmAiDefaultModel");
  const attendanceAiPrimaryProvider = ((await getSetting("attendanceAiPrimaryProvider")) || "") as AIProviderName | "";
  const attendanceAiPrimaryModel = await getSetting("attendanceAiPrimaryModel");
  const attendanceAiPrimaryKeyId = await getSetting("attendanceAiPrimaryKeyId");
  const attendanceAiFallbackProvider = ((await getSetting("attendanceAiFallbackProvider")) || "") as AIProviderName | "";
  const attendanceAiFallbackModel = await getSetting("attendanceAiFallbackModel");
  const attendanceAiFallback2Provider = ((await getSetting("attendanceAiFallback2Provider")) || "") as AIProviderName | "";
  const attendanceAiFallback2Model = await getSetting("attendanceAiFallback2Model");
  const attendanceAiFallback3Provider = ((await getSetting("attendanceAiFallback3Provider")) || "") as AIProviderName | "";
  const attendanceAiFallback3Model = await getSetting("attendanceAiFallback3Model");
  const attendanceAiStrategy = await getSetting("attendanceAiStrategy") || "primary_only";

  // Cadeia de TEXTO completa (10 slots; 1..3 são os mesmos campos legados)
  const attendanceAiFallbacks: Array<{ provider: string; model: string; keyId: string }> = [];
  for (let i = 1; i <= MAX_AI_FALLBACKS; i += 1) {
    const [providerKey, modelKey, keyIdKey] = textFallbackSettingKeys(i);
    attendanceAiFallbacks.push({
      provider: (await getSetting(providerKey)) || "",
      model: (await getSetting(modelKey)) || "",
      keyId: (await getSetting(keyIdKey)) || ""
    });
  }

  // Categorias Mídia (leitura de imagens/documentos/PDF) e Áudio (voz)
  const readCategory = async (prefix: "mediaAi" | "audioAi" | "transcriptionAi") => {
    const fallbacks: Array<{ provider: string; model: string; keyId: string }> = [];
    for (let i = 1; i <= MAX_AI_FALLBACKS; i += 1) {
      const [providerKey, modelKey, keyIdKey] = categoryFallbackSettingKeys(prefix, i);
      fallbacks.push({
        provider: (await getSetting(providerKey)) || "",
        model: (await getSetting(modelKey)) || "",
        keyId: (await getSetting(keyIdKey)) || ""
      });
    }
    return {
      primaryProvider: (await getSetting(`${prefix}PrimaryProvider`)) || "",
      primaryModel: (await getSetting(`${prefix}PrimaryModel`)) || "",
      primaryKeyId: (await getSetting(`${prefix}PrimaryKeyId`)) || "",
      strategy: (await getSetting(`${prefix}Strategy`)) || "primary_only",
      fallbacks
    };
  };
  const mediaAi = await readCategory("mediaAi");
  const transcriptionAi = await readCategory("transcriptionAi");
  const audioAi = {
    ...(await readCategory("audioAi")),
    elevenlabsVoiceId: (await getSetting("elevenlabsVoiceId")) || "",
    azureSpeechConfigured: Boolean((await getSetting("azureSpeechKey")) && (await getSetting("azureSpeechRegion"))),
    azureSpeechRegion: (await getSetting("azureSpeechRegion")) || "",
    azureSpeechVoice: (await getSetting("azureSpeechVoice")) || ""
  };

  const allKeys = await listProviderKeys();

  const providers = await Promise.all(PROVIDERS.map(async provider => {
    const legacyKey = await getSetting(KEY_MAP[provider]);
    const keys = allKeys.filter(item => item.provider === provider);
    const defaultKey = keys.find(item => item.isDefault && item.active) || keys.find(item => item.active) || null;

    // Catálogo do provedor = catálogo legado ∪ catálogos de cada chave nomeada.
    const byId = new Map<string, AIModelInfo>();
    parseModels(await getSetting(MODELS_KEY_MAP[provider]), provider).forEach(model => byId.set(model.id, model));
    keys.forEach(key => key.models.forEach(model => byId.set(model.id, model)));
    const models = Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));

    const lastSyncAt = await getSetting(LAST_SYNC_KEY_MAP[provider]);
    const activeMasked = defaultKey?.maskedApiKey || getMaskedSecret(legacyKey);

    return {
      provider,
      apiKey: "",
      maskedApiKey: activeMasked,
      hasApiKey: Boolean(defaultKey) || Boolean(legacyKey.trim()),
      models,
      lastSyncAt: lastSyncAt || null,
      keys
    } satisfies GlobalAIProviderConfig;
  }));

  return {
    preferredProvider: PROVIDERS.includes(preferredProvider) ? preferredProvider : "openai",
    crmAiSystemPrompt,
    crmAiDefaultModel: crmAiDefaultModel || "",
    attendanceAiPrimaryProvider: (PROVIDERS.includes(attendanceAiPrimaryProvider as AIProviderName) ? attendanceAiPrimaryProvider : "") as string,
    attendanceAiPrimaryModel: attendanceAiPrimaryModel || "",
    attendanceAiPrimaryKeyId: attendanceAiPrimaryKeyId || "",
    attendanceAiFallbackProvider: (PROVIDERS.includes(attendanceAiFallbackProvider as AIProviderName) ? attendanceAiFallbackProvider : "") as string,
    attendanceAiFallbackModel: attendanceAiFallbackModel || "",
    attendanceAiFallback2Provider: (PROVIDERS.includes(attendanceAiFallback2Provider as AIProviderName) ? attendanceAiFallback2Provider : "") as string,
    attendanceAiFallback2Model: attendanceAiFallback2Model || "",
    attendanceAiFallback3Provider: (PROVIDERS.includes(attendanceAiFallback3Provider as AIProviderName) ? attendanceAiFallback3Provider : "") as string,
    attendanceAiFallback3Model: attendanceAiFallback3Model || "",
    attendanceAiStrategy,
    attendanceAiFallbacks,
    mediaAi,
    transcriptionAi,
    audioAi,
    providers
  };
};

const normalizeOpenAIModels = (models: any[]): AIModelInfo[] =>
  models
    .filter(model => typeof model?.id === "string")
    .map(model => ({
      id: model.id,
      name: model.id,
      provider: "openai" as AIProviderName,
      created: model.created ?? null,
      capabilities: getModelCapabilities("openai", model.id)
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

const normalizeOpenRouterModels = (models: any[]): AIModelInfo[] =>
  models
    .filter(model => typeof model?.id === "string")
    .map(model => ({
      id: model.id,
      name: model.name || model.id,
      provider: "openrouter" as AIProviderName,
      contextLength: model.context_length ?? model.contextLength ?? null,
      capabilities: getModelCapabilities("openrouter", model.id, {
        visionInput: Array.isArray(model?.architecture?.input_modalities)
          ? model.architecture.input_modalities.includes("image")
          : undefined,
        audioOutput: Array.isArray(model?.architecture?.output_modalities)
          ? model.architecture.output_modalities.includes("audio")
          : undefined
      })
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

const normalizeGeminiModels = (models: any[]): AIModelInfo[] =>
  models
    .filter(model => typeof model?.name === "string")
    .map(model => {
      const id = model.name.replace(/^models\//, "");
      return {
        id,
        name: model.displayName || id,
        provider: "gemini" as AIProviderName,
        capabilities: getModelCapabilities("gemini", id)
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

const normalizeClaudeModels = (models: any[]): AIModelInfo[] =>
  models
    .filter(model => typeof model?.id === "string")
    .map(model => ({
      id: model.id,
      name: model.display_name || model.id,
      provider: "claude" as AIProviderName,
      created: model.created_at ? Math.floor(new Date(model.created_at).getTime() / 1000) : null,
      capabilities: getModelCapabilities("claude", model.id)
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

// NVIDIA NIM (build.nvidia.com) — API compatível com OpenAI; o catálogo
// /v1/models lista todos os modelos hospedados (ex.: nvidia/nemotron-*, llama-*)
const normalizeNvidiaModels = (models: any[]): AIModelInfo[] =>
  models
    .filter(model => typeof model?.id === "string")
    .map(model => ({
      id: model.id,
      name: model.id,
      provider: "nvidia" as AIProviderName,
      capabilities: getModelCapabilities("nvidia", model.id)
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

const normalizeGroqModels = (models: any[]): AIModelInfo[] =>
  models
    .filter(model => typeof model?.id === "string")
    .map(model => ({
      id: model.id,
      name: model.id,
      provider: "groq" as AIProviderName,
      created: model.created ?? null,
      capabilities: getModelCapabilities("groq", model.id)
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

export const fetchProviderModels = async (
  provider: AIProviderName,
  apiKey: string
): Promise<AIModelInfo[]> => {
  if (!apiKey?.trim()) {
    throw new AppError("Informe uma API key antes de sincronizar modelos.", 400);
  }

  if (provider === "qwen") {
    try {
      const { data } = await axios.get(`${QWEN_BASE_URL}/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        timeout: 20000,
        maxRedirects: 0
      });
      if (!Array.isArray(data?.data)) throw new Error("Invalid model catalog");
      // Reclassifica com a heurística do provedor real (o normalizer OpenAI
      // calculou capabilities com padrões de id da OpenAI, ex. gpt-4o*).
      return normalizeOpenAIModels(data.data).map(model => ({
        ...model,
        provider,
        capabilities: getModelCapabilities(provider, model.id)
      }));
    } catch (err: any) {
      const status = err?.response?.status;
      throw new AppError(
        status === 401 || status === 403
          ? "A chave do Qwen foi rejeitada."
          : "Não foi possível consultar o catálogo do Qwen.",
        status === 401 || status === 403 ? 400 : 502
      );
    }
  }

  if (provider === "openai") {
    const { data } = await axios.get("https://api.openai.com/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      timeout: 20000
    });
    return normalizeOpenAIModels(data?.data || []);
  }

  if (provider === "openrouter") {
    const { data } = await axios.get("https://openrouter.ai/api/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      timeout: 20000
    });
    return normalizeOpenRouterModels(data?.data || []);
  }

  if (provider === "groq") {
    const { data } = await axios.get("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      timeout: 20000
    });
    return normalizeGroqModels(data?.data || []);
  }

  if (provider === "elevenlabs") {
    const { data } = await axios.get("https://api.elevenlabs.io/v1/models", {
      headers: { "xi-api-key": apiKey },
      timeout: 20000
    });
    return (Array.isArray(data) ? data : [])
      .filter((model: any) => typeof model?.model_id === "string")
      .map((model: any) => ({
        id: model.model_id,
        name: model.name || model.model_id,
        provider: "elevenlabs" as AIProviderName
      }))
      .sort((a: AIModelInfo, b: AIModelInfo) => a.name.localeCompare(b.name));
  }

  if (provider === "nvidia") {
    const { data } = await axios.get("https://integrate.api.nvidia.com/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      timeout: 20000
    });
    return normalizeNvidiaModels(data?.data || []);
  }

  if (provider === "claude") {
    const { data } = await axios.get("https://api.anthropic.com/v1/models", {
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01"
      },
      params: { limit: 100 },
      timeout: 20000
    });
    return normalizeClaudeModels(data?.data || []);
  }

  const { data } = await axios.get("https://generativelanguage.googleapis.com/v1beta/models", {
    params: { key: apiKey },
    timeout: 20000
  });
  return normalizeGeminiModels(data?.models || []);
};

export const syncProviderModels = async (
  provider: AIProviderName,
  apiKey?: string | null
) => {
  // Sem chave informada: usa a chave padrão do provedor (chave nomeada →
  // Setting legado → ambiente).
  const resolvedKey = apiKey?.trim() || (await getSystemProviderKey(provider)) || "";
  const models = await fetchProviderModels(provider, resolvedKey);
  const now = new Date().toISOString();

  if (apiKey?.trim()) {
    await upsertSystemSetting(KEY_MAP[provider], apiKey.trim());
  }
  await upsertSystemSetting(MODELS_KEY_MAP[provider], JSON.stringify(models));
  await upsertSystemSetting(LAST_SYNC_KEY_MAP[provider], now);

  return { provider, models, lastSyncAt: now };
};

export const saveGlobalAISettings = async (payload: {
  preferredProvider?: AIProviderName;
  crmAiSystemPrompt?: string;
  crmAiDefaultModel?: string;
  attendanceAiPrimaryProvider?: string;
  attendanceAiPrimaryModel?: string;
  attendanceAiPrimaryKeyId?: string;
  attendanceAiFallbackProvider?: string;
  attendanceAiFallbackModel?: string;
  attendanceAiFallback2Provider?: string;
  attendanceAiFallback2Model?: string;
  attendanceAiFallback3Provider?: string;
  attendanceAiFallback3Model?: string;
  attendanceAiStrategy?: string;
  attendanceAiFallbacks?: Array<{ provider?: string; model?: string; keyId?: string }>;
  mediaAi?: {
    primaryProvider?: string;
    primaryModel?: string;
    primaryKeyId?: string;
    strategy?: string;
    fallbacks?: Array<{ provider?: string; model?: string; keyId?: string }>;
  };
  transcriptionAi?: {
    primaryProvider?: string;
    primaryModel?: string;
    primaryKeyId?: string;
    strategy?: string;
    fallbacks?: Array<{ provider?: string; model?: string; keyId?: string }>;
  };
  audioAi?: {
    primaryProvider?: string;
    primaryModel?: string;
    primaryKeyId?: string;
    strategy?: string;
    fallbacks?: Array<{ provider?: string; model?: string; keyId?: string }>;
    elevenlabsVoiceId?: string;
    azureSpeechKey?: string;
    azureSpeechRegion?: string;
    azureSpeechVoice?: string;
    clearAzureSpeechKey?: boolean;
  };
  keys?: Partial<Record<AIProviderName, string>>;
}) => {
  const audioProviders = [
    payload.audioAi?.primaryProvider,
    ...(payload.audioAi?.strategy === "fallback_on_error"
      ? (payload.audioAi.fallbacks || []).map(item => item.provider)
      : [])
  ];
  if (audioProviders.includes("azure")) {
    const storedAzureKey = payload.audioAi?.clearAzureSpeechKey
      ? ""
      : (payload.audioAi?.azureSpeechKey?.trim() || await getSetting("azureSpeechKey"));
    const storedAzureRegion = typeof payload.audioAi?.azureSpeechRegion === "string"
      ? payload.audioAi.azureSpeechRegion.trim()
      : await getSetting("azureSpeechRegion");
    if (!storedAzureKey || !storedAzureRegion) {
      throw new AppError("Azure Speech está na cadeia global de áudio; informe a chave e a região globais antes de salvar.", 400);
    }
  }

  if (payload.preferredProvider && PROVIDERS.includes(payload.preferredProvider)) {
    await upsertSystemSetting("aiProvider", payload.preferredProvider);
  }

  if (typeof payload.crmAiSystemPrompt === "string") {
    await upsertSystemSetting("crmAiSystemPrompt", payload.crmAiSystemPrompt);
  }

  if (typeof payload.crmAiDefaultModel === "string") {
    await upsertSystemSetting("crmAiDefaultModel", payload.crmAiDefaultModel);
  }

  if (typeof payload.attendanceAiPrimaryProvider === "string") {
    await upsertSystemSetting("attendanceAiPrimaryProvider", payload.attendanceAiPrimaryProvider);
  }
  if (typeof payload.attendanceAiPrimaryModel === "string") {
    await upsertSystemSetting("attendanceAiPrimaryModel", payload.attendanceAiPrimaryModel);
  }
  if (typeof payload.attendanceAiPrimaryKeyId === "string") {
    await upsertSystemSetting("attendanceAiPrimaryKeyId", payload.attendanceAiPrimaryKeyId);
  }
  if (typeof payload.attendanceAiFallbackProvider === "string") {
    await upsertSystemSetting("attendanceAiFallbackProvider", payload.attendanceAiFallbackProvider);
  }
  if (typeof payload.attendanceAiFallbackModel === "string") {
    await upsertSystemSetting("attendanceAiFallbackModel", payload.attendanceAiFallbackModel);
  }
  if (typeof payload.attendanceAiFallback2Provider === "string") {
    await upsertSystemSetting("attendanceAiFallback2Provider", payload.attendanceAiFallback2Provider);
  }
  if (typeof payload.attendanceAiFallback2Model === "string") {
    await upsertSystemSetting("attendanceAiFallback2Model", payload.attendanceAiFallback2Model);
  }
  if (typeof payload.attendanceAiFallback3Provider === "string") {
    await upsertSystemSetting("attendanceAiFallback3Provider", payload.attendanceAiFallback3Provider);
  }
  if (typeof payload.attendanceAiFallback3Model === "string") {
    await upsertSystemSetting("attendanceAiFallback3Model", payload.attendanceAiFallback3Model);
  }
  if (typeof payload.attendanceAiStrategy === "string") {
    await upsertSystemSetting("attendanceAiStrategy", payload.attendanceAiStrategy);
  }

  // Cadeia de TEXTO com 10 slots (grava todos os índices; slot vazio limpa)
  if (Array.isArray(payload.attendanceAiFallbacks)) {
    for (let i = 1; i <= MAX_AI_FALLBACKS; i += 1) {
      const slot = payload.attendanceAiFallbacks[i - 1] || {};
      const [providerKey, modelKey, keyIdKey] = textFallbackSettingKeys(i);
      await upsertSystemSetting(providerKey, slot.provider || "");
      await upsertSystemSetting(modelKey, slot.model || "");
      await upsertSystemSetting(keyIdKey, slot.provider ? String(slot.keyId || "") : "");
    }
  }

  // Categorias Mídia e Áudio (principal + estratégia + 10 contingências)
  const saveCategory = async (
    prefix: "mediaAi" | "audioAi" | "transcriptionAi",
    category?: {
      primaryProvider?: string;
      primaryModel?: string;
      primaryKeyId?: string;
      strategy?: string;
      fallbacks?: Array<{ provider?: string; model?: string; keyId?: string }>;
    }
  ) => {
    if (!category) return;
    if (typeof category.primaryProvider === "string") {
      await upsertSystemSetting(`${prefix}PrimaryProvider`, category.primaryProvider);
    }
    if (typeof category.primaryModel === "string") {
      await upsertSystemSetting(`${prefix}PrimaryModel`, category.primaryModel);
    }
    if (typeof category.primaryKeyId === "string") {
      await upsertSystemSetting(`${prefix}PrimaryKeyId`, category.primaryKeyId);
    }
    if (typeof category.strategy === "string") {
      await upsertSystemSetting(`${prefix}Strategy`, category.strategy);
    }
    if (Array.isArray(category.fallbacks)) {
      for (let i = 1; i <= MAX_AI_FALLBACKS; i += 1) {
        const slot = category.fallbacks[i - 1] || {};
        const [providerKey, modelKey, keyIdKey] = categoryFallbackSettingKeys(prefix, i);
        await upsertSystemSetting(providerKey, slot.provider || "");
        await upsertSystemSetting(modelKey, slot.model || "");
        await upsertSystemSetting(keyIdKey, slot.provider ? String(slot.keyId || "") : "");
      }
    }
  };
  await saveCategory("mediaAi", payload.mediaAi);
  await saveCategory("transcriptionAi", payload.transcriptionAi);
  await saveCategory("audioAi", payload.audioAi);
  if (typeof payload.audioAi?.elevenlabsVoiceId === "string") {
    await upsertSystemSetting("elevenlabsVoiceId", payload.audioAi.elevenlabsVoiceId);
  }
  if (payload.audioAi?.clearAzureSpeechKey) {
    await Setting.destroy({ where: { companyId: SYSTEM_COMPANY_ID, key: "azureSpeechKey" } });
  } else if (typeof payload.audioAi?.azureSpeechKey === "string" && payload.audioAi.azureSpeechKey.trim()) {
    await upsertSystemSetting("azureSpeechKey", payload.audioAi.azureSpeechKey.trim());
  }
  if (typeof payload.audioAi?.azureSpeechRegion === "string") {
    await upsertSystemSetting("azureSpeechRegion", payload.audioAi.azureSpeechRegion.trim());
  }
  if (typeof payload.audioAi?.azureSpeechVoice === "string") {
    await upsertSystemSetting("azureSpeechVoice", payload.audioAi.azureSpeechVoice.trim());
  }

  for (const provider of PROVIDERS) {
    const nextKey = payload.keys?.[provider];
    if (typeof nextKey === "string" && !nextKey.includes("****")) {
      await upsertSystemSetting(KEY_MAP[provider], nextKey.trim());
    }
  }

  return getGlobalAISettings();
};

export const getStoredProviderModels = async (provider: AIProviderName): Promise<AIModelInfo[]> => {
  return parseModels(await getSetting(MODELS_KEY_MAP[provider]), provider);
};
