import { createHash } from "crypto";
import sequelize from "../../database";
import AppError from "../../errors/AppError";
import {
  rows,
  uuid,
  validId,
  hash,
  secret,
  admin,
  checkGlobalGrant,
  Connection
} from "./Store";

export function base(): string {
  const url = new URL(
    process.env.MCP_PUBLIC_BASE_URL || process.env.BACKEND_URL || ""
  );
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new AppError(
      "Configure BACKEND_URL ou MCP_PUBLIC_BASE_URL com a URL HTTPS pública da API.",
      503
    );
  return url.href.replace(/\/$/, "");
}
export const resource = (id: string): string => `${base()}/mcp/${id}`;
export const issuer = (id: string): string => `${resource(id)}/oauth`;
export async function connection(id: string): Promise<Connection> {
  if (!validId(id)) throw new AppError("Integração não encontrada.", 404);
  const [c] = await rows<Connection>(
    `SELECT * FROM company_mcp_connections WHERE id=:id AND active`,
    { id }
  );
  if (!c) throw new AppError("Integração não encontrada.", 404);
  await admin(c.company_id, c.actor_id);
  return c;
}
export function redirect(value: any): string {
  try {
    const u = new URL(value);
    if (
      typeof value !== "string" ||
      value.length > 2048 ||
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.hash
    )
      throw new Error();
    return value;
  } catch {
    throw new AppError(
      "redirect_uri deve ser HTTPS, sem fragmentos ou credenciais."
    );
  }
}
export async function register(id: string, input: any): Promise<any> {
  const c = await connection(id);
  if (
    !input ||
    !Array.isArray(input.redirect_uris) ||
    input.redirect_uris.length < 1 ||
    input.redirect_uris.length > 5 ||
    (input.token_endpoint_auth_method &&
      input.token_endpoint_auth_method !== "none") ||
    (input.grant_types &&
      (!Array.isArray(input.grant_types) ||
        input.grant_types.some(
          (v: any) => !["authorization_code", "refresh_token"].includes(v)
        ))) ||
    (input.response_types &&
      JSON.stringify(input.response_types) !== '["code"]')
  )
    throw new AppError("Registro OAuth inválido.");
  const redirects = [...new Set(input.redirect_uris.map(redirect))];
  for (const value of redirects) {
    const url = new URL(value as string);
    const chatgpt =
      url.origin === "https://chatgpt.com" &&
      (url.pathname === "/connector_platform_oauth_redirect" ||
        /^\/connector\/oauth\/[A-Za-z0-9_-]+$/.test(url.pathname));
    if (!chatgpt && !c.origins.includes(url.origin))
      throw new AppError(
        "Origem OAuth não autorizada. Cadastre a origem no painel MCP."
      );
  }
  const name =
    typeof input.client_name === "string"
      ? input.client_name.trim().slice(0, 100)
      : "Cliente MCP";
  return sequelize.transaction(async transaction => {
    await rows(
      `SELECT id FROM company_mcp_connections WHERE id=:id FOR UPDATE`,
      { id },
      transaction
    );
    const [{ count }] = await rows(
      `SELECT count(*) FROM company_mcp_clients WHERE connection_id=:id`,
      { id },
      transaction
    );
    if (Number(count) >= 50)
      throw new AppError(
        "Limite de clientes OAuth desta integração atingido.",
        429
      );
    const clientId = uuid();
    await rows(
      `INSERT INTO company_mcp_clients(id,connection_id,name,redirects) VALUES(:clientId,:id,:name,CAST(:redirects AS jsonb)) RETURNING id`,
      {
        clientId,
        id,
        name: name || "Cliente MCP",
        redirects: JSON.stringify(redirects)
      },
      transaction
    );
    return {
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      redirect_uris: redirects,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"]
    };
  });
}
export async function authorize(id: string, input: any): Promise<string> {
  const c = await connection(id);
  if (
    input.response_type !== "code" ||
    input.resource !== resource(id) ||
    input.code_challenge_method !== "S256" ||
    typeof input.code_challenge !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(input.code_challenge) ||
    !validId(input.client_id) ||
    (input.state !== undefined &&
      (typeof input.state !== "string" || input.state.length > 1000))
  )
    throw new AppError("Solicitação OAuth inválida.");
  const [client] = await rows(
    `SELECT * FROM company_mcp_clients WHERE id=:clientId AND connection_id=:id`,
    { clientId: input.client_id, id }
  );
  if (!client || !client.redirects.includes(input.redirect_uri))
    throw new AppError("Cliente ou redirect_uri inválido.");
  const scopes =
    input.scope === undefined
      ? c.scopes
      : typeof input.scope === "string"
      ? [...new Set<string>(input.scope.split(" ").filter(Boolean))]
      : [];
  if (!scopes.length || scopes.some(s => !c.scopes.includes(s)))
    throw new AppError("Escopo não autorizado nesta integração.");
  const frontend = new URL(process.env.FRONTEND_URL || "");
  if (frontend.protocol !== "https:")
    throw new AppError("FRONTEND_URL deve ser HTTPS para OAuth.", 503);
  const pending = uuid();
  await sequelize.transaction(async transaction => {
    await rows(
      `SELECT id FROM company_mcp_connections WHERE id=:id FOR UPDATE`,
      { id },
      transaction
    );
    await rows(
      `DELETE FROM company_mcp_authorizations WHERE id IN (SELECT id FROM company_mcp_authorizations
      WHERE connection_id=:id AND expires_at<now() LIMIT 1000) RETURNING id`,
      { id },
      transaction
    );
    const [{ count }] = await rows(
      `SELECT count(*) FROM company_mcp_authorizations WHERE connection_id=:id AND NOT decided AND expires_at>now()`,
      { id },
      transaction
    );
    if (Number(count) >= 50)
      throw new AppError(
        "Limite de solicitações OAuth pendentes atingido.",
        429
      );
    await rows(
      `INSERT INTO company_mcp_authorizations(id,connection_id,client_id,redirect_uri,state,challenge,scopes,expires_at)
      VALUES(:pending,:id,:clientId,:redirectUri,:state,:challenge,CAST(:scopes AS jsonb),now()+interval '10 minutes') RETURNING id`,
      {
        pending,
        id,
        clientId: input.client_id,
        redirectUri: input.redirect_uri,
        state: input.state || "",
        challenge: input.code_challenge,
        scopes: JSON.stringify(scopes)
      },
      transaction
    );
  });
  return `${frontend.origin}/mcp/authorize?request=${pending}`;
}
export async function pending(companyId: number, id: string): Promise<any> {
  if (!validId(id)) throw new AppError("Autorização não encontrada.", 404);
  const [request] = await rows(
    `SELECT a.id,a.scopes,a.redirect_uri,c.name,c.company_id,cl.name AS client_name
    FROM company_mcp_authorizations a JOIN company_mcp_connections c ON c.id=a.connection_id
    JOIN company_mcp_clients cl ON cl.id=a.client_id WHERE a.id=:id AND c.company_id=:companyId
    AND c.active AND NOT a.decided AND a.expires_at>now()`,
    { id, companyId }
  );
  if (!request)
    throw new AppError("Autorização expirada ou de outra empresa.", 404);
  return request;
}
export async function decide(
  companyId: number,
  actorId: number,
  id: string,
  approve: boolean
): Promise<string> {
  await admin(companyId, actorId);
  if (!validId(id) || typeof approve !== "boolean")
    throw new AppError("Autorização inválida.");
  return sequelize.transaction(async transaction => {
    const [a] = await rows(
      `SELECT a.*,c.scopes AS allowed_scopes FROM company_mcp_authorizations a
      JOIN company_mcp_connections c ON c.id=a.connection_id WHERE a.id=:id AND c.company_id=:companyId
      AND c.active AND NOT a.decided AND a.expires_at>now() FOR UPDATE OF a,c`,
      { id, companyId },
      transaction
    );
    if (!a)
      throw new AppError("Autorização expirada ou de outra empresa.", 404);
    if (approve) await checkGlobalGrant(companyId, actorId, a.scopes);
    if (a.scopes.some((s: string) => !a.allowed_scopes.includes(s)))
      throw new AppError("Permissões alteradas. Reinicie a conexão.", 409);
    const code = secret();
    await rows(
      `UPDATE company_mcp_authorizations SET decided=true,actor_id=:actorId,code_hash=:digest,expires_at=now()+interval '2 minutes'
      WHERE id=:id RETURNING id`,
      { id, actorId, digest: approve ? hash(code) : null },
      transaction
    );
    const u = new URL(a.redirect_uri);
    u.searchParams.set("state", a.state);
    u.searchParams.set("iss", issuer(a.connection_id));
    u.searchParams.set(
      approve ? "code" : "error",
      approve ? code : "access_denied"
    );
    return u.href;
  });
}
export async function token(id: string, input: any): Promise<any> {
  const c = await connection(id);
  if (!input || input.resource !== resource(id) || !validId(input.client_id))
    throw new AppError("invalid_request");
  return sequelize.transaction(async transaction => {
    const [current] = await rows<Connection>(
      `SELECT * FROM company_mcp_connections WHERE id=:id AND active FOR UPDATE`,
      { id },
      transaction
    );
    if (!current) throw new AppError("invalid_grant");
    let actorId: number, scopes: string[], tokenId: string;
    if (input.grant_type === "authorization_code") {
      if (
        typeof input.code !== "string" ||
        !/^[A-Za-z0-9_-]{43}$/.test(input.code) ||
        typeof input.code_verifier !== "string" ||
        !/^[A-Za-z0-9._~-]{43,128}$/.test(input.code_verifier)
      )
        throw new AppError("invalid_grant");
      const [a] = await rows(
        `SELECT * FROM company_mcp_authorizations WHERE connection_id=:id AND client_id=:clientId
        AND code_hash=:digest AND decided AND NOT consumed AND expires_at>now() FOR UPDATE`,
        { id, clientId: input.client_id, digest: hash(input.code) },
        transaction
      );
      const challenge = createHash("sha256")
        .update(input.code_verifier)
        .digest("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=/g, "");
      if (
        !a ||
        a.redirect_uri !== input.redirect_uri ||
        a.challenge !== challenge
      )
        throw new AppError("invalid_grant");
      actorId = a.actor_id;
      scopes = a.scopes;
      tokenId = uuid();
      await rows(
        `UPDATE company_mcp_authorizations SET consumed=true WHERE id=:requestId RETURNING id`,
        { requestId: a.id },
        transaction
      );
    } else if (input.grant_type === "refresh_token") {
      if (
        typeof input.refresh_token !== "string" ||
        !/^wamrefresh_[A-Za-z0-9_-]{43}$/.test(input.refresh_token)
      )
        throw new AppError("invalid_grant");
      const [t] = await rows(
        `SELECT * FROM company_mcp_tokens WHERE connection_id=:id AND client_id=:clientId
        AND refresh_hash=:digest AND NOT revoked AND refresh_expires_at>now() FOR UPDATE`,
        { id, clientId: input.client_id, digest: hash(input.refresh_token) },
        transaction
      );
      if (!t) throw new AppError("invalid_grant");
      actorId = t.actor_id;
      scopes = t.scopes;
      tokenId = t.id;
    } else throw new AppError("unsupported_grant_type");
    await admin(c.company_id, actorId);
    await checkGlobalGrant(c.company_id, actorId, scopes);
    scopes = scopes.filter(s => current.scopes.includes(s));
    if (!scopes.length) throw new AppError("invalid_scope");
    const accessToken = `wamcp_${secret()}`,
      refreshToken = `wamrefresh_${secret()}`;
    await rows(
      `INSERT INTO company_mcp_tokens(id,connection_id,token_hash,expires_at,actor_id,scopes,client_id,refresh_hash,refresh_expires_at)
      VALUES(:tokenId,:id,:digest,now()+interval '1 hour',:actorId,CAST(:scopes AS jsonb),:clientId,:refreshDigest,now()+interval '30 days')
      ON CONFLICT(id) DO UPDATE SET token_hash=EXCLUDED.token_hash,expires_at=EXCLUDED.expires_at,refresh_hash=EXCLUDED.refresh_hash,
      refresh_expires_at=EXCLUDED.refresh_expires_at,scopes=EXCLUDED.scopes RETURNING id`,
      {
        tokenId,
        id,
        digest: hash(accessToken),
        actorId,
        scopes: JSON.stringify(scopes),
        clientId: input.client_id,
        refreshDigest: hash(refreshToken)
      },
      transaction
    );
    return {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: 3600,
      refresh_token: refreshToken,
      scope: scopes.join(" ")
    };
  });
}
