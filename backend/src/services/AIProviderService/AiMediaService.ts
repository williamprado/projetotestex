import fs from "fs";
import axios from "axios";
import logger from "../../utils/logger";
import { getCategoryAiChain } from "./AIProviderService";

// Leitura de MÍDIA (imagens/documentos) e transcrição de áudio com a cadeia
// de contingência global da categoria Mídia (superadmin: principal + até 10
// reservas). Retorna null quando não há cadeia configurada ou todos falharam
// — o chamador mantém o comportamento legado nesses casos.

const OPENAI_COMPATIBLE_BASE_URL: Record<string, string | undefined> = {
  openai: undefined,
  openrouter: "https://openrouter.ai/api/v1",
  groq: "https://api.groq.com/openai/v1",
  nvidia: "https://integrate.api.nvidia.com/v1"
};

const DEFAULT_VISION_MODEL: Record<string, string> = {
  openai: "gpt-4o-mini",
  gemini: "gemini-2.5-flash",
  openrouter: "openai/gpt-4o-mini",
  groq: "meta-llama/llama-4-scout-17b-16e-instruct",
  nvidia: "meta/llama-3.2-90b-vision-instruct",
  claude: "claude-haiku-4-5"
};

const VISION_PROMPT =
  "Descreva o conteúdo desta imagem/documento de forma clara e direta, incluindo textos visíveis.";

export interface MediaReadOptions {
  prompt?: string;
  maxTokens?: number;
}

export interface MediaReadResult {
  text: string;
  provider: string;
  model: string;
}

export interface MediaDocumentReadResult extends MediaReadResult {
  via: "media_chain" | "media_text" | "pdf_page_image";
}

const isPdf = (mimeType: string): boolean =>
  String(mimeType || "").toLowerCase() === "application/pdf";

// Modelos de transcrição (whisper/transcribe) não suportam chat completions e
// portanto não leem imagem/PDF — protege contra configuração errada do
// superadmin (ex. copiar a cadeia de transcrição para a de mídia): usa o
// modelo de visão padrão do provedor no lugar.
const isSttOnlyModel = (model?: string): boolean =>
  /whisper|transcribe/i.test(String(model || ""));

const describeWithOpenAiCompatible = async (
  provider: string,
  apiKey: string,
  model: string,
  imageBase64: string,
  mimeType: string,
  options: MediaReadOptions = {}
): Promise<string> => {
  const { default: OpenAI } = await import("openai");
  const client = new OpenAI({
    apiKey,
    baseURL: OPENAI_COMPATIBLE_BASE_URL[provider]
  });
  const result = await client.chat.completions.create({
    model: model || DEFAULT_VISION_MODEL[provider] || "gpt-4o-mini",
    max_tokens: options.maxTokens,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: options.prompt || VISION_PROMPT },
          {
            type: "image_url",
            image_url: { url: `data:${mimeType};base64,${imageBase64}` }
          }
        ]
      }
    ]
  });
  return result.choices[0]?.message?.content || "";
};

const describeWithGemini = async (
  apiKey: string,
  model: string,
  imageBase64: string,
  mimeType: string,
  options: MediaReadOptions = {}
): Promise<string> => {
  const { GoogleGenerativeAI } = await import("@google/generative-ai");
  const gemini = new GoogleGenerativeAI(apiKey);
  const genModel = gemini.getGenerativeModel({
    model: model || DEFAULT_VISION_MODEL.gemini
  });
  // Gemini aceita PDF nativamente em inlineData.
  const result = await genModel.generateContent([
    { inlineData: { data: imageBase64, mimeType } },
    { text: options.prompt || VISION_PROMPT }
  ]);
  return result.response.text() || "";
};

const describeWithClaude = async (
  apiKey: string,
  model: string,
  imageBase64: string,
  mimeType: string,
  options: MediaReadOptions = {}
): Promise<string> => {
  // Claude recebe PDF como bloco "document" e imagem como bloco "image".
  const mediaBlock = isPdf(mimeType)
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: imageBase64 } }
    : { type: "image", source: { type: "base64", media_type: mimeType, data: imageBase64 } };

  const { data } = await axios.post(
    "https://api.anthropic.com/v1/messages",
    {
      model: model || DEFAULT_VISION_MODEL.claude,
      max_tokens: options.maxTokens || 1024,
      messages: [
        {
          role: "user",
          content: [mediaBlock, { type: "text", text: options.prompt || VISION_PROMPT }]
        }
      ]
    },
    {
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json"
      },
      timeout: 60000
    }
  );
  return data?.content?.find((c: any) => c.type === "text")?.text || "";
};

