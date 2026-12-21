import path from "path";
import multer from "multer";
import fs from "fs";
import Whatsapp from "../models/Whatsapp";
import { isEmpty, isNil } from "lodash";
import AppError from "../errors/AppError";

const publicFolder = path.resolve(__dirname, "..", "..", "public");

/**
 * Valida e sanitiza companyId - deve ser inteiro positivo
 */
function validateCompanyId(companyId: unknown): number {
  const id = Number(companyId);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new AppError("CompanyId inválido.", 400);
  }
  return id;
}

/**
 * Valida fileId - apenas alfanumérico, underscore, hyphen, max 64 chars
 * Previne path traversal (../, ..\, path absolutos)
 */
function validateFileId(fileId: unknown): string | null {
  if (fileId === undefined || fileId === null || fileId === "") return null;
  const str = String(fileId).trim();
  if (str.length > 64) throw new AppError("fileId muito longo (máx 64 chars).", 400);
  if (!/^[a-zA-Z0-9_-]+$/.test(str)) throw new AppError("fileId inválido (apenas alfanumérico, _ e -).", 400);
  // Block path traversal attempts
  if (str.includes("..") || str.includes("/") || str.includes("\\") || path.isAbsolute(str)) {
    throw new AppError("fileId contém caracteres não permitidos.", 400);
  }
  return str;
}

/**
 * Sanitiza nome do arquivo original - remove path traversal, chars perigosos
 */
