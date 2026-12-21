import { Request, Response, NextFunction } from "express";
import helmet from "helmet";

// Type augmentation para cspNonce
declare global {
  namespace Express {
    interface Request {
      cspNonce?: string;
    }
    interface Response {
      locals: {
        cspNonce?: string;
        [key: string]: any;
      };
    }
  }
}

/**
 * Configuração de Security Headers com Helmet.js
 * 
 * Headers configurados:
 * - Content-Security-Policy (CSP) - previne XSS, injection
 * - Strict-Transport-Security (HSTS) - força HTTPS
 * - X-Frame-Options - previne clickjacking
 * - X-Content-Type-Options - previne MIME sniffing
 * - Referrer-Policy - controla Referer header
 * - Permissions-Policy - controla features do navegador
 * - Cross-Origin-Embedder-Policy / Opener-Policy - isolamento
 * - X-DNS-Prefetch-Control - controla DNS prefetch
 * - X-Download-Options - previne download executável no IE
 * - X-Permitted-Cross-Domain-Policies - Flash/PDF policies
 */

const isProduction = process.env.NODE_ENV === "production";

/**
 * Gera nonce aleatório para CSP inline scripts/styles
 */
export function generateNonce(): string {
  const buffer = Buffer.alloc(16);
  for (let i = 0; i < 16; i++) {
    buffer[i] = Math.floor(Math.random() * 256);
  }
  return buffer.toString("base64");
}

/**
 * Middleware para adicionar nonce ao request (para uso em CSP)
 */
export function nonceMiddleware(req: Request, res: Response, next: NextFunction) {
  const nonce = generateNonce();
  req.cspNonce = nonce;
  res.locals.cspNonce = nonce;
  next();
}

/**
 * Configuração CSP base
 */
function buildCspDirectives(nonce: string) {
  const baseDirectives = {
    defaultSrc: ["'self'"],
    baseUri: ["'self'"],
    fontSrc: ["'self'", "https:", "data:"],
    formAction: ["'self'"],
    frameAncestors: ["'self'", "https:"], // sites de clientes podem embutir páginas/mídia do backend
    imgSrc: ["'self'", "https:", "data:", "blob:"],
    objectSrc: ["'none'"],
    scriptSrc: ["'self'", `'nonce-${nonce}'`],
    scriptSrcAttr: ["'none'"], // Bloqueia onclick=, etc.
    styleSrc: ["'self'", `'nonce-${nonce}'`, "https:"],
    styleSrcAttr: ["'none'"], // Bloqueia style= inline
    connectSrc: ["'self'", "https:", "wss:"],
    mediaSrc: ["'self'", "https:", "blob:"],
    workerSrc: ["'self'", "blob:"],
    manifestSrc: ["'self'"],
    prefetchSrc: ["'none'"],
    navigateTo: ["'self'"],
    upgradeInsecureRequests: isProduction ? [] : null,
    blockAllMixedContent: isProduction ? [] : null,
  };

  // Remover diretivas null
  Object.keys(baseDirectives).forEach(key => {
    if (baseDirectives[key] === null) {
      delete baseDirectives[key];
    }
  });

  return baseDirectives;
}

/**
 * Helmet middleware configurado
 */
export function helmetMiddleware(req: Request, res: Response, next: NextFunction) {
  const nonce = generateNonce();
  req.cspNonce = nonce;
  res.locals.cspNonce = nonce;

  const cspDirectives = buildCspDirectives(nonce);

  // Configurar helmet com CSP dinâmico
  const helmetConfig = helmet({
    // Content Security Policy
    contentSecurityPolicy: {
      directives: cspDirectives,
      reportOnly: false // true para apenas reportar sem bloquear (útil para testar)
    },

    // Strict Transport Security (HSTS)
    // Apenas em produção com HTTPS
    strictTransportSecurity: isProduction ? {
      maxAge: 31536000, // 1 ano
      includeSubDomains: true,
      preload: true
    } : false,

    // X-Frame-Options (legado): SAMEORIGIN preserva embeds legítimos (widget em
    // sites de clientes, sites públicos) sem abrir para http:/data:.
    frameguard: { action: "sameorigin" },

    // X-Content-Type-Options: nosniff
    noSniff: true,

    // Referrer Policy
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },

    // X-DNS-Prefetch-Control
    dnsPrefetchControl: { allow: false },

    // X-Download-Options (IE)
    ieNoOpen: true,

    // X-Permitted-Cross-Domain-Policies
    permittedCrossDomainPolicies: { permittedPolicies: "none" },

    // Cross-Origin-Embedder-Policy (COEP): desativado — require-corp exigiria
    // CORP em TODOS os subrecursos embutidos e quebraria mídia do backend
    // carregada por sites de clientes.
    crossOriginEmbedderPolicy: false,

    // Cross-Origin-Opener-Policy (COOP)
    crossOriginOpenerPolicy: { policy: "same-origin" },

    // Cross-Origin-Resource-Policy (CORP): cross-origin permite que imagens/
    // mídia de /public sejam embutidas nos sites dos clientes (sites públicos,
    // widget). "same-origin" bloqueava esses embeds no navegador.
    crossOriginResourcePolicy: { policy: "cross-origin" },

    // Origin-Agent-Cluster
    originAgentCluster: true,

    // X-Powered-By removido
    hidePoweredBy: true
  });

  return helmetConfig(req, res, next);
}

/**
 * Middleware adicional para headers específicos de API
 */
export function apiSecurityHeaders(req: Request, res: Response, next: NextFunction) {
  // Remover headers que vazam informação
  res.removeHeader("X-Powered-By");
  res.removeHeader("Server");
  
  // Cache control para APIs
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  
  next();
}

/**
 * Middleware para CSP report endpoint (opcional)
 */
export function cspReportHandler(req: Request, res: Response) {
  if (req.body) {
    console.warn("CSP Violation:", JSON.stringify(req.body, null, 2));
  }
  res.status(204).end();
}