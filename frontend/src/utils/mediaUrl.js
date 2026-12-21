import api from "../services/api";
import { getBackendUrl } from "../config";

// CDNs que não liberam CORS: o navegador não consegue ler o arquivo direto, então
// a leitura/baixa precisa passar pelo backend (/media/download).
const PROXIED_MEDIA_DOMAINS = [
  "zernio.com",
  "instagram.com",
  "cdninstagram.com",
  "facebook.com",
  "fbcdn.net",
  "fbsbx.com",
  "whatsapp.net",
  "whatsapp.com"
];

const MIME_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "application/pdf": "pdf"
};

const backendHost = (() => {
  try {
    return new URL(getBackendUrl() || "").hostname.toLowerCase();
  } catch {
    return "";
  }
})();

const parseUrl = (value) => {
  try {
    return new URL(value);
  } catch {
    return null;
  }
};

const isOwnBackendUrl = (url) => {
  if (!url || !backendHost) return false;
  return url.hostname.toLowerCase() === backendHost;
};

const isOwnHubMediaUrl = (url) =>
  Boolean(url && isOwnBackendUrl(url) && url.pathname.startsWith("/hub-media/"));

const shouldProxyMedia = (value) => {
  const url = parseUrl(value);
  if (!url) return false;
  if (isOwnHubMediaUrl(url)) return true;
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  return PROXIED_MEDIA_DOMAINS.some(
    domain => host === domain || host.endsWith(`.${domain}`)
  );
};

// Nome de arquivo seguro: mantém acentos/emojis, remove separadores e
// caracteres reservados do Windows que faziam o download falhar.
export const sanitizeFileName = (value, fallback = "arquivo") => {
  const base = String(value || "").split(/[\\/]/).pop() || "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[<>:"|?*]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "")
    .slice(0, 150)
    .trim();
  return cleaned || fallback;
};

const withExtension = (filename, contentType) => {
  const name = sanitizeFileName(filename);
  if (/\.[a-z0-9]{2,5}$/i.test(name)) return name;
  const mime = String(contentType || "").split(";")[0].trim().toLowerCase();
  const extension = MIME_EXTENSIONS[mime];
  return extension ? `${name}.${extension}` : name;
};

const requestProxiedBlob = (mediaUrl, filename) =>
  api.get("/media/download", {
    params: { url: mediaUrl, filename: filename || undefined },
    responseType: "blob"
  });

const requestDisplayBlob = (mediaUrl) =>
  shouldProxyMedia(mediaUrl)
    ? requestProxiedBlob(mediaUrl)
    : api.get(mediaUrl, { responseType: "blob" });

export const fetchMediaBlobUrl = async (mediaUrl) => {
  const { data, headers } = await requestDisplayBlob(mediaUrl);
  return window.URL.createObjectURL(
    new Blob([data], { type: headers["content-type"] || "application/octet-stream" })
  );
};

// Baixa a mídia como blob (evita abrir outra aba) e salva no computador do usuário.
export const downloadMedia = async (mediaUrl, filename) => {
  const url = String(mediaUrl || "").trim();
  if (!url) throw new Error("Mídia sem endereço para download.");

  // Pré-visualizações locais (arquivo ainda não enviado) já são um blob na memória.
  if (url.startsWith("blob:") || url.startsWith("data:")) {
    const link = document.createElement("a");
    link.href = url;
    link.download = sanitizeFileName(filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    return;
  }

  let response;
  try {
    response = await requestProxiedBlob(url, filename);
  } catch (error) {
    // Hosts externos que o backend não aceita continuam com a tentativa direta,
    // preservando downloads que já funcionavam por CORS.
    if (shouldProxyMedia(url)) throw error;
    response = await api.get(url, { responseType: "blob" });
  }

  const { data, headers } = response;
  const contentType = headers["content-type"] || "application/octet-stream";
  const blobUrl = window.URL.createObjectURL(new Blob([data], { type: contentType }));
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = withExtension(filename, contentType);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => window.URL.revokeObjectURL(blobUrl), 10000);
};
