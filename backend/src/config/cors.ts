import { Request, Response, NextFunction } from "express";
import { sql as publicSiteSql } from "../services/PublicSiteServices/SiteStore";
import logger from "../utils/logger";

interface CorsConfig {
  allowedOrigins: string[];
  allowCredentials: boolean;
  isProduction: boolean;
}

/**
 * Constrói a configuração CORS baseada no ambiente
 */
export function buildCorsConfig(): CorsConfig {
  const isProduction = process.env.NODE_ENV === "production";
  
  // Origens de ambiente (obrigatórias)
  const environmentOrigins = [
    process.env.FRONTEND_URL,
    process.env.FRONTEND_URL_2,
    process.env.FRONTEND_URL_3
  ].filter(Boolean) as string[];

  // Origens extras (configuráveis via env)
  const extraOrigins = 
    process.env.CORS_EXTRA_ORIGINS?.split(",")
      .map(origin => origin.trim())
      .filter(Boolean) || [];

  // Origens de desenvolvimento (APENAS em não-produção)
  const defaultDevOrigins = isProduction ? [] : [
    "http://localhost",
    "http://localhost:3000",
    "http://127.0.0.1",
    "http://127.0.0.1:3000"
  ];

  // Verificar CORS_ALLOW_ALL - APENAS em não-produção com aviso
  const allowAnyOrigin = String(process.env.CORS_ALLOW_ALL).toLowerCase() === "true";
  
  if (allowAnyOrigin) {
    if (isProduction) {
      logger.warn("⚠️  SECURITY WARNING: CORS_ALLOW_ALL=true em PRODUÇÃO! Isso permite qualquer origem. Configure FRONTEND_URL corretamente.");
    } else {
      logger.info("ℹ️  CORS_ALLOW_ALL=true (modo desenvolvimento)");
    }
  }

  // Combinar origens permitidas (sem duplicatas)
  const allowedOrigins = allowAnyOrigin
    ? undefined // undefined = reflete a origem da requisição (perigoso em prod!)
    : Array.from(
        new Set([...environmentOrigins, ...extraOrigins, ...defaultDevOrigins])
      );

  // Validar origens configuradas
  for (const origin of allowedOrigins || []) {
    try {
      const url = new URL(origin);
      if (isProduction && url.protocol !== "https:") {
        logger.warn(`⚠️  CORS: Origem HTTP em produção ignorada: ${origin}`);
      }
      if (url.username || url.password) {
        logger.warn(`⚠️  CORS: Origem com credenciais ignorada: ${origin}`);
      }
    } catch {
      logger.warn(`⚠️  CORS: Origem inválida na configuração: ${origin}`);
    }
  }

  return {
    allowedOrigins,
    allowCredentials: true,
    isProduction
  };
}

/**
 * Valida se uma origem é permitida
 * Usada para origens dinâmicas (public sites)
 */
export async function isOriginAllowed(origin: string, config: CorsConfig): Promise<boolean> {
  // Se allowAnyOrigin, permitir (já logado warning se prod)
  if (config.allowedOrigins === undefined) {
    return true;
  }

  // Verificar allowlist estática
  if (config.allowedOrigins.includes(origin)) {
    return true;
  }

  // Verificar origens dinâmicas (public sites) - APENAS HTTPS, sem porta, sem credenciais
  try {
    const u = new URL(origin);
    
    // Apenas HTTPS em produção
    if (config.isProduction && u.protocol !== "https:") {
      logger.debug(`CORS rejected: HTTP origin in production: ${origin}`);
      return false;
    }
    
    // Sem porta explícita (exceto 443/80 padrão)
    if (u.port && u.port !== "443" && u.port !== "80") {
      logger.debug(`CORS rejected: non-standard port: ${origin}`);
      return false;
    }
    
    // Sem credenciais na URL
    if (u.username || u.password) {
      logger.debug(`CORS rejected: credentials in origin: ${origin}`);
      return false;
    }
    
    // Origin deve corresponder exatamente (sem path)
    if (u.origin !== origin) {
      logger.debug(`CORS rejected: origin mismatch: ${origin}`);
      return false;
    }

    // Verificar se domínio está cadastrado como public site
    const [site] = await publicSiteSql(
      "SELECT company_id FROM public_sites WHERE domain=:domain AND active=true",
      { domain: u.hostname }
    );
    
    const allowed = Boolean(site);
    if (!allowed) {
      logger.debug(`CORS rejected: domain not registered as public site: ${u.hostname}`);
    }
    return allowed;
  } catch (err) {
    logger.debug(`CORS rejected: invalid origin format: ${origin}`, err);
    return false;
  }
}

/**
 * Middleware CORS customizado com logging
 */
export function corsMiddleware(config: CorsConfig) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    
    // Requisições sem origin (ex: curl, server-to-server) - permitir se não exigir credenciais
    if (!origin) {
      // Para APIs que usam cookies/credentials, origin é necessário
      // Mas permitimos same-origin requests sem origin header
      return next();
    }

    try {
      const allowed = await isOriginAllowed(origin, config);
      
      if (allowed) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
        // Além dos headers padrão, reflete os headers solicitados no preflight.
        // Sem isso o browser bloqueia requests que usam headers próprios (ex.:
        // X-Client-Id nas chamadas Wacalls, X-AtendZappy-DID no discador) e o
        // front recebe erro de rede sem resposta do backend.
        const requestedHeaders = req.headers["access-control-request-headers"];
        res.setHeader(
          "Access-Control-Allow-Headers",
          requestedHeaders
            ? String(requestedHeaders)
            : "Content-Type, Authorization, X-Requested-With, X-Client-Id, X-AtendZappy-DID, X-CRM-DID-ID"
        );
        const vary = res.getHeader("Vary");
        res.setHeader(
          "Vary",
          vary ? `${vary}, Origin, Access-Control-Request-Headers` : "Origin, Access-Control-Request-Headers"
        );
        res.setHeader("Access-Control-Max-Age", "600"); // 10 min: permite corrigir allowlist sem preflight preso por horas
        
        // Handle preflight
        if (req.method === "OPTIONS") {
          return res.status(204).end();
        }
        return next();
      } else {
        logger.warn(`CORS blocked: origin="${origin}" ip="${req.ip}" path="${req.path}"`);
        return res.status(403).json({ error: "Origem não permitida (CORS)." });
      }
    } catch (err) {
      logger.error("CORS middleware error:", err);
      return res.status(500).json({ error: "Erro interno de CORS." });
    }
  };
}

/**
 * Configuração CORS para rotas específicas (ex: support-widget mais restritivo)
 */
export function createRestrictiveCors(allowedOrigins: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    
    if (!origin || allowedOrigins.includes(origin)) {
      if (origin) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Credentials", "true");
      }
      return next();
    }
    
    return res.status(403).json({ error: "Origem não permitida." });
  };
}