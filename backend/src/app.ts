import "./bootstrap";
import "reflect-metadata";
import "express-async-errors";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import compression from "compression";
import * as Sentry from "@sentry/node";
import { config as dotenvConfig } from "dotenv";
import bodyParser from 'body-parser';
import { mcpCors } from "./services/CompanyMcpService/Store";
import { buildCorsConfig, corsMiddleware } from "./config/cors";
import { helmetMiddleware, apiSecurityHeaders } from "./config/helmet";
import {
  globalRateLimiter,
  authRateLimiter,
  passwordResetRateLimiter,
  webhookRateLimiter,
  supportWidgetRateLimiter
} from "./config/rateLimit";

import "./database";
import uploadConfig from "./config/upload";
import { ValidationError, DatabaseError, ForeignKeyConstraintError } from "sequelize";
import AppError from "./errors/AppError";
import routes from "./routes";
import logger from "./utils/logger";
import loggerContextMiddleware from "./middleware/loggerContextMiddleware";
import CreateBackendErrorService from "./services/BackendErrorServices/CreateBackendErrorService";
import performanceMiddleware from "./middleware/performanceMiddleware";
import { initProcessMetricsJob } from "./libs/processMetricsJob";
import { messageQueue, sendScheduledMessages } from "./queues";
import BullQueue from "./libs/queue"
import BullBoard from 'bull-board';
import basicAuth from 'basic-auth';
import { sql as publicSiteSql } from "./services/PublicSiteServices/SiteStore";

// Função de middleware para autenticação básica
export const isBullAuth = (req, res, next) => {
  const user = basicAuth(req);

  if (!user || user.name !== process.env.BULL_USER || user.pass !== process.env.BULL_PASS) {
    res.set('WWW-Authenticate', 'Basic realm="example"');
    return res.status(401).send('Authentication required.');
  }
  next();
};

// Carregar variáveis de ambiente
dotenvConfig();

// Inicializar Sentry
Sentry.init({ dsn: process.env.SENTRY_DSN });

const app = express();
// Cadeia real: Cloudflare → Traefik → backend (2 hops). Sem trust proxy,
// req.ip = IP do proxy e os rate limits por IP viram um balde único para
// TODOS os clientes (Cloudflare: 1 edge IP compartilhado => 429 em massa).
// Com 2, req.ip = último IP não-confiável = IP real do cliente; valores
// XFF forjados pelo cliente são descartados (ficam à esquerda da cadeia).
app.set("trust proxy", 2);
const captureRawBody = (req: any, _res: any, buf: Buffer): void => {
  if (buf?.length) {
    req.rawBody = buf.toString("utf8");
  }
};

// Configuração de filas
app.set("queues", {
  messageQueue,
  sendScheduledMessages
});

// Configuração do BullBoard
if (String(process.env.BULL_BOARD).toLocaleLowerCase() === 'true' && process.env.REDIS_URI_ACK !== '') {
  BullBoard.setQueues(BullQueue.queues.map(queue => queue && queue.bull));
  app.use('/admin/queues', isBullAuth, BullBoard.UI);
}


app.use(loggerContextMiddleware);
app.use(performanceMiddleware);
app.use(compression()); // Compressão HTTP

// Monkey-patch console para usar o logger estruturado
console.log = (...args: any[]) => (logger as any).info(...args);
console.info = (...args: any[]) => (logger as any).info(...args);
console.warn = (...args: any[]) => (logger as any).warn(...args);
console.error = (...args: any[]) => (logger as any).error(...args);

app.use("/public-site/submissions", bodyParser.json({ limit: "32kb" }));
app.use(["/mcp", "/company-mcp", "/company-mcp-authorizations"], bodyParser.json({ limit: "32kb" }));
app.use("/mcp", bodyParser.urlencoded({ limit: "8kb", extended: false, parameterLimit: 20 }));
app.use("/mcp", mcpCors);
// Do not send malformed OAuth bodies or MCP credentials to the general error logger.
app.use(["/mcp", "/company-mcp", "/company-mcp-authorizations"], (err: any, _req: Request, res: Response, next: NextFunction) => {
  if (!err) { next(); return; }
  res.status(err.type === "entity.too.large" ? 413 : 400).json({ error: "Corpo MCP inválido ou acima do limite." });
});
// Public support requests never need the large upload budget used by the inbox.
app.use("/support-widget", bodyParser.json({ limit: "32kb" }));
app.use("/support-widget", (err: any, _req: Request, res: Response, next: NextFunction) => {
  if (!err) { next(); return; }
  res.status(err.type === "entity.too.large" ? 413 : 400).json({ error: "Mensagem de suporte inválida ou acima do limite." });
});
app.use(bodyParser.json({ limit: '50mb', verify: captureRawBody })); // Limite de 50MB para segurança
app.use(bodyParser.urlencoded({ limit: '50mb', extended: true }));

// ==================== CORS HARDENED ====================
const corsConfig = buildCorsConfig();
app.use(corsMiddleware(corsConfig));
// ==================== FIM CORS ====================

app.use(cookieParser());
app.use(express.json({ limit: '50mb', verify: captureRawBody }));
app.use(Sentry.Handlers.requestHandler());

// ==================== SECURITY HEADERS (Helmet) ====================
app.use(helmetMiddleware);
// Headers adicionais para APIs
app.use("/api", apiSecurityHeaders);
// ==================== FIM SECURITY HEADERS ====================

