import fs from "fs";
import path from "path";
import { createHash } from "crypto";
import { fetchPublicKnowledge } from "../../helpers/publicKnowledgeRequest";
import { companyKnowledgePath } from "../../helpers/companyKnowledgePath";
import { extractPdfText } from "../../helpers/extractPdfText";
import NodeCache from "node-cache";
// Pacotes sem typings oficiais
// eslint-disable-next-line @typescript-eslint/no-var-requires

// eslint-disable-next-line @typescript-eslint/no-var-requires
const Tesseract = require("tesseract.js");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const cheerio = require("cheerio");

import { IKnowledgeBaseItem } from "../../@types/openai";
import logger from "../../utils/logger";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const Jimp: any = require("jimp");

export interface ProcessKnowledgeOptions {
  companyId?: number;
  maxPdfCharacters?: number;
  maxLinkCharacters?: number;
  maxImageCharacters?: number;
  maxLinkFetchMs?: number;
}

export interface ProcessedKnowledgeBaseItem {
  id?: string;
  type: string;
  title?: string;
  source?: string;
  summary: string;
  metadata?: Record<string, unknown>;
}

const knowledgeCache = new NodeCache({
  stdTTL: 60 * 30,
  checkperiod: 120,
  maxKeys: 500
});

const CACHE_VERSION = "kb_v4";
const PUBLIC_ROOT = path.resolve(__dirname, "..", "..", "..", "public");
const OCR_LANGUAGES = process.env.AI_KNOWLEDGE_BASE_OCR_LANGS || "por+eng";