// Lê imagem ou PDF seguindo a cadeia da categoria Mídia, com prompt
// opcional (padrão: descrever). Devolve também qual provedor/modelo
// respondeu, para o chamador registrar o uso. null = sem cadeia configurada
// ou todos os provedores falharam.
//
// PDF: só Gemini e Claude aceitam o arquivo direto; nos provedores
// compatíveis com OpenAI (OpenAI, OpenRouter, Groq, NVIDIA) o PDF é pulado.
// Quem precisa de PDF nesses provedores converte a página em imagem antes
// (ver ReceiptReaderService).
// Lê imagem/PDF com UM provedor e chave específicos (sem cadeia). Usado pela
// cadeia abaixo e pelo chat de teste do superadmin. Retorna null quando o
// provedor não aceita o formato (ex.: PDF nos compatíveis com OpenAI).
export const readMediaWithProvider = async (
  provider: string,
  apiKey: string,
  model: string,
  mediaBase64: string,
  mimeType: string = "image/jpeg",
  options: MediaReadOptions = {}
): Promise<string | null> => {
  // Modelo STT na cadeia de visão cai no modelo de visão padrão do provedor.
  const effectiveModel = isSttOnlyModel(model) ? "" : model;
  if (provider === "gemini") {
    return describeWithGemini(apiKey, effectiveModel, mediaBase64, mimeType, options);
  }
  if (provider === "claude") {
    return describeWithClaude(apiKey, effectiveModel, mediaBase64, mimeType, options);
  }
  if (OPENAI_COMPATIBLE_BASE_URL.hasOwnProperty(provider)) {
    if (isPdf(mimeType)) return null;
    return describeWithOpenAiCompatible(provider, apiKey, effectiveModel, mediaBase64, mimeType, options);
  }
  return null;
};

export const providerSupportsPdfNatively = (provider: string): boolean =>
  provider === "gemini" || provider === "claude";

export const getDefaultVisionModel = (provider: string): string =>
  DEFAULT_VISION_MODEL[provider] || "";

export const readMediaWithChain = async (
  mediaBase64: string,
  mimeType: string = "image/jpeg",
  options: MediaReadOptions = {}
): Promise<MediaReadResult | null> => {
  const chain = await getCategoryAiChain("media");
  if (!chain.length) return null;

  for (const entry of chain) {
    try {
      const text = await readMediaWithProvider(
        entry.provider,
        entry.apiKey,
        entry.model,
        mediaBase64,
        mimeType,
        options
      );
      if (text === null) continue;
      if (text.trim()) {
        return {
          text,
          provider: entry.provider,
          model: entry.model || DEFAULT_VISION_MODEL[entry.provider] || ""
        };
      }
    } catch (err: any) {
      logger.warn(
        `[AiMedia] leitura de mídia falhou em ${entry.provider} (${err?.message}); tentando próxima contingência`
      );
    }
  }
  return null;
};

export const hasMediaChain = async (): Promise<boolean> =>
  (await getCategoryAiChain("media")).length > 0;

const readExtractedTextWithProvider = async (
  provider: string,
  apiKey: string,
  model: string,
  extractedText: string,
  options: MediaReadOptions = {}
): Promise<string> => {
  const prompt = `${options.prompt || "Leia e resuma o documento com precisão, preservando nomes, datas e valores."}\n\nCONTEÚDO EXTRAÍDO DO DOCUMENTO:\n${extractedText.slice(0, 16000)}`;
  const effectiveModel = isSttOnlyModel(model) ? "" : model;
  if (Object.prototype.hasOwnProperty.call(OPENAI_COMPATIBLE_BASE_URL, provider)) {
    const { default: OpenAI } = await import("openai");
    const client = new OpenAI({ apiKey, baseURL: OPENAI_COMPATIBLE_BASE_URL[provider] });
    const result = await client.chat.completions.create({
      model: effectiveModel || DEFAULT_VISION_MODEL[provider] || "gpt-4o-mini",
      max_tokens: options.maxTokens || 1200,
      messages: [{ role: "user", content: prompt }]
    });
    return String(result.choices[0]?.message?.content || "");
  }
  if (provider === "gemini") {
    const { GoogleGenerativeAI } = await import("@google/generative-ai");
    const client = new GoogleGenerativeAI(apiKey);
    const result = await client.getGenerativeModel({ model: effectiveModel || DEFAULT_VISION_MODEL.gemini }).generateContent(prompt);
    return result.response.text() || "";
  }
  if (provider === "claude") {
    const { data } = await axios.post(
      "https://api.anthropic.com/v1/messages",
      { model: effectiveModel || DEFAULT_VISION_MODEL.claude, max_tokens: options.maxTokens || 1200, messages: [{ role: "user", content: prompt }] },
      { headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "Content-Type": "application/json" }, timeout: 60000 }
    );
    return String(data?.content?.find((item: any) => item.type === "text")?.text || "");
  }
  return "";
};

