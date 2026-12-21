import AppError from "../../errors/AppError";
import logger from "../../utils/logger";
import { AIProviderName } from "./AIModelCatalogService";
import { getProviderDisplayName, getSystemProviderKey } from "./AIProviderService";
import {
  hasMediaChain,
  getDefaultVisionModel,
  providerSupportsPdfNatively,
  readDocumentWithChain,
  readMediaWithChain,
  readMediaWithProvider
} from "./AiMediaService";
import TestProviderChatService from "./TestProviderChatService";

// Chat de teste do SuperAdmin com ARQUIVO: valida a IA de Mídia (PDF e
// imagem) e a transcrição de áudio (IA de Áudio) com um provedor, modelo e
// chave nomeada escolhidos. Sem persistência e sem consumo de créditos.
//
// PDF: Gemini e Claude leem o arquivo direto; OpenAI e OpenRouter recebem o
// PDF como parte "file" (com fallback para texto extraído); Groq e NVIDIA
// recebem o texto extraído com pdf-parse (PDF escaneado vira imagem da
// primeira página, se o modelo enxergar imagem).
// Áudio: OpenAI/Groq via Whisper (transcriptions); Gemini nativo
// (inlineData). Claude, OpenRouter e NVIDIA não transcrevem áudio aqui.

interface TestChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface TestMediaFile {
  buffer: Buffer;
  mimeType: string;
  originalName: string;
}

interface Request {
  provider: AIProviderName;
  model?: string;
  keyId?: string | number | null;
  message?: string;
  history?: TestChatMessage[];
  file: TestMediaFile;
  useGlobalMedia?: boolean;
}

export type TestMediaKind = "document" | "image" | "audio";

interface Response {
  reply: string;
  transcription?: string;
  kind: TestMediaKind;
  provider: AIProviderName;
  model: string;
  latencyMs: number;
  via: string;
}

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_PDF_TEXT_CHARS = 16000;
const MIN_PDF_TEXT_CHARS = 40;

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];
const AUDIO_TYPES = [
  "audio/mpeg", "audio/mp3", "audio/mpga", "audio/wav", "audio/x-wav", "audio/wave",
  "audio/ogg", "audio/oga", "audio/webm", "audio/mp4", "audio/m4a", "audio/x-m4a",
  "audio/aac", "audio/flac", "audio/x-flac", "video/webm"
];

const OPENAI_COMPATIBLE_BASE_URL: Record<string, string | undefined> = {
  openai: undefined,
  openrouter: "https://openrouter.ai/api/v1",
  groq: "https://api.groq.com/openai/v1",
  nvidia: "https://integrate.api.nvidia.com/v1"
};

const DEFAULT_STT_MODEL: Record<string, string> = {
  openai: "whisper-1",
  groq: "whisper-large-v3",
  gemini: "gemini-2.5-flash"
};

const DEFAULT_DOC_PROMPT =
  "Leia este documento e faça um resumo claro e objetivo do conteúdo, citando os pontos principais.";
const DEFAULT_IMAGE_PROMPT =
  "Descreva o conteúdo desta imagem de forma clara e direta, incluindo textos visíveis.";

const detectKind = (mimeType: string, originalName: string): TestMediaKind => {
  const mime = String(mimeType || "").toLowerCase();
  const ext = String(originalName || "").toLowerCase().split(".").pop() || "";
  if (mime === "application/pdf" || ext === "pdf") return "document";
  if (IMAGE_TYPES.includes(mime)) return "image";
  if (AUDIO_TYPES.includes(mime) || mime.startsWith("audio/")) return "audio";
  if (["mp3", "wav", "ogg", "webm", "m4a", "aac", "flac", "opus"].includes(ext)) return "audio";
  if (["jpg", "jpeg", "png", "gif", "webp"].includes(ext)) return "image";
  throw new AppError(
    "Formato não suportado no teste. Envie PDF, imagem (PNG, JPG, GIF, WEBP) ou áudio (MP3, WAV, OGG, WEBM, M4A).",
    400
  );
};

