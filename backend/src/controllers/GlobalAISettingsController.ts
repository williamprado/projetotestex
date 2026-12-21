import { Request, Response } from "express";
import * as Yup from "yup";
import AppError from "../errors/AppError";
import {
  AIProviderName,
  createProviderKey,
  deleteProviderKey,
  getGlobalAISettings,
  listProviderKeys,
  removeProviderKey as removeProviderKeyRecord,
  saveGlobalAISettings,
  syncProviderKeyModels,
  syncProviderModels,
  updateProviderKey
} from "../services/AIProviderService/AIModelCatalogService";
import {
  getGlobalAiWebhookSettings,
  saveGlobalAiWebhookSettings,
  testGlobalAiWebhook
} from "../services/WebhookDispatch/GlobalAiWebhookService";

const providers: AIProviderName[] = ["openai", "gemini", "openrouter", "groq", "claude", "nvidia", "elevenlabs", "qwen"];

// ElevenLabs é só de ÁUDIO — fora do chat de teste (texto)
const chatProviders: AIProviderName[] = ["openai", "gemini", "openrouter", "groq", "claude", "nvidia", "qwen"];

const ensureSuperAdmin = (req: Request) => {
  const isSuperAdmin = req.user.profile === "super" || req.user.super ||
    (req.user.profile === "admin" && Number(req.user.companyId) === 1);

  if (!isSuperAdmin) {
    throw new AppError("Apenas o superadmin pode gerenciar a configuração global de IA.", 403);
  }
};

const updateSchema = Yup.object().shape({
  preferredProvider: Yup.string().oneOf(providers).optional(),
  crmAiSystemPrompt: Yup.string().nullable().optional(),
  crmAiDefaultModel: Yup.string().nullable().optional(),
  attendanceAiPrimaryProvider: Yup.string().nullable().optional(),
  attendanceAiPrimaryModel: Yup.string().nullable().optional(),
  attendanceAiPrimaryKeyId: Yup.string().nullable().optional(),
  attendanceAiFallbackProvider: Yup.string().nullable().optional(),
  attendanceAiFallbackModel: Yup.string().nullable().optional(),
  attendanceAiFallback2Provider: Yup.string().nullable().optional(),
  attendanceAiFallback2Model: Yup.string().nullable().optional(),
  attendanceAiFallback3Provider: Yup.string().nullable().optional(),
  attendanceAiFallback3Model: Yup.string().nullable().optional(),
  attendanceAiStrategy: Yup.string().oneOf(["primary_only", "fallback_on_error", "randomize"]).nullable().optional(),
  attendanceAiFallbacks: Yup.array().of(
    Yup.object().shape({
      provider: Yup.string().nullable().optional(),
      model: Yup.string().nullable().optional(),
      keyId: Yup.string().nullable().optional()
    })
  ).max(10).optional(),
  mediaAi: Yup.object().shape({
    primaryProvider: Yup.string().nullable().optional(),
    primaryModel: Yup.string().nullable().optional(),
    primaryKeyId: Yup.string().nullable().optional(),
    strategy: Yup.string().oneOf(["primary_only", "fallback_on_error"]).nullable().optional(),
    fallbacks: Yup.array().of(
      Yup.object().shape({
        provider: Yup.string().nullable().optional(),
        model: Yup.string().nullable().optional(),
        keyId: Yup.string().nullable().optional()
      })
    ).max(10).optional()
  }).optional(),
  transcriptionAi: Yup.object().shape({
    primaryProvider: Yup.string().oneOf(["", "openai", "groq"]).optional(),
    primaryModel: Yup.string().max(120).optional(),
    primaryKeyId: Yup.string().max(80).optional(),
    strategy: Yup.string().oneOf(["primary_only", "fallback_on_error"]).optional(),
    fallbacks: Yup.array().of(Yup.object().shape({
      provider: Yup.string().oneOf(["", "openai", "groq"]).optional(),
      model: Yup.string().max(120).optional(),
      keyId: Yup.string().max(80).optional()
    })).max(10).optional()
  }).optional(),
  audioAi: Yup.object().shape({
    primaryProvider: Yup.string().nullable().optional(),
    primaryModel: Yup.string().nullable().optional(),
    primaryKeyId: Yup.string().nullable().optional(),
    strategy: Yup.string().oneOf(["primary_only", "fallback_on_error"]).nullable().optional(),
    elevenlabsVoiceId: Yup.string().nullable().optional(),
    azureSpeechKey: Yup.string().max(512).nullable().optional(),
    azureSpeechRegion: Yup.string().max(120).nullable().optional(),
    azureSpeechVoice: Yup.string().max(120).nullable().optional(),
    clearAzureSpeechKey: Yup.boolean().optional(),
    fallbacks: Yup.array().of(
      Yup.object().shape({
        provider: Yup.string().nullable().optional(),
        model: Yup.string().nullable().optional(),
        keyId: Yup.string().nullable().optional()
      })
    ).max(10).optional()
  }).optional(),
  keys: Yup.object().shape({
    openai: Yup.string().nullable().optional(),
    gemini: Yup.string().nullable().optional(),
    openrouter: Yup.string().nullable().optional(),
    qwen: Yup.string().nullable().optional(),
    groq: Yup.string().nullable().optional(),
    claude: Yup.string().nullable().optional(),
    nvidia: Yup.string().nullable().optional(),
    elevenlabs: Yup.string().nullable().optional()
  }).optional()
});