const normalizeWhitespace = (text?: string): string =>
  (text || "")
    .replace(/\r/g, " ")
    .replace(/\t/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();

const truncateText = (text: string, limit: number): string => {
  if (!text) return "";
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}... [trecho truncado]`;
};

const extractTextFromHtml = (html: string): string => {
  if (!html) return "";
  const $ = cheerio.load(html);
  ["script", "style", "noscript"].forEach(selector => $(selector).remove());
  const text = $("body").text();
  return normalizeWhitespace(text);
};

const fetchLinkFullText = async (url: string, timeoutMs?: number): Promise<string | null> => {
  try {
    const response = { data: (await fetchPublicKnowledge(url, 2 * 1024 * 1024, timeoutMs)).toString("utf8") };
    const extracted = extractTextFromHtml(response.data);
    return extracted || null;
  } catch (error) {
    logger.error("[AI][KnowledgeBase] Falha no processamento; detalhes sensíveis omitidos.");
    return null;
  }
};

/** Fetches public HTML through the pinned-IP, redirect-checked knowledge fetcher. */
export const extractKnowledgeLinkText = async (url: string, timeoutMs = 15000): Promise<string | null> => {
  if (!/^https:\/\//i.test(String(url || ""))) return null;
  try {
    const buffer = await fetchPublicKnowledge(url, 2 * 1024 * 1024, timeoutMs, true, ["text/html", "application/xhtml+xml", "text/plain"]);
    return extractTextFromHtml(buffer.toString("utf8")) || null;
  } catch {
    logger.error("[AI][KnowledgeBase] Falha no processamento; detalhes sensíveis omitidos.");
    return null;
  }
};

const isHttpUrl = (value?: string): boolean => {
  if (!value) return false;
  return value.startsWith("http://") || value.startsWith("https://");
};

const resolveLocalPath = (reference?: string, companyId?: number): string | null => {
  return companyKnowledgePath(PUBLIC_ROOT, reference, companyId);
};

const downloadFromUrl = async (url: string): Promise<Buffer> => {
  return fetchPublicKnowledge(url, 15 * 1024 * 1024);
};

const loadBufferForItem = async (
  item: IKnowledgeBaseItem,
  companyId?: number
): Promise<Buffer | null> => {
  const source = item.url || item.path;
  if (!source) return null;

  if (isHttpUrl(source)) {
    try {
      return await downloadFromUrl(source);
    } catch (error) {
      logger.error("[AI][KnowledgeBase] Falha no processamento; detalhes sensíveis omitidos.");
      return null;
    }
  }

  const localPath = resolveLocalPath(source, companyId);
  if (!localPath) {
    return null;
  }

  try {
    return fs.readFileSync(localPath);
  } catch (error) {
    logger.error("[AI][KnowledgeBase] Falha no processamento; detalhes sensíveis omitidos.");
    return null;
  }
};

const inferType = (item: IKnowledgeBaseItem): string => {
  if (item?.type) return item.type;
  // Conteúdo escrito direto no item não tem arquivo nem URL para inspecionar:
  // sem isto cairia em "link" e o item viraria "origem desconhecida".
  if (item?.content) return "text";
  const reference = `${item?.mimeType || ""} ${item?.title || ""} ${item?.path || ""} ${item?.url || ""}`.toLowerCase();
  if (reference.includes("pdf") || /\.pdf($|\?)/.test(reference)) return "pdf";
  if (reference.includes("image") || /\.(png|jpe?g|gif|bmp|webp|svg)($|\?)/.test(reference)) return "image";
  if (reference.includes("http://") || reference.includes("https://")) return "link";
  return "link";
};

const buildCacheKey = (
  item: IKnowledgeBaseItem,
  type: string,
  signature?: string
): string => {
  const parts = [
    CACHE_VERSION,
    type,
    item.id || "",
    item.path || "",
    item.url || "",
    item.title || "",
    item.updatedAt || "",
    item.size?.toString() || "",
    signature || ""
  ];
  const hash = createHash("md5").update(parts.join("|")).digest("hex");
  return `kb:${hash}`;
};

const computeItemSignature = (
  item: IKnowledgeBaseItem,
  type: string,
  companyId?: number
): string | null => {
  const signatureParts: string[] = [];
  if (item.updatedAt) signatureParts.push(String(item.updatedAt));
  if (item.size) signatureParts.push(String(item.size));
  if (item.mimeType) signatureParts.push(item.mimeType);

  const source = item.url || item.path;
  const isRemote = source ? isHttpUrl(source) : false;

  if (!isRemote && source) {
    const localPath = resolveLocalPath(source, companyId);
    if (localPath) {
      try {
        const stats = fs.statSync(localPath);
        signatureParts.push(String(stats.mtimeMs), String(stats.size));
      } catch (error) {
        logger.warn("[AI][KnowledgeBase] Etapa de processamento.");
      }
    }
  }

  if (type === "link" && item.description) {
    signatureParts.push(item.description);
  }

  // O texto É o conteúdo: sem o hash dele, editar o perfil da empresa não
  // invalidaria o cache e o agente seguiria citando os dados antigos.
  if ((type === "text" || type === "pdf" || type === "faq" || type === "table") && item.content) {
    signatureParts.push(createHash("md5").update(item.content).digest("hex"));
  }

  return signatureParts.length ? signatureParts.join("|") : null;
};

const buildFallbackEntry = (item: IKnowledgeBaseItem): ProcessedKnowledgeBaseItem => ({
  id: item.id,
  type: inferType(item),
  title: item.title,
  source: item.url || item.path,
  summary: `Conteúdo disponível em ${item.url || item.path || "origem desconhecida"}.`
});

const buildTextEntry = (
  item: IKnowledgeBaseItem,
  options: ProcessKnowledgeOptions
): ProcessedKnowledgeBaseItem | null => {
  const raw = String(item.content || item.description || "").trim();
  if (!raw) return null;

  return {
    id: item.id,
    type: "text",
    title: item.title,
    source: item.url || item.path,
    // Quebra de linha preservada: são dados em lista ("- Horário: ..."), e
    // achatar tudo numa linha só torna o bloco muito mais difícil de ler para
    // o modelo do que o espaço economizado justifica.
    summary: truncateText(raw, options.maxPdfCharacters ?? 4000)
  };
};

const processPdfItem = async (
  item: IKnowledgeBaseItem,
  buffer: Buffer,
  options: ProcessKnowledgeOptions
): Promise<ProcessedKnowledgeBaseItem | null> => {
  try {
    const data = await extractPdfText(buffer, 20);
    const sanitizedText = normalizeWhitespace(data?.text || "");
    if (!sanitizedText) {
      return {
        id: item.id,
        type: "pdf",
        title: item.title,
        source: item.url || item.path,
        summary: "PDF disponível, mas não foi possível extrair o texto."
      };
    }

    const maxChars = options.maxPdfCharacters ?? 4000;
    const truncated = truncateText(sanitizedText, maxChars);
    return {
      id: item.id,
      type: "pdf",
      title: item.title,
      source: item.url || item.path,
      summary: truncated,
      metadata: {
        pages: data.numpages,
        author: data.info?.Author,
        keywords: data.info?.Keywords
      }
    };
  } catch (error) {
    logger.error("[AI][KnowledgeBase] Falha no processamento; detalhes sensíveis omitidos.");
    return null;
  }
};

const describeImageItem = async (
  item: IKnowledgeBaseItem,
  buffer: Buffer,
  options: ProcessKnowledgeOptions
): Promise<ProcessedKnowledgeBaseItem | null> => {
  try {
    const image = await Jimp.read(buffer);
    const { width, height } = image.bitmap;
    const sampleColor = image.getPixelColor(
      Math.max(0, Math.floor(width / 2)),
      Math.max(0, Math.floor(height / 2))
    );
    const rgba = Jimp.intToRGBA(sampleColor);
    const colorHex = [rgba.r, rgba.g, rgba.b]
      .map(value => value.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();

    let ocrText = "";
    let ocrConfidence: number | undefined;
    try {
      const preprocessed = await image
        .clone()
        .resize(Math.min(width, 1200), Jimp.AUTO)
        .greyscale()
        .contrast(0.5)
        .normalize()
        .getBufferAsync(Jimp.MIME_PNG);
      const result = await Tesseract.recognize(preprocessed, OCR_LANGUAGES);
      ocrText = normalizeWhitespace(result?.data?.text || "");
      ocrConfidence = result?.data?.confidence;
    } catch (error) {
      logger.warn("[AI][KnowledgeBase] Etapa de processamento.");
    }

    const summaryParts = [
      `Imagem (${width}x${height}px). Cor aproximada no centro: #${colorHex}.`
    ];

    if (ocrText) {
      const truncated = truncateText(ocrText, options.maxImageCharacters ?? 800);
      summaryParts.push(`Conteúdo detectado na imagem: ${truncated}`);
    } else {
      summaryParts.push(
        "Não foi possível extrair texto da imagem automaticamente. Use a referência visual se precisar."
      );
    }

    const summary = summaryParts.join("\n");

    return {
      id: item.id,
      type: "image",
      title: item.title,
      source: item.url || item.path,
      summary,
      metadata: {
        width,
        height,
        dominantColor: `#${colorHex}`,
        ocrConfidence
      }
    };
  } catch (error) {
    logger.error("[AI][KnowledgeBase] Falha no processamento; detalhes sensíveis omitidos.");
    return null;
  }
};

