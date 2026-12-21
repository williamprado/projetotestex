import { Request, Response } from "express";
import axios from "axios";
import fs from "fs";
import path from "path";
import { Transform, pipeline } from "stream";
import { URL } from "url";
import mime from "mime-types";
import AppError from "../errors/AppError";
import logger from "../utils/logger";
import uploadConfig from "../config/upload";
import {
  contentDisposition,
  sanitizeDownloadFileName,
  withDownloadExtension
} from "../helpers/downloadFileName";

// Proxy autenticado de download. Existe porque as mídias do chat e as fotos de
// contato vivem em CDNs (WhatsApp/Meta) que não liberam CORS: o navegador não
// consegue baixar o arquivo direto, e o clique acabava abrindo outra aba. Aqui
// o backend baixa do CDN e entrega como anexo.

const MAX_BYTES = 30 * 1024 * 1024;
// Arquivos da própria pasta pública já são servidos sem autenticação por
// /public; aqui só evitamos um stream absurdo, sem bloquear vídeos normais.
const MAX_LOCAL_BYTES = 512 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 20000;
const PUBLIC_PREFIX = "/public/";
const HUB_MEDIA_PREFIX = "/hub-media/";

const ALLOWED_MEDIA_DOMAINS = [
  "whatsapp.net",
  "whatsapp.com",
  "zernio.com",
  "instagram.com",
  "cdninstagram.com",
  "facebook.com",
  "fbcdn.net",
  "fbsbx.com"
];

const normalizeHost = (hostname: string): string =>
  hostname.toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, "");

const ownHosts = (req: Request): Set<string> => {
  const hosts = new Set<string>();
  const add = (raw?: string) => {
    if (!raw) return;
    const text = String(raw).trim();
    if (!text) return;
    try {
      hosts.add(normalizeHost(new URL(text).hostname));
      return;
    } catch {
      // Não era URL completa (ex.: req.hostname sem protocolo): usa o host puro.
    }
    const host = text.split("/")[0].split(":")[0];
    if (host) hosts.add(normalizeHost(host));
  };
  add(process.env.BACKEND_URL);
  add(req.hostname);
  return hosts;
};

const isPrivateHost = (host: string): boolean =>
  host === "localhost" ||
  host === "127.0.0.1" ||
  host === "::1" ||
  host === "0.0.0.0" ||
  host.startsWith("10.") ||
  host.startsWith("192.168.") ||
  /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
  host.endsWith(".local") ||
  host.endsWith(".internal");

const parseTarget = (raw: unknown): URL => {
  const text = String(raw || "").trim();
  if (!text || text.length > 8192) {
    throw new AppError("URL de mídia inválida.", 400);
  }

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new AppError("URL de mídia inválida.", 400);
  }

  if (url.username || url.password) {
    throw new AppError("URL de mídia inválida.", 400);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new AppError("URL de mídia inválida.", 400);
  }
  return url;
};

const defaultFileName = (url: URL): string => {
  const raw = url.pathname.split("/").pop() || "arquivo";
  try {
    return sanitizeDownloadFileName(decodeURIComponent(raw));
  } catch {
    return sanitizeDownloadFileName(raw);
  }
};

// Caminho de um arquivo servido pela própria aplicação (/public/...). Não passa
// pela rede: é lido do disco, o que evita loop e mantém o comportamento atual.
const resolveLocalPublicFile = (req: Request, url: URL): string | null => {
  if (!ownHosts(req).has(normalizeHost(url.hostname))) return null;

  const pathname = url.pathname;
  if (pathname !== "/public" && !pathname.startsWith(PUBLIC_PREFIX)) return null;

  let relative: string;
  try {
    relative = decodeURIComponent(pathname.slice("/public".length));
  } catch {
    throw new AppError("Arquivo não encontrado.", 404);
  }
  if (!relative || relative.includes("\0")) {
    throw new AppError("Arquivo não encontrado.", 404);
  }

  const root = path.resolve(uploadConfig.directory);
  const absolute = path.resolve(root, `.${relative}`);
  if (absolute !== root && !absolute.startsWith(root + path.sep)) {
    throw new AppError("Arquivo não encontrado.", 404);
  }
  return absolute;
};

const assertRemoteTargetAllowed = (req: Request, url: URL): void => {
  const host = normalizeHost(url.hostname);

  // Endereços da própria API: só o redirecionador de mídia do hub pode ser
  // seguido, porque ele devolve o link novo do CDN da rede social.
  if (ownHosts(req).has(host)) {
    if (!url.pathname.startsWith(HUB_MEDIA_PREFIX)) {
      throw new AppError("Origem de mídia não permitida.", 403);
    }
    return;
  }

  if (url.protocol !== "https:") {
    throw new AppError("Origem de mídia não permitida.", 403);
  }
  if (isPrivateHost(host)) {
    throw new AppError("Origem de mídia não permitida.", 403);
  }
  const allowed = ALLOWED_MEDIA_DOMAINS.some(
    domain => host === domain || host.endsWith(`.${domain}`)
  );
  if (!allowed) {
    throw new AppError("Origem de mídia não permitida.", 403);
  }
};