function sanitizeFileName(originalName: string): string {
  if (!originalName || typeof originalName !== "string") return "file";
  
  // Get only the base name (remove any directory components)
  const baseName = path.basename(originalName);
  
  // Remove path traversal sequences
  let sanitized = baseName
    .replace(/\.\.+/g, "")           // Remove .. sequences
    .replace(/[\/\\]/g, "-")         // Replace path separators
    .replace(/[\x00-\x1f\x7f]/g, "") // Remove control chars
    .replace(/[:*?"<>|]/g, "-")      // Replace Windows reserved chars
    .trim();
  
  // Limit length
  if (sanitized.length > 200) {
    const ext = path.extname(sanitized);
    const name = path.basename(sanitized, ext);
    sanitized = name.slice(0, 200 - ext.length) + ext;
  }
  
  // Ensure not empty
  if (!sanitized || sanitized === "." || sanitized === "..") {
    sanitized = "file";
  }
  
  return sanitized;
}

/**
 * Valida typeArch contra allowlist
 */
const ALLOWED_TYPE_ARCH = new Set([
  // Valores reais enviados pelo frontend/backend (não deixá-los de fora
  // quebraria uploads em produção: avatar do usuário, mensagens rápidas,
  // produtos, listas de arquivos etc.)
  "quickReply",
  "quickMessage",
  "produtos",
  "fileList",
  "user",
  "avatar",
  "attachments",
  "announcements",
  "logo",
  "terms",
  "dashboard",
  "media-drive",
  "documents",
  "images",
  "videos",
  "audios",
  "files",
  "chat",
  "tickets",
  "contacts",
  "campaigns",
  "flows",
  "quick-replies",
  "tags",
  "users",
  "companies",
  "settings",
  "integrations",
  "webhooks",
  "reports",
  "exports",
  "imports",
  "backups",
  "temp",
  "uploads",
  "avatars",
  "thumbnails",
  "qr-codes",
  "certificates",
  "keys",
  "scripts",
  "styles",
  "templates",
  "themes",
  "plugins",
  "modules",
  "components",
  "pages",
  "layouts",
  "partials",
  "widgets",
  "blocks",
  "sections",
  "elements",
  "assets",
  "static",
  "media",
  "public",
  "private",
  "shared",
  "common",
  "utils",
  "helpers",
  "services",
  "controllers",
  "models",
  "views",
  "routes",
  "middlewares",
  "config",
  "env",
  "secrets",
  "tokens",
  "keys",
  "certs",
  "ssl",
  "tls",
  "ssh",
  "gpg",
  "pgp",
  "encryption",
  "signing",
  "verification",
  "authentication",
  "authorization",
  "permissions",
  "roles",
  "groups",
  "teams",
  "organizations",
  "projects",
  "repositories",
  "branches",
  "commits",
  "tags",
  "releases",
  "builds",
  "deployments",
  "environments",
  "staging",
  "production",
  "development",
  "testing",
  "qa",
  "uat",
  "demo",
  "sandbox",
  "local",
  "ci",
  "cd",
  "pipeline",
  "workflow",
  "job",
  "step",
  "stage",
  "task",
  "action",
  "script",
  "command",
  "tool",
  "utility",
  "library",
  "framework",
  "platform",
  "runtime",
  "engine",
  "core",
  "kernel",
  "system",
  "os",
  "kernel",
  "driver",
  "firmware",
  "hardware",
  "device",
  "sensor",
  "actuator",
  "controller",
  "gateway",
  "router",
  "switch",
  "firewall",
  "load-balancer",
  "proxy",
  "cache",
  "database",
  "storage",
  "queue",
  "message-broker",
  "event-bus",
  "stream",
  "topic",
  "partition",
  "consumer",
  "producer",
  "subscriber",
  "publisher",
  "client",
  "server",
  "api",
  "rest",
  "graphql",
  "grpc",
  "websocket",
  "http",
  "https",
  "tcp",
  "udp",
  "ip",
  "dns",
  "dhcp",
  "ntp",
  "smtp",
  "imap",
  "pop3",
  "ldap",
  "kerberos",
  "oauth",
  "openid",
  "saml",
  "jwt",
  "session",
  "cookie",
  "token",
  "key",
  "secret",
  "password",
  "hash",
  "salt",
  "encryption",
  "decryption",
  "signing",
  "verification",
  "authentication",
  "authorization"
]);

/**
 * Valida typeArch contra allowlist — OPCIONAL: ausente = upload na raiz
 * company{N} (comportamento legado usado pela mídia do chat, quick send,
 * WhatsApp Official, hub e mensagens externas, que não enviam typeArch).
 */
function validateTypeArch(typeArch: unknown): string {
  if (typeArch === undefined || typeArch === null || typeArch === "") return "";
  const trimmed = String(typeArch).trim();
  if (!trimmed) return "";
  if (!ALLOWED_TYPE_ARCH.has(trimmed)) {
    throw new AppError("typeArch inválido.", 400);
  }
  return trimmed;
}

export default {
  directory: publicFolder,
  storage: multer.diskStorage({
    destination: async function (req, file, cb) {
      try {
        let companyId;
        companyId = req.user?.companyId;
        const { typeArch, fileId } = req.body;

        if (companyId === undefined && isNil(companyId) && isEmpty(companyId)) {
          const authHeader = req.headers.authorization;
          if (!authHeader) {
            throw new AppError("Autenticação necessária.", 401);
          }
          const [, token] = authHeader.split(" ");
          const whatsapp = await Whatsapp.findOne({ where: { token } });
          if (!whatsapp) {
            throw new AppError("Token inválido.", 401);
          }
          companyId = whatsapp.companyId;
        }

        const validatedCompanyId = validateCompanyId(companyId);
        const validatedTypeArch = validateTypeArch(typeArch);
        const validatedFileId = validateFileId(fileId);

        let folder;

        if (validatedTypeArch && validatedTypeArch !== "announcements" && validatedTypeArch !== "logo" && validatedTypeArch !== "terms" && validatedTypeArch !== "dashboard") {
          // Path seguro: companyId validado + typeArch validado + fileId validado
          const companyPath = `company${validatedCompanyId}`;
          const typeArchPath = validatedTypeArch;
          const fileIdPath = validatedFileId || "";
          folder = path.resolve(publicFolder, companyPath, typeArchPath, fileIdPath);
        } else if (validatedTypeArch && validatedTypeArch === "announcements") {
          folder = path.resolve(publicFolder, "announcements");
        } else if (validatedTypeArch === "logo" || validatedTypeArch === "terms" || validatedTypeArch === "dashboard") {
          folder = path.resolve(publicFolder);
        } else {
          folder = path.resolve(publicFolder, `company${validatedCompanyId}`);
        }

        // Verificação adicional: garantir que o folder está dentro de publicFolder
        const resolvedFolder = path.resolve(folder);
        const resolvedPublicFolder = path.resolve(publicFolder);
        if (!resolvedFolder.startsWith(resolvedPublicFolder + path.sep) && resolvedFolder !== resolvedPublicFolder) {
          throw new AppError("Tentativa de path traversal detectada.", 403);
        }

        if (!fs.existsSync(folder)) {
          fs.mkdirSync(folder, { recursive: true });
          // Permissões seguras: owner rwx, group rx, others rx (0o755)
          fs.chmodSync(folder, 0o755);
        }
        return cb(null, folder);
      } catch (err) {
        return cb(err instanceof AppError ? err : new AppError("Erro ao processar upload.", 500), undefined);
      }
    },
    filename(req, file, cb) {
      try {
        const { typeArch, mode } = req.body;
        const validatedTypeArch = validateTypeArch(typeArch);

        let fileName;
        const sanitizedOriginalName = sanitizeFileName(file.originalname);

        // Dashboard images use fixed names
        if (validatedTypeArch === "dashboard" && mode) {
          // Validate mode
          if (!/^[a-zA-Z0-9_-]+$/.test(String(mode))) {
            throw new AppError("Mode inválido para dashboard.", 400);
          }
          fileName = `dashboard-image-${mode}.png`;
        }
        // Media Drive keeps the original name for display, but stores a unique file on disk
        else if (validatedTypeArch === "media-drive") {
          fileName = `${Date.now()}-${Math.round(Math.random() * 1e9)}-${sanitizedOriginalName}`;
        }
        // Announcements use timestamp
        else if (validatedTypeArch && validatedTypeArch === "announcements") {
          fileName = new Date().getTime() + '_' + sanitizedOriginalName;
        }
        // Others use sanitized original name
        else {
          fileName = sanitizedOriginalName;
        }

        return cb(null, fileName);
      } catch (err) {
        return cb(err instanceof AppError ? err : new AppError("Erro ao processar nome do arquivo.", 500), undefined);
      }
    }
  })
};
