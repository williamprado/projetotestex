import { Router, Request, Response, NextFunction } from "express";
import isAuth from "../middleware/isAuth";
import AppError from "../errors/AppError";
import * as store from "../services/CompanyMcpService/Store";
import { rpc, VERSIONS } from "../services/CompanyMcpService/Protocol";
import * as oauth from "../services/CompanyMcpService/OAuth";

const routes = Router();
const safe =
  (handler: (req: Request, res: Response) => Promise<any>) =>
  (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
// Explicitly scoped middleware: no router-wide session guard on the public MCP endpoint.
const requireAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    await store.admin(req.user.companyId, Number(req.user.id));
    next();
  } catch (err) {
    next(err);
  }
};
routes.get(
  "/company-mcp",
  isAuth,
  requireAdmin,
  safe(async (req, res) => {
    await store.rows(
      `DELETE FROM company_mcp_rate WHERE bucket IN (SELECT bucket FROM company_mcp_rate WHERE expires_at<now()-interval '1 hour' LIMIT 1000) RETURNING bucket`
    );
    await store.rows(
      `DELETE FROM company_mcp_calls WHERE id IN (SELECT id FROM company_mcp_calls WHERE company_id=:companyId AND request_key IS NULL AND created_at<now()-interval '30 days' LIMIT 1000) RETURNING id`,
      { companyId: req.user.companyId }
    );
    return res.json({
      connections: await store.list(req.user.companyId),
      scopes: store.SCOPES
    });
  })
);
routes.post(
  "/company-mcp",
  isAuth,
  requireAdmin,
  safe(async (req, res) =>
    res
      .status(201)
      .json(
        await store.create(req.user.companyId, Number(req.user.id), req.body)
      )
  )
);
routes.put(
  "/company-mcp/:id",
  isAuth,
  requireAdmin,
  safe(async (req, res) => {
    await store.change(
      req.user.companyId,
      req.params.id,
      req.body,
      Number(req.user.id)
    );
    return res.json({ saved: true });
  })
);
routes.post(
  "/company-mcp/:id/rotate",
  isAuth,
  requireAdmin,
  safe(async (req, res) =>
    res.json(
      await store.revoke(
        req.user.companyId,
        req.params.id,
        true,
        Number(req.user.id)
      )
    )
  )
);
routes.delete(
  "/company-mcp/:id/permanent",
  isAuth,
  requireAdmin,
  safe(async (req, res) =>
    res.json(await store.remove(req.user.companyId, req.params.id, Number(req.user.id)))
  )
);
routes.delete(
  "/company-mcp/:id",
  isAuth,
  requireAdmin,
  safe(async (req, res) =>
    res.json(await store.revoke(req.user.companyId, req.params.id, false))
  )
);
routes.get(
  "/company-mcp/:id/calls",
  isAuth,
  requireAdmin,
  safe(async (req, res) => {
    if (!store.validId(req.params.id))
      throw new AppError("Integração não encontrada.", 404);
    const calls = await store.rows(
      `SELECT id,tool,request_key,status,created_at,completed_at,actor_id FROM company_mcp_calls
    WHERE connection_id=:id AND company_id=:companyId ORDER BY created_at DESC LIMIT 50`,
      { id: req.params.id, companyId: req.user.companyId }
    );
    return res.json(calls);
  })
);
routes.get(
  "/company-mcp-authorizations/:id",
  isAuth,
  requireAdmin,
  safe(async (req, res) =>
    res.json(await oauth.pending(req.user.companyId, req.params.id))
  )
);
routes.post(
  "/company-mcp-authorizations/:id",
  isAuth,
  requireAdmin,
  safe(async (req, res) =>
    res.json({
      redirect: await oauth.decide(
        req.user.companyId,
        Number(req.user.id),
        req.params.id,
        req.body.approve
      )
    })
  )
);
routes.get(
  "/company-mcp/:id/clients",
  isAuth,
  requireAdmin,
  safe(async (req, res) =>
    res.json(
      await store.rows(
        `SELECT cl.id,cl.name,cl.redirects FROM company_mcp_clients cl
  JOIN company_mcp_connections c ON c.id=cl.connection_id WHERE c.company_id=:companyId AND c.id=:id ORDER BY cl.created_at DESC LIMIT 50`,
        {
          companyId: req.user.companyId,
          id: store.validId(req.params.id) ? req.params.id : store.uuid()
        }
      )
    )
  )
);
routes.delete(
  "/company-mcp/:id/clients/:clientId",
  isAuth,
  requireAdmin,
  safe(async (req, res) => {
    if (!store.validId(req.params.id) || !store.validId(req.params.clientId))
      throw new AppError("Cliente inválido.");
    await store.rows(
      `DELETE FROM company_mcp_clients WHERE id=:clientId AND connection_id IN
    (SELECT id FROM company_mcp_connections WHERE id=:id AND company_id=:companyId) RETURNING id`,
      {
        id: req.params.id,
        clientId: req.params.clientId,
        companyId: req.user.companyId
      }
    );
    return res.json({ revoked: true });
  })
);
const publicOAuth =
  (handler: (req: Request, res: Response) => Promise<any>) =>
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      await store.rate(`oauth-ip:${store.hash(req.ip || "unknown")}`, 300);
      if (store.validId(req.params.id))
        await store.rate(`oauth-connection:${req.params.id}`, 120);
      return await handler(req, res);
    } catch (err) {
      const status = err instanceof AppError ? err.statusCode : 503;
      if (status === 429) res.setHeader("Retry-After", "60");
      return res.status(status).json({
        error:
          status === 503
            ? "temporarily_unavailable"
            : err instanceof AppError && /^[a-z_]+$/.test(err.message)
            ? err.message
            : "invalid_request"
      });
    }
  };