const sendDownloadHeaders = (
  res: Response,
  filename: string,
  contentType: string,
  contentLength?: string | number
): void => {
  res.setHeader("Content-Type", contentType || "application/octet-stream");
  if (contentLength !== undefined && contentLength !== null && contentLength !== "") {
    res.setHeader("Content-Length", String(contentLength));
  }
  res.setHeader("Content-Disposition", contentDisposition(filename));
  res.setHeader(
    "Access-Control-Expose-Headers",
    "Content-Disposition, Content-Length, Content-Type"
  );
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
};

const pipeLimited = (
  source: NodeJS.ReadableStream,
  res: Response,
  maxBytes: number = MAX_BYTES
): void => {
  let received = 0;
  const limiter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      received += chunk.length;
      if (received > maxBytes) {
        callback(new Error("Mídia acima do limite permitido."));
        return;
      }
      callback(null, chunk);
    }
  });

  pipeline(source, limiter, res, err => {
    if (err) {
      // Headers já foram enviados: encerra a conexão para o browser marcar falha.
      res.destroy();
    }
  });
};

const streamLocalFile = async (
  absolutePath: string,
  filename: string,
  res: Response
): Promise<void> => {
  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(absolutePath);
  } catch {
    throw new AppError("Arquivo não encontrado.", 404);
  }
  if (!stat.isFile()) {
    throw new AppError("Arquivo não encontrado.", 404);
  }
  if (stat.size > MAX_LOCAL_BYTES) {
    throw new AppError("Arquivo acima do limite de 512 MB.", 413);
  }

  const contentType = mime.lookup(absolutePath) || "application/octet-stream";
  sendDownloadHeaders(
    res,
    withDownloadExtension(filename, contentType),
    contentType,
    stat.size
  );
  pipeLimited(fs.createReadStream(absolutePath), res, MAX_LOCAL_BYTES);
};

const requestRemote = async (req: Request, target: URL) => {
  let current = target;
  const visited = new Set<string>();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    assertRemoteTargetAllowed(req, current);

    if (visited.has(current.href)) {
      throw new AppError("Redirecionamento de mídia inválido.", 502);
    }
    visited.add(current.href);

    const response = await axios.get(current.toString(), {
      responseType: "stream",
      timeout: TIMEOUT_MS,
      maxRedirects: 0,
      // Mantém o corpo idêntico ao Content-Length anunciado pelo CDN.
      decompress: false,
      validateStatus: status => status >= 200 && status < 400,
      headers: {
        Accept: "*/*",
        "Accept-Encoding": "identity",
        "User-Agent": "AtendZappy/1.0 (+media-download)"
      }
    });

    if (response.status >= 300) {
      const location = response.headers.location;
      // O corpo do redirect não interessa; liberar a conexão.
      response.data?.destroy?.();
      if (!location) {
        throw new AppError("A origem não devolveu a mídia.", 502);
      }
      let next: URL;
      try {
        next = new URL(String(location), current);
      } catch {
        throw new AppError("Redirecionamento de mídia inválido.", 502);
      }
      if (next.username || next.password) {
        throw new AppError("Redirecionamento de mídia inválido.", 502);
      }
      current = next;
      continue;
    }

    return response;
  }

  throw new AppError("Muitos redirecionamentos ao buscar a mídia.", 502);
};

const streamRemoteFile = async (
  req: Request,
  target: URL,
  filename: string,
  res: Response
): Promise<void> => {
  let response: Awaited<ReturnType<typeof requestRemote>>;
  try {
    response = await requestRemote(req, target);
  } catch (error: any) {
    if (error instanceof AppError) throw error;
    const status = error?.response?.status || 502;
    throw new AppError(
      `Não foi possível carregar a mídia (${status}).`,
      status >= 400 && status < 500 ? status : 502
    );
  }

  const contentType =
    response.headers["content-type"] || "application/octet-stream";
  const contentLength = response.headers["content-length"];
  if (contentLength && Number(contentLength) > MAX_BYTES) {
    response.data?.destroy?.();
    throw new AppError("Arquivo acima do limite de 30 MB.", 413);
  }

  sendDownloadHeaders(
    res,
    withDownloadExtension(filename, contentType),
    contentType,
    contentLength
  );
  pipeLimited(response.data, res);
};

export const download = async (
  req: Request,
  res: Response
): Promise<void> => {
  const target = parseTarget(req.query.url);
  const requestedName =
    typeof req.query.filename === "string" && req.query.filename.trim()
      ? req.query.filename
      : defaultFileName(target);
  const filename = sanitizeDownloadFileName(requestedName);

  try {
    const localFile = resolveLocalPublicFile(req, target);
    if (localFile) {
      await streamLocalFile(localFile, filename, res);
      return;
    }

    await streamRemoteFile(req, target, filename, res);
  } catch (error) {
    // Sem este log um download falho não deixava rastro: o front só mostrava
    // "não foi possível baixar" e o diagnóstico ficava sem evidência.
    const status = error instanceof AppError ? error.statusCode : 500;
    logger.warn(
      `[media/download] falhou status=${status} host=${target.hostname} path=${target.pathname} company=${String(
        (req as any).companyId ?? "?"
      )} msg=${error instanceof Error ? error.message : String(error)}`
    );
    throw error;
  }
};
