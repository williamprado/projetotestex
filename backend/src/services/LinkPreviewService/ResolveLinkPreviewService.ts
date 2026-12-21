import fs from "fs";
import path from "path";
import crypto from "crypto";
import axios from "axios";
import LinkPreview from "../../models/LinkPreview";
import logger from "../../utils/logger";
import isSafeWebhookUrl from "../../helpers/isSafeWebhookUrl";
import { parseOpenGraphHtml, type OpenGraphData } from "./OpenGraphParser";

const { getLinkPreview } = require("link-preview-js");

// Pré-visualização de link no chat.
//
// Quatro cuidados que não são opcionais aqui, porque a URL vem de fora:
//
// 1. Cache por endereço. Um disparo com o mesmo link para 500 contatos viraria
//    500 requisições de saída do servidor.
// 2. Guarda de rede interna. Um contato mandando http://169.254.169.254/... faria
//    o servidor buscar metadados da infraestrutura e devolvê-los na tela.
// 3. Tempo máximo curto. Site lento não pode segurar a conversa.
// 4. Imagem baixada. Apontar para o endereço original entregaria o IP do
//    atendente ao site e quebraria nos que recusam requisição vinda de fora.

const FETCH_TIMEOUT_MS = Number(process.env.LINK_PREVIEW_TIMEOUT_MS) || 6000;
const IMAGE_TIMEOUT_MS = Number(process.env.LINK_PREVIEW_IMAGE_TIMEOUT_MS) || 8000;
const MAX_IMAGE_BYTES =
  Number(process.env.LINK_PREVIEW_MAX_IMAGE_BYTES) || 3 * 1024 * 1024;

// Página muda pouco; falha costuma ser definitiva. Prazos diferentes para não
// insistir num endereço morto na mesma frequência com que atualizamos um vivo.
const OK_TTL_DAYS = Number(process.env.LINK_PREVIEW_TTL_DAYS) || 14;
const FAILED_TTL_HOURS =
  Number(process.env.LINK_PREVIEW_FAILED_TTL_HOURS) || 12;

const PREVIEW_FOLDER = path.resolve(
  __dirname,
  "..",
  "..",
  "..",
  "public",
  "linkpreviews"
);

// Identificação de navegador comum: muitos sites (YouTube, portais, lojas)
// devolvem página vazia ou de consentimento para user-agents de robô.
const USER_AGENT =
  process.env.LINK_PREVIEW_USER_AGENT ||
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

// Provedores com oEmbed público: resposta JSON pequena, sem consentimento nem
// bloqueio de robô. É o caminho mais confiável para vídeo (YouTube, Vimeo).
const OEMBED_PROVIDERS: Array<{ test: RegExp; endpoint: (url: string) => string; siteName: string }> = [
  {
    test: /^https?:\/\/(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i,
    endpoint: url => `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`,
    siteName: "YouTube"
  },
  {
    test: /^https?:\/\/(www\.)?vimeo\.com\//i,
    endpoint: url => `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}`,
    siteName: "Vimeo"
  },
  {
    test: /^https?:\/\/(www\.)?tiktok\.com\//i,
    endpoint: url => `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`,
    siteName: "TikTok"
  }
];

// Endereço no meio de um texto corrido costuma vir grudado em pontuação. Sem
// aparar, "veja https://site.com/a." vira um endereço que não existe.
const URL_REGEX = /https?:\/\/[^\s<>"')\]]+/gi;
const TRAILING = /[.,;:!?)\]}'"]+$/;

export const extractUrls = (text?: string | null): string[] => {
  const found = String(text || "").match(URL_REGEX);
  if (!found) return [];

  const urls: string[] = [];
  for (const raw of found) {
    const clean = raw.replace(TRAILING, "");
    if (clean && !urls.includes(clean)) urls.push(clean);
  }
  return urls;
};

export const extractFirstUrl = (text?: string | null): string | null =>
  extractUrls(text)[0] || null;