routes.get(
  "/.well-known/oauth-protected-resource/mcp/:id",
  publicOAuth(async (req, res) => {
    const c = await oauth.connection(req.params.id);
    return res.json({
      resource: oauth.resource(c.id),
      authorization_servers: [oauth.issuer(c.id)],
      scopes_supported: c.scopes,
      bearer_methods_supported: ["header"]
    });
  })
);
routes.get(
  [
    "/.well-known/oauth-authorization-server/mcp/:id/oauth",
    "/mcp/:id/oauth/.well-known/oauth-authorization-server"
  ],
  publicOAuth(async (req, res) => {
    const c = await oauth.connection(req.params.id),
      issuer = oauth.issuer(c.id);
    return res.json({
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      registration_endpoint: `${issuer}/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      token_endpoint_auth_methods_supported: ["none"],
      code_challenge_methods_supported: ["S256"],
      scopes_supported: c.scopes,
      authorization_response_iss_parameter_supported: true
    });
  })
);
routes.post(
  "/mcp/:id/oauth/register",
  publicOAuth(async (req, res) => {
    if (store.validId(req.params.id))
      await store.rate(`oauth-registration:${req.params.id}`, 10);
    return res.status(201).json(await oauth.register(req.params.id, req.body));
  })
);
routes.get(
  "/mcp/:id/oauth/authorize",
  publicOAuth(async (req, res) =>
    res.redirect(await oauth.authorize(req.params.id, req.query))
  )
);
routes.post(
  "/mcp/:id/oauth/token",
  publicOAuth(async (req, res) => {
    if (!req.is("application/x-www-form-urlencoded"))
      throw new AppError("invalid_request");
    return res.json(await oauth.token(req.params.id, req.body));
  })
);
routes.all("/mcp/:id", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    // Do not put all companies behind one proxy into a shared successful-call quota.
    if (!req.get("authorization"))
      await store.rate(`ip:${store.hash(req.ip || "unknown")}`, 120);
    const connection = await store.authenticate(
      req.params.id,
      req.get("authorization")
    );
    const origin = req.get("origin");
    if (origin && !connection.origins.includes(origin))
      throw new AppError(
        "Origem não autorizada para esta integração MCP.",
        403
      );
    await store.rate(`connection:${connection.id}`, 120);
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res
        .status(405)
        .json({ error: "Use POST. Este servidor não mantém um stream SSE." });
    }
    if (!req.is("application/json"))
      return res.status(415).json({ error: "Use application/json." });
    const accept = req.get("accept") || "";
    if (
      !accept.includes("application/json") ||
      !accept.includes("text/event-stream")
    )
      return res.status(406).json({
        error: "Accept deve incluir application/json e text/event-stream."
      });
    const version = req.get("mcp-protocol-version");
    if (version && !VERSIONS.includes(version))
      return res.status(400).json({ error: "Versão MCP não suportada." });
    const result = await rpc(connection, req.body);
    return result === null ? res.status(202).end() : res.json(result);
  } catch (err) {
    if (
      err instanceof AppError &&
      err.statusCode === 401 &&
      req.get("authorization")
    ) {
      try {
        await store.rate(`failed-auth:${store.hash(req.ip || "unknown")}`, 120);
      } catch (rateError) {
        err = rateError;
      }
    }
    const status = err instanceof AppError ? err.statusCode : 503;
    if (status === 401 && store.validId(req.params.id)) {
      try {
        res.setHeader(
          "WWW-Authenticate",
          `Bearer resource_metadata="${oauth.base()}/.well-known/oauth-protected-resource/mcp/${
            req.params.id
          }"`
        );
      } catch {
        res.setHeader("WWW-Authenticate", 'Bearer realm="WA Painel MCP"');
      }
    }
    if (status === 429) res.setHeader("Retry-After", "60");
    return res.status(status).json({
      error: err instanceof AppError ? err.message : "Serviço MCP indisponível."
    });
  }
});
export default routes;