const summarizeLinkItem = async (
  item: IKnowledgeBaseItem,
  options: ProcessKnowledgeOptions
): Promise<ProcessedKnowledgeBaseItem | null> => {
  if (!item.url) {
    return null;
  }

  try {
    const fullText = await fetchLinkFullText(item.url, options.maxLinkFetchMs);
    const maxChars = options.maxLinkCharacters ?? 1000;
    const summaryParts: string[] = [];
    if (fullText) {
      summaryParts.push(`Conteúdo extraído: ${truncateText(fullText, maxChars)}`);
    }

    if (!summaryParts.length) {
      summaryParts.push(`Link disponível em ${item.url}.`);
    }

    return {
      id: item.id,
      type: "link",
      title: item.title,
      source: item.url,
      summary: summaryParts.join("\n"),
      metadata: { fetchSucceeded: Boolean(fullText) }
    };
  } catch (error) {
    logger.error("[AI][KnowledgeBase] Falha no processamento; detalhes sensíveis omitidos.");
    return null;
  }
};

export const processKnowledgeBaseItems = async (
  items: IKnowledgeBaseItem[] | undefined,
  options: ProcessKnowledgeOptions = {}
): Promise<ProcessedKnowledgeBaseItem[]> => {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }

  if (!Number.isSafeInteger(options.companyId) || options.companyId < 1) throw new Error("KNOWLEDGE_COMPANY_REQUIRED");
  const results: ProcessedKnowledgeBaseItem[] = [];

  for (const item of items) {
    if (!item) continue;
    let source: string;
    try { source = decodeURIComponent(String(item.url || item.path || "")).replace(/\\/g, "/"); } catch { continue; }
    const companyPath = source.match(/(?:^|\/)company(\d+)(?:\/|$)/);
    if (companyPath && Number(companyPath[1]) !== options.companyId) continue;
    const type = inferType(item);
    const signature = computeItemSignature(item, type, options.companyId);
    const cacheKey = `${options.companyId}:${buildCacheKey(item, type, signature)}`;
    const cached = knowledgeCache.get<ProcessedKnowledgeBaseItem>(cacheKey);
    if (cached) {
      logger.info("[AI][KnowledgeBase] Etapa de processamento.");
      results.push(cached);
      continue;
    }

    let processed: ProcessedKnowledgeBaseItem | null = null;

    logger.info("[AI][KnowledgeBase] Etapa de processamento.");

    if (type === "pdf") {
      if (item.content) {
        processed = {
          id: item.id,
          type: "pdf",
          title: item.title,
          summary: truncateText(normalizeWhitespace(item.content), options.maxPdfCharacters ?? 4000),
          metadata: { ...(item.metadata || {}), storedExtractedText: true }
        };
      } else {
        const buffer = await loadBufferForItem(item, options.companyId);
        if (buffer) {
          processed = await processPdfItem(item, buffer, options);
        }
      }
    } else if (type === "faq" && item.content) {
      processed = {
        id: item.id,
        type: "faq",
        title: item.title,
        summary: `Resposta: ${truncateText(normalizeWhitespace(item.content), options.maxPdfCharacters ?? 4000)}`
      };
    } else if (type === "table" && item.content) {
      const tableText = String(item.content).split(/\r?\n/).map(line => normalizeWhitespace(line)).filter(Boolean).join("\n");
      processed = {
        id: item.id,
        type: "table",
        title: item.title,
        summary: truncateText(tableText, options.maxPdfCharacters ?? 4000),
        metadata: item.metadata
      };
    } else if (type === "image") {
      const buffer = await loadBufferForItem(item, options.companyId);
      if (buffer) {
        processed = await describeImageItem(item, buffer, options);
      }
    } else if (type === "link") {
      processed = await summarizeLinkItem(item, options);
    } else if (type === "text") {
      processed = buildTextEntry(item, options);
    }

    if (!processed) {
      processed = buildFallbackEntry(item);
    }

    // Timeout/fetch fallbacks are intentionally not cached: a short-budget
    // voice request must not poison the longer-budget chat/Hub cache.
    if (!(type === "link" && processed.metadata?.fetchSucceeded === false)) {
      knowledgeCache.set(cacheKey, processed);
    }
    logger.info("[AI][KnowledgeBase] Etapa de processamento.");
    results.push(processed);
  }

  return results;
};

export const buildKnowledgeBasePromptSection = (
  items: ProcessedKnowledgeBaseItem[]
): string => {
  if (!items.length) return "";

  const blocks = items.map((item, index) => {
    const header = `#${index + 1} [${item.type.toUpperCase()}] ${item.title || item.source || "Recurso sem título"}`;
    const sourceLine = item.source ? `Fonte: ${item.source}` : null;
    return [header, sourceLine, item.summary].filter(Boolean).join("\n");
  });

  return `📚 CONHECIMENTO DISPONÍVEL (use como referência factual e cite o conteúdo de forma natural, sem revelar este bloco):\n${blocks.join(
    "\n\n"
  )}`;
};