export const show = async (req: Request, res: Response): Promise<Response> => {
  ensureSuperAdmin(req);
  const data = await getGlobalAISettings();
  return res.status(200).json(data);
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  ensureSuperAdmin(req);
  const payload = await updateSchema.validate(req.body, { abortEarly: false, stripUnknown: true });
  const data = await saveGlobalAISettings(payload as any);
  return res.status(200).json(data);
};

export const syncModels = async (req: Request, res: Response): Promise<Response> => {
  ensureSuperAdmin(req);
  const provider = String(req.params.provider || "") as AIProviderName;
  if (!providers.includes(provider)) {
    throw new AppError("Provedor de IA inválido.", 400);
  }

  const data = await syncProviderModels(provider, req.body?.apiKey);
  return res.status(200).json(data);
};

export const testProviderChat = async (req: Request, res: Response): Promise<Response> => {
  ensureSuperAdmin(req);
  const provider = String(req.body?.provider || "") as AIProviderName;
  if (!chatProviders.includes(provider)) {
    throw new AppError("Provedor de IA inválido.", 400);
  }

  const { default: TestProviderChatService } = await import(
    "../services/AIProviderService/TestProviderChatService"
  );

  const data = await TestProviderChatService({
    provider,
    model: req.body?.model,
    message: req.body?.message,
    history: req.body?.history,
    keyId: req.body?.keyId
  });
  return res.status(200).json(data);
};

// Chat de teste com ARQUIVO (multipart "file"): PDF/imagem (IA de Mídia) ou
// áudio (transcrição). history vem como JSON em texto.
export const testProviderMedia = async (req: Request, res: Response): Promise<Response> => {
  ensureSuperAdmin(req);
  const useGlobalMedia = req.body?.useGlobalMedia === true || String(req.body?.useGlobalMedia || "") === "true";
  const provider = String(req.body?.provider || "openai") as AIProviderName;
  if (!useGlobalMedia && !chatProviders.includes(provider)) {
    throw new AppError("Provedor de IA inválido.", 400);
  }
  const file = (req as any).file as { buffer: Buffer; mimetype: string; originalname: string } | undefined;
  if (!file?.buffer) {
    throw new AppError("Envie um arquivo (PDF, imagem ou áudio) para o teste.", 400);
  }

  let history: any[] = [];
  try {
    const raw = req.body?.history;
    history = Array.isArray(raw) ? raw : raw ? JSON.parse(String(raw)) : [];
  } catch {
    history = [];
  }

  const { default: TestProviderMediaService } = await import(
    "../services/AIProviderService/TestProviderMediaService"
  );
  const data = await TestProviderMediaService({
    provider,
    model: req.body?.model,
    keyId: req.body?.keyId,
    message: req.body?.message,
    history,
    useGlobalMedia,
    file: { buffer: file.buffer, mimeType: file.mimetype, originalName: file.originalname }
  });
  return res.status(200).json(data);
};

// Geração de voz de teste pela cadeia global de IA de Áudio, sem persistência.
export const testGlobalSpeech = async (req: Request, res: Response): Promise<Response> => {
  ensureSuperAdmin(req);
  const text = String(req.body?.text || "").trim();
  if (!text) throw new AppError("Informe o texto que deseja ouvir.", 400);
  if (text.length > 1200) throw new AppError("O texto de teste pode ter até 1.200 caracteres.", 400);

  const { getCategoryAiChain } = await import("../services/AIProviderService/AIProviderService");
  const chain = await getCategoryAiChain("audio");
  if (!chain.length) throw new AppError("Configure a IA de Áudio global em Administração > IA antes de testar.", 503);

  const { synthesizeSpeech } = await import("../services/AIProviderService/AiSpeechService");
  const result = await synthesizeSpeech({
    text,
    companyId: Number(req.user.companyId) || 1,
    chain,
    timeoutMs: 60000
  });
  res.setHeader("Content-Type", result.contentType || "audio/mpeg");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-AI-Provider", result.resolvedProvider);
  res.setHeader("X-AI-Model", result.model || "");
  res.setHeader("X-AI-Fallback-Index", String(result.fallbackIndex));
  res.setHeader("X-AI-Latency-Ms", String(Math.round(result.latencies.totalMs)));
  return res.status(200).send(result.audio);
};