const hashUrl = (url: string): string =>
  crypto.createHash("sha256").update(url).digest("hex");

export interface LinkPreviewPayload {
  url: string;
  title: string | null;
  description: string | null;
  siteName: string | null;
  imageUrl: string | null;
}

const publicImageUrl = (imageFile: string | null): string | null => {
  if (!imageFile) return null;
  const base = `${process.env.BACKEND_URL || ""}${
    process.env.PROXY_PORT ? `:${process.env.PROXY_PORT}` : ""
  }`;
  return `${base}/public/linkpreviews/${imageFile}`;
};

const toPayload = (record: LinkPreview): LinkPreviewPayload | null => {
  // "minimal": não conseguimos ler o site, mas o card ainda mostra o domínio e
  // o endereço, para o link nunca passar despercebido no chat.
  if (record.status !== "ok" && record.status !== "minimal") return null;
  if (!record.title && !record.description && !record.imageFile) return null;

  return {
    url: record.url,
    title: record.title,
    description: record.description,
    siteName: record.siteName,
    imageUrl: publicImageUrl(record.imageFile)
  };
};

const isFresh = (record: LinkPreview): boolean => {
  const age = Date.now() - new Date(record.fetchedAt).getTime();
  // "minimal" e "failed" tentam de novo mais cedo: o site pode voltar.
  const ttl =
    record.status === "ok"
      ? OK_TTL_DAYS * 24 * 60 * 60 * 1000
      : FAILED_TTL_HOURS * 60 * 60 * 1000;
  return age < ttl;
};

const trim = (value: any, max: number): string | null => {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

const downloadImage = async (imageUrl: string): Promise<string | null> => {
  if (!imageUrl || !isSafeWebhookUrl(imageUrl)) return null;

  try {
    const response = await axios.get(imageUrl, {
      responseType: "arraybuffer",
      timeout: IMAGE_TIMEOUT_MS,
      maxRedirects: 3,
      maxContentLength: MAX_IMAGE_BYTES,
      maxBodyLength: MAX_IMAGE_BYTES,
      headers: { "User-Agent": USER_AGENT }
    });

    const contentType = String(response.headers?.["content-type"] || "");
    if (!contentType.toLowerCase().startsWith("image/")) return null;

    const buffer = Buffer.from(response.data);
    if (!buffer.length) return null;

    const extensions: Record<string, string> = {
      "image/jpeg": ".jpeg",
      "image/jpg": ".jpeg",
      "image/png": ".png",
      "image/gif": ".gif",
      "image/webp": ".webp"
    };
    const extension =
      extensions[contentType.split(";")[0].trim().toLowerCase()] || ".jpg";
    const fileName = `${crypto.randomUUID()}${extension}`;

    await fs.promises.mkdir(PREVIEW_FOLDER, { recursive: true });
    await fs.promises.writeFile(path.join(PREVIEW_FOLDER, fileName), buffer);

    return fileName;
  } catch (err: any) {
    logger.debug(`[LinkPreview] imagem não baixada: ${err?.message}`);
    return null;
  }
};

const saveImageBuffer = async (
  buffer: Buffer,
  extension = ".jpeg"
): Promise<string | null> => {
  try {
    if (!buffer?.length) return null;
    const fileName = `${crypto.randomUUID()}${extension}`;
    await fs.promises.mkdir(PREVIEW_FOLDER, { recursive: true });
    await fs.promises.writeFile(path.join(PREVIEW_FOLDER, fileName), buffer);
    return fileName;
  } catch (err: any) {
    logger.debug(`[LinkPreview] miniatura não gravada: ${err?.message}`);
    return null;
  }
};

// Leitura direta das meta tags, para quando a biblioteca volta de mãos vazias.
//
// A link-preview-js só interpreta a página quando o cabeçalho diz text/html.
// Servidor mal configurado, CDN na frente ou proxy corporativo que reescreve o
// tipo derrubam o parser sem erro nenhum: a resposta chega vazia e vira "site
// sem meta tags", que não é verdade. Aqui buscamos o HTML e lemos as tags na
// mão, que é o que a maioria dos casos precisa.
export {
  parseOpenGraphHtml,
  type OpenGraphData
} from "./OpenGraphParser";

const readOEmbed = async (
  url: string
): Promise<{ title: string | null; description: string | null; siteName: string | null; image: string | null } | null> => {
  const provider = OEMBED_PROVIDERS.find(item => item.test.test(url));
  if (!provider) return null;
  try {
    const { data } = await axios.get(provider.endpoint(url), {
      timeout: FETCH_TIMEOUT_MS,
      maxRedirects: 3,
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" }
    });
    if (!data || typeof data !== "object") return null;
    return {
      title: trim(data.title, 200),
      description: trim(data.author_name ? `${data.author_name}` : null, 400),
      siteName: trim(data.provider_name, 120) || provider.siteName,
      image: typeof data.thumbnail_url === "string" ? data.thumbnail_url : null
    };
  } catch (err: any) {
    logger.debug(`[LinkPreview] oEmbed falhou em ${url}: ${err?.message}`);
    return null;
  }
};

const hostnameOf = (url: string): string | null => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

const readOpenGraph = async (url: string): Promise<OpenGraphData | null> => {
  try {
    const response = await axios.get(url, {
      timeout: FETCH_TIMEOUT_MS,
      maxRedirects: 3,
      // Só o começo do documento interessa: as meta tags ficam no <head>, e
      // baixar página inteira de portal seria desperdício.
      maxContentLength: 1.5 * 1024 * 1024,
      responseType: "text",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "pt-BR,pt;q=0.9"
      },
      transformResponse: [(data: any) => data]
    });

    return parseOpenGraphHtml(String(response.data || ""), url);
  } catch (err: any) {
    logger.debug(`[LinkPreview] leitura direta falhou em ${url}: ${err?.message}`);
    return null;
  }
};

