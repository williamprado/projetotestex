import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import slowDown from "express-slow-down";
import { Request, Response } from "express";
import logger from "../utils/logger";

/**
 * Configuração de Rate Limiting
 *
 * Camadas:
 * 1. Global por IP — proteção DoS com folga para uso real do painel
 * 2. Auth (login/register) — proteção brute force
 * 3. Password reset — mais restritivo
 * 4. Webhooks externos — proteção contra flood, com folga para bursts
 *    de provedores (ex.: WhatsApp Cloud API em rajadas)
 *
 * Notas de correção (build v1.9.1099 não subia):
 * - keyGenerator customizado deve usar o helper ipKeyGenerator para IPv6
 *   (express-rate-limit valida no boot e derruba o processo caso contrário).
 * - Limites calibrados para escritórios atrás de NAT (vários atendentes
 *   compartilhando o mesmo IP): global 1500/15min, auth 30/15min.
 * - apiRateLimiter/apiSlowDown removidos: rodavam antes do isAuth e nunca
 *   eram aplicados (req.user sempre undefined — código morto).
 * - globalSlowDown removido: delay progressivo desde 50 req degradava o
 *   atendimento real sem bloquear ataque algum além do limite global.
 * - trust proxy configurado no app (app.set("trust proxy", 2)); a chave
 *   real dos buckets vem de CF-Connecting-IP (ver clientIpKeyGenerator).
 */

const rateLimitHandler = (req: Request, res: Response) => {
  // Log do 429 (o handler responde direto, sem passar pelo error middleware —
  // sem este log, bloqueios ficam invisíveis nos logs e são de difícil diagnóstico).
  (logger as any).warn({ path: req.originalUrl, ip: req.ip ?? "unknown", cfIp: req.headers["cf-connecting-ip"] ?? null }, "rate limit atingido — 429");
  res.status(429).json({ error: "Muitas requisições. Tente novamente mais tarde." });
};

/**
 * Chave por IP real do cliente.
 *
 * A cadeia real é Cloudflare → Traefik → backend. O Traefik NÃO preserva o
 * X-Forwarded-For do cliente (sem forwardedHeaders.trustedIPs), então o
 * backend recebe apenas o IP do edge do Cloudflare — e trust proxy não
 * consegue recuperar o IP real a partir dele. Com trust proxy 2, req.ip
 * vira o IP do edge: varia entre requisições (CF tem dezenas de edges) e
 * continua compartilhado entre TODOS os clientes do mesmo edge => 429 em
 * massa para usuários legítimos.
 *
 * Solução: chavear por CF-Connecting-IP, que o Cloudflare sempre define com
 * o IP real do cliente (sobrescrevendo valor forjado). Fallback req.ip para
 * tráfego sem Cloudflare (chamadas internas, healthcheck). Helper
 * ipKeyGenerator obrigatório para IPv6 (validação do express-rate-limit).
 */
const clientIpKeyGenerator = (req: Request): string => {
  const cfIp = req.headers["cf-connecting-ip"];
  const ip = typeof cfIp === "string" && cfIp ? cfIp : req.ip ?? "";
  return ipKeyGenerator(ip);
};

// 1. Global: 1500 req/15min por IP real do cliente
export const globalRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1500,
  keyGenerator: clientIpKeyGenerator,
  handler: rateLimitHandler,
  standardHeaders: true,
  legacyHeaders: false,
  // /auth/login e /public-settings ficam de fora do balde global: se ele
  // encher (loop de frontend, flood em outro endpoint), o login legítimo e a
  // página de login dos visitantes não podem ser reféns. Proteção brute force
  // do login é do authRateLimiter dedicado (30/15min); public-settings tem
  // cache próprio no controller (SettingController.publicShow).
  skip: (req) =>
    req.path === "/health" ||
    req.path === "/auth/login" ||
    req.path.startsWith("/public-settings") ||
    req.path.startsWith("/webhook")
});

// 2. Auth endpoints: 30 req/15min por IP real (brute force protection)
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: clientIpKeyGenerator,
  handler: rateLimitHandler,
  standardHeaders: true,
  legacyHeaders: false
});

// 3. Password reset: 3 req/hora por IP real (mais restritivo)
export const passwordResetRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  keyGenerator: clientIpKeyGenerator,
  handler: rateLimitHandler,
  standardHeaders: true,
  legacyHeaders: false
});

// 4. Webhooks externos: 300 req/min por IP real (bursts de provedores não são perdidos)
export const webhookRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  keyGenerator: clientIpKeyGenerator,
  handler: rateLimitHandler,
  standardHeaders: true,
  legacyHeaders: false
});

// 5. Support-widget (público, por visitante do site do cliente)
export const supportWidgetRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: clientIpKeyGenerator,
  handler: rateLimitHandler,
  standardHeaders: true,
  legacyHeaders: false
});

/**
 * Slow down progressivo opcional (não montado por padrão). Mantido para uso
 * futuro com limiar alto: primeiras `delayAfter` req sem delay, depois
 * `delayMs` incremental até `maxDelayMs`.
 */
export const globalSlowDown = slowDown({
  windowMs: 15 * 60 * 1000,
  delayAfter: 1200,
  delayMs: () => 50,
  maxDelayMs: 3000,
  skip: (req) => req.path === "/health"
});

/**
 * Configuração para rotas específicas
 */
export const rateLimitConfigs = {
  "/auth/login": authRateLimiter,
  "/auth/signup": authRateLimiter,
  "/forgetpassword": passwordResetRateLimiter,
  "/resetpasswords": passwordResetRateLimiter,
  "/webhook": webhookRateLimiter,
  "/webhooks": webhookRateLimiter,
  "/support-widget": supportWidgetRateLimiter
};