const looksLikeSttModel = (model: string): boolean =>
  /whisper|transcribe|speech/i.test(model || "");

// Mime aceito pelo Gemini para áudio (webm do navegador vira audio/webm).
const normalizeAudioMime = (mimeType: string, originalName: string): string => {
  const mime = String(mimeType || "").toLowerCase();
  const ext = String(originalName || "").toLowerCase().split(".").pop() || "";
  if (mime === "audio/mp3" || ext === "mp3") return "audio/mpeg";
  if (mime === "audio/x-wav" || mime === "audio/wave") return "audio/wav";
  if (mime === "audio/x-m4a" || mime === "audio/m4a") return "audio/mp4";
  if (mime === "video/webm") return "audio/webm";
  if (mime && mime !== "application/octet-stream") return mime;
  const byExt: Record<string, string> = {
    wav: "audio/wav", ogg: "audio/ogg", webm: "audio/webm", m4a: "audio/mp4",
    aac: "audio/aac", flac: "audio/flac", opus: "audio/ogg"
  };
  return byExt[ext] || "audio/mpeg";
};

const fileNameWithExtension = (originalName: string, mimeType: string): string => {
  const name = String(originalName || "").trim();
  if (/\.[a-z0-9]{2,5}$/i.test(name)) return name.replace(/[\\/]/g, "-");
  const map: Record<string, string> = {
    "audio/mpeg": "mp3", "audio/wav": "wav", "audio/ogg": "ogg", "audio/webm": "webm",
    "audio/mp4": "m4a", "audio/aac": "aac", "audio/flac": "flac"
  };
  return `audio.${map[mimeType] || "mp3"}`;
};

// ── Áudio ───────────────────────────────────────────────────────────────────
const transcribeAudio = async (
  provider: AIProviderName,
  apiKey: string,
  model: string,
  file: TestMediaFile
): Promise<{ text: string; model: string }> => {
  const mimeType = normalizeAudioMime(file.mimeType, file.originalName);

  if (provider === "openai" || provider === "groq") {
    const { default: OpenAI, toFile } = await import("openai");
    const client = new OpenAI({ apiKey, baseURL: OPENAI_COMPATIBLE_BASE_URL[provider] });
    const sttModel = looksLikeSttModel(model) ? model : DEFAULT_STT_MODEL[provider];
    const upload = await toFile(file.buffer, fileNameWithExtension(file.originalName, mimeType), {
      type: mimeType
    });
    const transcription = await client.audio.transcriptions.create({
      model: sttModel,
      file: upload,
      language: "pt"
    } as any);
    const text = String((transcription as any)?.text || "").trim();
    if (!text) throw new AppError("O provedor não retornou transcrição para o áudio.", 502);
    return { text, model: sttModel };
  }

  if (provider === "gemini") {
    const { GoogleGenerativeAI } = await import("@google/generative-ai");
    const gemini = new GoogleGenerativeAI(apiKey);
    const sttModel = (model || "").trim() || DEFAULT_STT_MODEL.gemini;
    const genModel = gemini.getGenerativeModel({ model: sttModel });
    const result = await genModel.generateContent([
      { inlineData: { data: file.buffer.toString("base64"), mimeType } },
      { text: "Transcreva fielmente este áudio em português brasileiro. Responda apenas com a transcrição." }
    ]);
    const text = String(result.response.text() || "").trim();
    if (!text) throw new AppError("O Gemini não retornou transcrição para o áudio.", 502);
    return { text, model: sttModel };
  }

  throw new AppError(
    `${getProviderDisplayName(provider)} não transcreve áudio neste teste. Use OpenAI, Groq (Whisper) ou Google Gemini.`,
    400
  );
};

// ── PDF ─────────────────────────────────────────────────────────────────────
interface PdfContent {
  text: string;
  firstPagePng: string | null;
}