const upsert = async (
  url: string,
  data: {
    status: string;
    title?: string | null;
    description?: string | null;
    siteName?: string | null;
    imageFile?: string | null;
  }
): Promise<LinkPreview> => {
  const urlHash = hashUrl(url);
  const values = {
    urlHash,
    url,
    status: data.status,
    title: data.title ?? null,
    description: data.description ?? null,
    siteName: data.siteName ?? null,
    imageFile: data.imageFile ?? null,
    fetchedAt: new Date()
  };

  const existing = await LinkPreview.findOne({ where: { urlHash } });
  if (existing) return existing.update(values as any);
  return LinkPreview.create(values as any);
};

// Grava no cache a prévia que a própria plataforma já entregou (o WhatsApp
// manda título, descrição e miniatura dentro da mensagem). É o melhor caso:
// nenhuma requisição de saída, e é exatamente o card que o contato viu.
export const seedLinkPreviewFromPlatform = async ({
  url,
  title,
  description,
  thumbnail
}: {
  url: string;
  title?: string | null;
  description?: string | null;
  thumbnail?: Buffer | Uint8Array | null;
}): Promise<void> => {
  try {
    const address = String(url || "").trim();
    if (!address || !isSafeWebhookUrl(address)) return;
    if (!title && !description && !thumbnail) return;

    const urlHash = hashUrl(address);
    const existing = await LinkPreview.findOne({ where: { urlHash } });
    if (existing && existing.status === "ok" && isFresh(existing)) return;

    const imageFile = thumbnail
      ? await saveImageBuffer(Buffer.from(thumbnail))
      : null;

    let siteName: string | null = null;
    try {
      siteName = new URL(address).hostname.replace(/^www\./, "");
    } catch {
      siteName = null;
    }

    await upsert(address, {
      status: "ok",
      title: trim(title, 200),
      description: trim(description, 400),
      siteName,
      imageFile
    });
  } catch (err: any) {
    // Nunca pode derrubar o recebimento da mensagem por causa de um card.
    logger.debug(`[LinkPreview] semeadura falhou: ${err?.message}`);
  }
};