const readExtractedTextWithChain = async (
  text: string,
  options: MediaReadOptions = {}
): Promise<MediaReadResult | null> => {
  const chain = await getCategoryAiChain("media");
  for (const entry of chain) {
    try {
      const result = await readExtractedTextWithProvider(entry.provider, entry.apiKey, entry.model, text, options);
      if (result.trim()) {
        return { text: result.trim(), provider: entry.provider, model: entry.model || DEFAULT_VISION_MODEL[entry.provider] || "" };
      }
    } catch (err: any) {
      logger.warn(`[AiMedia] análise do texto de PDF falhou provider=${entry.provider} code=${err?.code || err?.status || "provider_error"}; tentando contingência`);
    }
  }
  return null;
};

// Descreve imagem seguindo a cadeia da categoria Mídia. null = sem cadeia.
export const describeImageWithChain = async (
  imageBase64: string,
  mimeType: string = "image/jpeg"
): Promise<string | null> => {
  const result = await readMediaWithChain(imageBase64, mimeType);
  return result ? result.text : null;
};

// Lê PDF pela cadeia global de mídia. Provedores com suporte nativo recebem o
// PDF; nos demais, extrai texto localmente e usa a cadeia de visão na primeira
// página quando o PDF é escaneado. Nunca faz fetch de URLs fornecidas pelo usuário.
export const readDocumentWithChain = async (
  buffer: Buffer,
  options: MediaReadOptions = {}
): Promise<MediaDocumentReadResult | null> => {
  if (!buffer?.length) return null;
  const base64 = buffer.toString("base64");
  const direct = await readMediaWithChain(base64, "application/pdf", options);
  if (direct) return { ...direct, via: "media_chain" };

  try {
    // pdf-parse v2 expõe PDFParse para extração e renderização da primeira página.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { PDFParse } = require("pdf-parse");
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const extracted = await parser.getText({ first: 20, pageJoiner: "\n" });
      const text = String(extracted?.text || "")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      if (text.length >= 40) {
        const analyzed = await readExtractedTextWithChain(text, options);
        return analyzed ? { ...analyzed, via: "media_text" } : null;
      }

      const screenshot = await parser.getScreenshot({ first: 1, desiredWidth: 1400, imageBuffer: false });
      const dataUrl = String(screenshot?.pages?.[0]?.dataUrl || "");
      const firstPage = dataUrl.includes(",") ? dataUrl.split(",", 2)[1] : dataUrl;
      if (!firstPage) return null;
      const vision = await readMediaWithChain(firstPage, "image/png", options);
      return vision ? { ...vision, via: "pdf_page_image" } : null;
    } finally {
      await parser.destroy().catch(() => undefined);
    }
  } catch (err: any) {
    logger.warn(`[AiMedia] extração/renderização local de PDF falhou code=${err?.code || "pdf_parse_error"}`);
    return null;
  }
};

// Transcreve áudio seguindo a cadeia da categoria Mídia. Só openai/groq têm
// Whisper — os demais provedores da cadeia são pulados. null = sem cadeia.
export const transcribeAudioWithChain = async (
  filePath: string
): Promise<string | null> => {
  const chain = (await getCategoryAiChain("transcription")).filter(entry =>
    ["openai", "groq"].includes(entry.provider)
  );
  if (!chain.length) return null;

  for (const entry of chain) {
    try {
      const { default: OpenAI } = await import("openai");
      const client = new OpenAI({
        apiKey: entry.apiKey,
        baseURL: OPENAI_COMPATIBLE_BASE_URL[entry.provider]
      });
      const transcription = await client.audio.transcriptions.create({
        model: entry.model && /whisper|transcribe/i.test(entry.model) ? entry.model : (entry.provider === "groq" ? "whisper-large-v3" : "whisper-1"),
        file: fs.createReadStream(filePath) as any
      });
      if (transcription.text?.trim()) return transcription.text;
    } catch (err: any) {
      logger.warn(
        `[AiMedia] transcrição falhou em ${entry.provider} (${err?.message}); tentando próxima contingência`
      );
    }
  }
  return null;
};