// Arquivos públicos com cache curto (1 hora) para evitar cache excessivo
app.use("/public", express.static(uploadConfig.directory, {
  maxAge: '1h',
  etag: true,
  lastModified: true,
  setHeaders: (res, path) => {
    // Arquivos de mídia podem ter cache mais longo
    if (path.endsWith('.jpg') || path.endsWith('.jpeg') || path.endsWith('.png') || path.endsWith('.gif') || path.endsWith('.webp')) {
      res.setHeader('Cache-Control', 'public, max-age=86400'); // 1 dia para imagens
    } else {
      res.setHeader('Cache-Control', 'public, max-age=3600'); // 1 hora para outros
    }
  }
}));

// Middleware para evitar cache nas respostas da API
app.use((req: Request, res: Response, next: NextFunction) => {
  // Não cachear respostas da API
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
  next();
});

// ==================== RATE LIMITING ====================
// Global rate limit (aplicado a todas as rotas)
app.use(globalRateLimiter);

// Rate limit específico para rotas de autenticação (paths reais das rotas)
app.use("/auth/login", authRateLimiter);
app.use("/auth/signup", authRateLimiter);
app.use("/forgetpassword", passwordResetRateLimiter);
app.use("/resetpasswords", passwordResetRateLimiter);

// Rate limit para webhooks externos
app.use("/webhook", webhookRateLimiter);
app.use("/webhooks", webhookRateLimiter);

// Rate limit para support-widget (público, por visitante)
app.use("/support-widget", supportWidgetRateLimiter);
// ==================== FIM RATE LIMITING ====================

// Rotas
app.use(routes);

// Manipulador de erros do Sentry
app.use(Sentry.Handlers.errorHandler());

// Middleware de tratamento de erros
app.use(async (err: Error, req: Request, res: Response, _: NextFunction) => {
  // Verificar se headers já foram enviados
  if (res.headersSent) {
    return;
  }

  const statusCode = err instanceof AppError ? err.statusCode : 500;
  const isDatabaseFailure = err instanceof DatabaseError || err instanceof ValidationError || err instanceof ForeignKeyConstraintError;
  const message = isDatabaseFailure ? "Database request failed" : (err.message || "Internal server error");
  const safeDatabaseLog = (error: any) => ({
    name: error?.name || "DatabaseError",
    code: error?.parent?.code,
    column: error?.parent?.column,
    constraint: error?.parent?.constraint,
    route: req.path,
    method: req.method,
    companyId: (req as any).user?.companyId
  });

  // Registrar erro no banco de dados de forma assíncrona (não bloqueia resposta)
  CreateBackendErrorService({
    message,
    stack: isDatabaseFailure ? undefined : err.stack,
    route: req.path,
    method: req.method,
    statusCode,
    userId: (req as any).user?.id,
    companyId: (req as any).user?.companyId
  }).catch(e => logger.error("Falha ao salvar erro backend:", e));

  const formatFieldName = (field?: string) => {
    if (!field) return "campo obrigatório";
    return field
      .replace(/_/g, " ")
      .replace(/\b\w/g, match => match.toUpperCase());
  };

  if (err instanceof ValidationError) {
    const messages = err.errors.map(error => error.message || `Campo '${error.path}' inválido.`);
    logger.warn(safeDatabaseLog(err));
    return res.status(400).json({ error: messages[0], errors: messages });
  }

  if (err instanceof ForeignKeyConstraintError) {
    logger.warn(safeDatabaseLog(err));
    return res.status(400).json({
      error: "Alguma informação relacionada não foi encontrada ou é inválida. Verifique os dados enviados."
    });
  }

  if (err instanceof DatabaseError) {
    const pgCode = (err.parent as any)?.code;
    const column = (err.parent as any)?.column;

    if (pgCode === "23502") {
      logger.warn(safeDatabaseLog(err));
      return res.status(400).json({
        error: `O campo '${formatFieldName(column)}' é obrigatório.`
      });
    }

    if (pgCode === "23505") {
      logger.warn(safeDatabaseLog(err));
      return res.status(400).json({
        error: "Já existe um registro com essas informações. Ajuste os dados e tente novamente."
      });
    }
  }

  if (err instanceof AppError) {
    logger.warn(err);
    return res.status(err.statusCode).json({ error: err.message });
  }

  // Erros de HTTP (axios) carregam config/headers com credenciais — logar
  // somente metadados seguros (nunca headers) e devolver o detalhe do provedor.
  const axiosConfig = (err as any)?.config;
  if (axiosConfig) {
    const axiosErr = err as any;
    const data = axiosErr.response?.data;
    // Guard: corpo pode ser binário/circular (mídia) — nunca stringify às cegas.
    const providerDetail = typeof data === "string"
      ? data.slice(0, 300)
      : data?.error?.message || data?.detail?.message
        || (data && typeof data === "object" && !Buffer.isBuffer(data)
          ? (() => { try { return JSON.stringify(data).slice(0, 300); } catch { return axiosErr.message; } })()
          : axiosErr.message);
    logger.error({
      name: axiosErr.name,
      message: axiosErr.message,
      url: axiosConfig.url,
      method: axiosConfig.method,
      status: axiosErr.response?.status,
      providerDetail
    });
    return res.status(502).json({
      error: `Falha em serviço externo (${axiosErr.response?.status || "sem status"}): ${String(providerDetail || axiosErr.message)}`.slice(0, 400)
    });
  }

  logger.error(err);
  return res.status(500).json({ error: "Internal server error" });
});

initProcessMetricsJob();

export default app;