// pdf-parse v2: PDFParse com getText() e getScreenshot() (mesma abordagem do
// leitor de comprovantes do Gestor Financeiro).
const readPdf = async (buffer: Buffer): Promise<PdfContent> => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { PDFParse } = require("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const textResult = await parser.getText({ first: 20, pageJoiner: "\n" });
    const text = String(textResult?.text || "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

    let firstPagePng: string | null = null;
    if (text.length < MIN_PDF_TEXT_CHARS) {
      try {
        const shot = await parser.getScreenshot({ first: 1, desiredWidth: 1400, imageBuffer: false });
        const page: any = shot?.pages?.[0];
        const dataUrl: string = page?.dataUrl || "";
        firstPagePng = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl || null;
      } catch (err: any) {
        logger.warn(`[TestProviderMedia] não foi possível renderizar o PDF em imagem: ${err?.message}`);
      }
    }
    return { text, firstPagePng };
  } finally {
    await parser.destroy().catch(() => undefined);
  }
};

// OpenAI e OpenRouter aceitam PDF como parte "file" no chat completions.
const readPdfWithFilePart = async (
  provider: AIProviderName,
  apiKey: string,
  model: string,
  file: TestMediaFile,
  prompt: string
): Promise<string> => {
  const { default: OpenAI } = await import("openai");
  const client = new OpenAI({ apiKey, baseURL: OPENAI_COMPATIBLE_BASE_URL[provider] });
  const completion = await client.chat.completions.create({
    model: model || getDefaultVisionModel(provider) || "gpt-4o-mini",
    max_tokens: 1200,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "file",
            file: {
              filename: fileNameWithExtension(file.originalName, "application/pdf").replace(/\.mp3$/, ".pdf"),
              file_data: `data:application/pdf;base64,${file.buffer.toString("base64")}`
            }
          } as any,
          { type: "text", text: prompt }
        ]
      }
    ]
  });
  return String(completion.choices[0]?.message?.content || "").trim();
};

