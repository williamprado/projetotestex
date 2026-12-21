const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/wav": "wav",
  "application/pdf": "pdf"
};

/**
 * Nome de arquivo seguro para downloads. Remove caminho, caracteres reservados
 * do Windows, caracteres de controle e espaços nas pontas, preservando letras
 * acentuadas e emojis. Limita o tamanho para não estourar o header.
 */
export function sanitizeDownloadFileName(raw: unknown, fallback = "arquivo"): string {
  const text = typeof raw === "string" ? raw : "";
  const base = text.split(/[\\/]/).pop() || "";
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
}

/** Acrescenta a extensão provável quando o nome veio sem ela. */
export function withDownloadExtension(filename: string, contentType?: string): string {
  const name = sanitizeDownloadFileName(filename);
  if (/\.[a-z0-9]{2,5}$/i.test(name)) return name;
  const mime = String(contentType || "").split(";")[0].trim().toLowerCase();
  const extension = MIME_EXTENSIONS[mime];
  return extension ? `${name}.${extension}` : name;
}

/** Header Content-Disposition com fallback ASCII + filename* UTF-8. */
export function contentDisposition(filename: string): string {
  const ascii = filename
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_") || "arquivo";
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