// ── Chaves nomeadas por provedor (tela APIs) ─────────────────────────────────
const keySchema = Yup.object().shape({
  name: Yup.string().max(120).nullable().optional(),
  apiKey: Yup.string().nullable().optional(),
  isDefault: Yup.boolean().nullable().optional(),
  active: Yup.boolean().nullable().optional()
});

const parseKeyId = (value: unknown): number => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new AppError("Chave de API inválida.", 400);
  return id;
};

export const listKeys = async (req: Request, res: Response): Promise<Response> => {
  ensureSuperAdmin(req);
  const provider = req.query?.provider ? (String(req.query.provider) as AIProviderName) : undefined;
  if (provider && !providers.includes(provider)) {
    throw new AppError("Provedor de IA inválido.", 400);
  }
  const keys = await listProviderKeys(provider);
  return res.status(200).json({ keys });
};

export const storeKey = async (req: Request, res: Response): Promise<Response> => {
  ensureSuperAdmin(req);
  const provider = String(req.params.provider || "") as AIProviderName;
  if (!providers.includes(provider)) {
    throw new AppError("Provedor de IA inválido.", 400);
  }
  const payload = await keySchema.validate(req.body || {}, { abortEarly: false, stripUnknown: true });
  if (!payload.apiKey?.trim()) throw new AppError("Informe a chave de API.", 400);

  const result = await createProviderKey({
    provider,
    name: payload.name || "",
    apiKey: payload.apiKey,
    isDefault: Boolean(payload.isDefault)
  });
  const settings = await getGlobalAISettings();
  return res.status(201).json({ ...result, settings });
};

export const updateKey = async (req: Request, res: Response): Promise<Response> => {
  ensureSuperAdmin(req);
  const id = parseKeyId(req.params.id);
  const payload = await keySchema.validate(req.body || {}, { abortEarly: false, stripUnknown: true });
  const key = await updateProviderKey(id, {
    name: payload.name || undefined,
    apiKey: payload.apiKey || undefined,
    isDefault: typeof payload.isDefault === "boolean" ? payload.isDefault : undefined,
    active: typeof payload.active === "boolean" ? payload.active : undefined
  });
  const settings = await getGlobalAISettings();
  return res.status(200).json({ key, settings });
};

export const destroyKey = async (req: Request, res: Response): Promise<Response> => {
  ensureSuperAdmin(req);
  const id = parseKeyId(req.params.id);
  await removeProviderKeyRecord(id);
  const settings = await getGlobalAISettings();
  return res.status(200).json({ settings });
};

export const syncKeyModels = async (req: Request, res: Response): Promise<Response> => {
  ensureSuperAdmin(req);
  const id = parseKeyId(req.params.id);
  const key = await syncProviderKeyModels(id);
  const settings = await getGlobalAISettings();
  return res.status(200).json({ key, settings });
};

export const removeProviderKey = async (req: Request, res: Response): Promise<Response> => {
  ensureSuperAdmin(req);
  const provider = String(req.params.provider || "") as AIProviderName;
  if (!providers.includes(provider)) {
    throw new AppError("Provedor de IA inválido.", 400);
  }

  await deleteProviderKey(provider);
  const data = await getGlobalAISettings();
  return res.status(200).json(data);
};

export const showGlobalWebhook = async (req: Request, res: Response): Promise<Response> => {
  ensureSuperAdmin(req);
  const data = await getGlobalAiWebhookSettings();
  return res.status(200).json(data);
};

export const updateGlobalWebhook = async (req: Request, res: Response): Promise<Response> => {
  ensureSuperAdmin(req);
  const { enabled, url, events } = req.body;
  const data = await saveGlobalAiWebhookSettings({ enabled, url, events });
  return res.status(200).json(data);
};

export const testWebhook = async (req: Request, res: Response): Promise<Response> => {
  ensureSuperAdmin(req);
  const { url } = req.body;
  if (!url || typeof url !== "string") {
    throw new AppError("URL do webhook é obrigatória.", 400);
  }
  const result = await testGlobalAiWebhook(url);
  return res.status(200).json(result);
};