const TestProviderMediaService = async ({
  provider,
  model,
  keyId,
  message,
  history,
  file,
  useGlobalMedia = false
}: Request): Promise<Response> => {
  if (!file?.buffer?.length) throw new AppError("Envie um arquivo para o teste.", 400);
  if (file.buffer.length > MAX_FILE_BYTES) {
    throw new AppError("Arquivo acima de 25 MB.", 400);
  }

  const kind = detectKind(file.mimeType, file.originalName);
  const typedMessage = String(message || "").trim();
  const cleanModel = String(model || "").trim();
  const startedAt = Date.now();

  if (useGlobalMedia && (kind === "image" || kind === "document")) {
    if (!(await hasMediaChain())) {
      throw new AppError("Configure a IA de Mídia global em Administração > IA antes de testar.", 503);
    }
    const prompt = typedMessage || (kind === "image" ? DEFAULT_IMAGE_PROMPT : DEFAULT_DOC_PROMPT);
    const result = kind === "image"
      ? await readMediaWithChain(file.buffer.toString("base64"), file.mimeType || "image/jpeg", { prompt, maxTokens: 1500 })
      : await readDocumentWithChain(file.buffer, { prompt, maxTokens: 1500 });
    if (!result?.text?.trim()) {
      throw new AppError("Todos os provedores da cadeia global de IA de Mídia falharam ao ler o arquivo.", 502);
    }
    return {
      reply: result.text.trim(),
      kind,
      provider: result.provider as AIProviderName,
      model: result.model,
      latencyMs: Date.now() - startedAt,
      via: kind === "image" ? "global_media_vision" : ("via" in result ? `global_${result.via}` : "global_media_document")
    };
  }

  const apiKey = await getSystemProviderKey(provider, keyId);
  if (!apiKey) {
    throw new AppError(
      `Nenhuma chave de sistema ${getProviderDisplayName(provider)} configurada. Salve a chave em Administração > APIs.`,
      503
    );
  }

  // ── Áudio: transcreve e, se houver pergunta, responde com o modelo de chat ──
  if (kind === "audio") {
    const { text: transcription, model: sttModel } = await transcribeAudio(provider, apiKey, cleanModel, file);

    const canChat = provider !== "groq" || !looksLikeSttModel(cleanModel);
    if (typedMessage && canChat && !looksLikeSttModel(cleanModel)) {
      const chat = await TestProviderChatService({
        provider,
        model: cleanModel,
        keyId,
        history,
        message: typedMessage,
        context: `Transcrição do áudio enviado pelo usuário:\n${transcription}`
      });
      return {
        reply: chat.reply,
        transcription,
        kind,
        provider,
        model: `${sttModel} + ${chat.model}`,
        latencyMs: Date.now() - startedAt,
        via: "transcription+chat"
      };
    }

    return {
      reply: transcription,
      transcription,
      kind,
      provider,
      model: sttModel,
      latencyMs: Date.now() - startedAt,
      via: "transcription"
    };
  }

  // ── Imagem: visão do provedor escolhido ────────────────────────────────────
  if (kind === "image") {
    const prompt = typedMessage || DEFAULT_IMAGE_PROMPT;
    const text = await readMediaWithProvider(
      provider,
      apiKey,
      cleanModel,
      file.buffer.toString("base64"),
      file.mimeType || "image/jpeg",
      { prompt, maxTokens: 1200 }
    );
    if (text === null) {
      throw new AppError(`${getProviderDisplayName(provider)} não lê imagens neste teste.`, 400);
    }
    if (!text.trim()) throw new AppError("O provedor respondeu vazio para a imagem.", 502);
    return {
      reply: text.trim(),
      kind,
      provider,
      model: cleanModel || getDefaultVisionModel(provider),
      latencyMs: Date.now() - startedAt,
      via: "vision"
    };
  }

  // ── PDF ─────────────────────────────────────────────────────────────────
  const prompt = typedMessage || DEFAULT_DOC_PROMPT;
  const base64 = file.buffer.toString("base64");

  if (providerSupportsPdfNatively(provider)) {
    const text = await readMediaWithProvider(provider, apiKey, cleanModel, base64, "application/pdf", {
      prompt,
      maxTokens: 1500
    });
    if (!text || !text.trim()) throw new AppError("O provedor respondeu vazio para o PDF.", 502);
    return {
      reply: text.trim(),
      kind,
      provider,
      model: cleanModel || getDefaultVisionModel(provider),
      latencyMs: Date.now() - startedAt,
      via: "pdf_native"
    };
  }

  if (provider === "openai" || provider === "openrouter") {
    try {
      const text = await readPdfWithFilePart(provider, apiKey, cleanModel, file, prompt);
      if (text) {
        return {
          reply: text,
          kind,
          provider,
          model: cleanModel || getDefaultVisionModel(provider),
          latencyMs: Date.now() - startedAt,
          via: "pdf_file_part"
        };
      }
    } catch (err: any) {
      logger.warn(
        `[TestProviderMedia] PDF como parte "file" falhou em ${provider} (${err?.message}); usando texto extraído`
      );
    }
  }

  const pdf = await readPdf(file.buffer);
  if (pdf.text.length >= MIN_PDF_TEXT_CHARS) {
    const chat = await TestProviderChatService({
      provider,
      model: cleanModel,
      keyId,
      history,
      message: typedMessage,
      context: pdf.text.slice(0, MAX_PDF_TEXT_CHARS)
    });
    return {
      reply: chat.reply,
      kind,
      provider,
      model: chat.model,
      latencyMs: Date.now() - startedAt,
      via: "pdf_text"
    };
  }

  if (pdf.firstPagePng) {
    const text = await readMediaWithProvider(provider, apiKey, cleanModel, pdf.firstPagePng, "image/png", {
      prompt: `${prompt}\n(Esta é a imagem da primeira página do PDF.)`,
      maxTokens: 1200
    });
    if (text && text.trim()) {
      return {
        reply: text.trim(),
        kind,
        provider,
        model: cleanModel || getDefaultVisionModel(provider),
        latencyMs: Date.now() - startedAt,
        via: "pdf_page_image"
      };
    }
  }

  throw new AppError(
    "O PDF não tem texto legível (escaneado) e o provedor não conseguiu ler a página como imagem. Teste com Google Gemini ou Claude, que leem PDF nativamente.",
    422
  );
};

export default TestProviderMediaService;