export const resolveLinkPreview = async (
  rawUrl: string
): Promise<LinkPreviewPayload | null> => {
  const url = String(rawUrl || "").trim();
  if (!url) return null;

  if (!isSafeWebhookUrl(url)) {
    logger.warn("[LinkPreview] endereço recusado por segurança");
    return null;
  }

  const urlHash = hashUrl(url);
  const cached = await LinkPreview.findOne({ where: { urlHash } });
  if (cached && isFresh(cached)) return toPayload(cached);

  try {
    let title: string | null = null;
    let description: string | null = null;
    let siteNameRaw: string | null = null;
    let imageAddress: string | null = null;

    // 1) oEmbed do provedor (YouTube, Vimeo, TikTok): mais confiável que ler
    //    a página, que costuma vir bloqueada ou com tela de consentimento.
    const embed = await readOEmbed(url);
    if (embed && (embed.title || embed.image)) {
      title = embed.title;
      description = embed.description;
      siteNameRaw = embed.siteName;
      imageAddress = embed.image;
    }

    // 2) Biblioteca de preview (meta tags OG/Twitter).
    if (!title && !imageAddress) {
      const data: any = await getLinkPreview(url, {
        timeout: FETCH_TIMEOUT_MS,
        followRedirects: "follow",
        headers: { "user-agent": USER_AGENT, "accept-language": "pt-BR,pt;q=0.9" }
      }).catch((err: any) => {
        logger.debug(`[LinkPreview] biblioteca falhou em ${url}: ${err?.message}`);
        return null;
      });
      title = trim(data?.title, 200);
      description = trim(data?.description, 400);
      siteNameRaw = trim(data?.siteName, 120);
      imageAddress = Array.isArray(data?.images) ? data.images[0] : null;
    }

    // Vazio aqui não quer dizer "site sem meta tags": quer dizer que a
    // biblioteca não chegou a interpretar a página. Antes de desistir, lemos o
    // HTML direto.
    if (!title && !description && !imageAddress) {
      const direct = await readOpenGraph(url);
      if (direct) {
        title = trim(direct.title, 200);
        description = trim(direct.description, 400);
        siteNameRaw = siteNameRaw || trim(direct.siteName, 120);
        imageAddress = direct.image;
      }
    }

    const siteName =
      siteNameRaw ||
      (() => {
        try {
          return new URL(url).hostname.replace(/^www\./, "");
        } catch {
          return null;
        }
      })();

    const imageFile = imageAddress
      ? await downloadImage(String(imageAddress))
      : null;

    if (!title && !description && !imageFile) {
      // Sem meta tags: card mínimo com o domínio e o endereço.
      const record = await upsert(url, {
        status: "minimal",
        title: hostnameOf(url),
        description: trim(url, 160),
        siteName: hostnameOf(url)
      });
      return toPayload(record);
    }

    const record = await upsert(url, {
      status: "ok",
      title,
      description,
      siteName,
      imageFile
    });
    return toPayload(record);
  } catch (err: any) {
    // Falha também entra no cache: sem isso, um endereço que não responde seria
    // tentado de novo a cada abertura da conversa, por todos os atendentes.
    logger.debug(`[LinkPreview] falha ao ler ${url}: ${err?.message}`);
    // Site fora do ar ou bloqueando: ainda assim mostramos o card mínimo.
    const record = await upsert(url, {
      status: "minimal",
      title: hostnameOf(url),
      description: trim(url, 160),
      siteName: hostnameOf(url)
    }).catch(() => null);
    return record ? toPayload(record) : null;
  }
};

export default resolveLinkPreview;
