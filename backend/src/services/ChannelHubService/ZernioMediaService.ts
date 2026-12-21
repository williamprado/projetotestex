import fs from "fs";
import path from "path";
import axios from "axios";
import { randomUUID } from "crypto";
import logger from "../../utils/logger";
import isSafeWebhookUrl from "../../helpers/isSafeWebhookUrl";

// Mídia recebida pelos canais do hub (Instagram, Facebook, WhatsApp oficial).
//
// O contrato do Zernio é explícito: no Instagram e no Facebook o endereço do
// anexo é um link assinado da CDN da Meta que EXPIRA, e não deve ser guardado.
// Guardar esse endereço era o que tínhamos: a mídia parava de abrir assim que a
// assinatura vencia — quando chegava a abrir, porque o endereço externo ainda
// era concatenado ao caminho da pasta pública.
//
// Duas saídas, nesta ordem:
//   1. Baixar o arquivo enquanto o link vale e guardar em public/company{id},
//      como já fazemos no WhatsApp. A mídia passa a sobreviver à expiração.
//   2. Quando o download falha, apontar para a rota de reemissão, que pede um
//      endereço novo ao Zernio a cada abertura.

const ZERNIO_BASE_URL =
  process.env.ZERNIO_BASE_URL || "https://zernio.com/api/v1";

const MAX_MEDIA_BYTES =
  Number(process.env.HUB_MEDIA_MAX_BYTES) || 80 * 1024 * 1024;

const DOWNLOAD_TIMEOUT_MS =
  Number(process.env.HUB_MEDIA_TIMEOUT_MS) || 30000;

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/jpeg": ".jpeg",
  "image/jpg": ".jpeg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
  "video/webm": ".webm",
  "audio/mpeg": ".mp3",
  "audio/mp4": ".m4a",
  "audio/ogg": ".ogg",
  "audio/opus": ".opus",
  "audio/wav": ".wav",
  "application/pdf": ".pdf"
};

const EXTENSION_BY_TYPE: Record<string, string> = {
  image: ".jpeg",
  video: ".mp4",
  audio: ".mp3",
  sticker: ".webp"
};

// A chave da API só pode sair para o próprio Zernio. O anexo do WhatsApp aponta
// para um endpoint autenticado do hub, mas o do Instagram aponta para a CDN da
// Meta: mandar o cabeçalho de autorização para lá entregaria a chave da empresa
// a um terceiro.
const isZernioHost = (url: string): boolean => {
  try {
    return new URL(url).host === new URL(ZERNIO_BASE_URL).host;
  } catch {
    return false;
  }
};

const resolveExtension = (
  contentType: string,
  mediaType: string,
  url: string
): string => {
  const mime = String(contentType || "").split(";")[0].trim().toLowerCase();
  if (EXTENSION_BY_MIME[mime]) return EXTENSION_BY_MIME[mime];

  try {
    const fromPath = path.extname(new URL(url).pathname).toLowerCase();
    if (fromPath && fromPath.length <= 5) return fromPath;
  } catch {
    // endereço sem caminho utilizável: cai no tipo declarado
  }

  return EXTENSION_BY_TYPE[String(mediaType || "").toLowerCase()] || ".bin";
};

export const publicFolderForCompany = (companyId: number): string =>
  path.resolve(__dirname, "..", "..", "..", "public", `company${companyId}`);

export interface DownloadedHubMedia {
  fileName: string;
  mimeType: string;
  bytes: number;
}

// Baixa o anexo e devolve o nome do arquivo gravado. Devolve null em qualquer
// falha: a mensagem precisa ser criada de qualquer jeito, com a rota de
// reemissão no lugar do arquivo.
export const downloadHubMedia = async ({
  url,
  companyId,
  mediaType,
  apiKey
}: {
  url: string;
  companyId: number;
  mediaType?: string;
  apiKey?: string;
}): Promise<DownloadedHubMedia | null> => {
  const address = String(url || "").trim();
  if (!address) return null;

  if (!isSafeWebhookUrl(address)) {
    logger.warn(
      `[HubMedia] endereço recusado por segurança companyId=${companyId}`
    );
    return null;
  }

  try {
    const headers: Record<string, string> = {};
    if (apiKey && isZernioHost(address)) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const response = await axios.get(address, {
      responseType: "arraybuffer",
      timeout: DOWNLOAD_TIMEOUT_MS,
      maxRedirects: 3,
      maxContentLength: MAX_MEDIA_BYTES,
      maxBodyLength: MAX_MEDIA_BYTES,
      headers
    });

    const buffer = Buffer.from(response.data);
    if (!buffer.length) {
      logger.warn(`[HubMedia] arquivo vazio companyId=${companyId}`);
      return null;
    }

    const contentType = String(response.headers?.["content-type"] || "");
    const extension = resolveExtension(contentType, mediaType || "", address);
    const fileName = `hub-${Date.now()}-${randomUUID()}${extension}`;

    const folder = publicFolderForCompany(companyId);
    await fs.promises.mkdir(folder, { recursive: true });
    await fs.promises.writeFile(path.join(folder, fileName), buffer);

    logger.info(
      `[HubMedia] mídia salva companyId=${companyId} arquivo=${fileName} bytes=${buffer.length}`
    );

    return {
      fileName,
      mimeType: contentType || "application/octet-stream",
      bytes: buffer.length
    };
  } catch (err: any) {
    logger.warn(
      `[HubMedia] falha ao baixar companyId=${companyId}: ${err?.message}`
    );
    return null;
  }
};

export interface ResolveAttachmentParams {
  apiKey: string;
  conversationId: string;
  messageId: string;
  index: number;
  accountId: string;
}

// Reemissão do endereço pelo Zernio. É o caminho documentado para Instagram e
// Facebook: o endpoint mina um endereço novo na Meta toda vez que o guardado
// venceu, então serve tanto para mensagem antiga quanto para download falho.
export const resolveHubAttachmentUrl = async ({
  apiKey,
  conversationId,
  messageId,
  index,
  accountId
}: ResolveAttachmentParams): Promise<string | null> => {
  if (!apiKey || !conversationId || !messageId || !accountId) return null;

  try {
    const { data } = await axios.get(
      `${ZERNIO_BASE_URL}/inbox/conversations/${encodeURIComponent(
        conversationId
      )}/messages/${encodeURIComponent(messageId)}/attachments/${index}`,
      {
        params: { accountId, format: "json" },
        headers: { Authorization: `Bearer ${apiKey}` },
        timeout: DOWNLOAD_TIMEOUT_MS
      }
    );

    const resolved = typeof data?.url === "string" ? data.url.trim() : "";
    return resolved || null;
  } catch (err: any) {
    logger.warn(
      `[HubMedia] falha ao reemitir anexo mensagem=${messageId} índice=${index}: ${err?.message}`
    );
    return null;
  }
};

export default downloadHubMedia;
