import { createHash, randomBytes } from "crypto";
import { QueryTypes, Transaction } from "sequelize";
import sequelize from "../../database";
import User from "../../models/User";
import Company from "../../models/Company";
import AppError from "../../errors/AppError";
import { Request, Response, NextFunction } from "express";

export const SCOPES = {
  "crm.read": "Consultar contatos, leads, funis e oportunidades",
  "crm.write":
    "Criar e editar leads; mover oportunidades (pode acionar automações do CRM)",
  "tasks.read": "Consultar quadros, listas e tarefas",
  "tasks.write": "Criar e concluir tarefas",
  "service.read": "Consultar tickets, conversas, histórico, equipes e canais",
  "service.write": "Atribuir atendimentos a equipes e responsáveis",
  "messages.write": "Enviar WhatsApp, e-mail e chat interno; agendar mensagens",
  "campaigns.read": "Consultar campanhas e resultados",
  "campaigns.write": "Criar campanhas de disparo e recuperação",
  "social.read": "Consultar contas sociais conectadas",
  "social.write": "Criar, publicar e agendar postagens nas redes sociais",
  "agenda.read": "Consultar agendas e compromissos",
  "agenda.write": "Criar compromissos na agenda",
  "ai.read": "Consultar agentes, memória, indicadores e configuração da IA",
  "ai.write": "Criar e editar agentes; registrar memória",
  "automation.write": "Criar automações e rotinas da empresa",
  "finance.read": "Consultar faturas e indicadores financeiros",
  "finance.write":
    "Criar faturas, cobranças e registros financeiros do administrador",
  "integrations.write": "Cadastrar servidores MCP externos no Copiloto",
  "reports.read":
    "Relatórios de conversão, produtividade e operação da empresa",
  "superadmin.read":
    "GLOBAL: consultar empresas, assinaturas, consumo e saúde (somente Superadmin)"
};
export interface Connection {
  id: string;
  company_id: number;
  actor_id: number;
  name: string;
  scopes: string[];
  origins: string[];
  active: boolean;
}
export const hash = (value: string): string =>
  createHash("sha256").update(value).digest("hex");
export const uuid = (): string => {
  const b = randomBytes(16);
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(
    16,
    20
  )}-${h.slice(20)}`;
};
export const validId = (id: unknown): boolean =>
  typeof id === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
    id
  );
export async function rows<T extends object = any>(
  sql: string,
  replacements: Record<string, any> = {},
  transaction?: Transaction
): Promise<T[]> {
  return sequelize.query<T>(sql, {
    replacements,
    transaction,
    type: QueryTypes.SELECT
  });
}
export async function admin(companyId: number, actorId: number): Promise<void> {
  const user = await User.findOne({
    where: { id: actorId, companyId },
    attributes: ["id", "profile"]
  });
  if (!user || !["admin", "super"].includes(user.profile))
    throw new AppError("Acesso reservado ao administrador desta empresa.", 403);
  const company = await Company.findOne({
    where: { id: companyId, status: true },
    attributes: ["id"]
  });
  if (!company) throw new AppError("Empresa desabilitada.", 403);
}
export async function checkGlobalGrant(
  companyId: number,
  actorId: number,
  scopes: string[]
): Promise<void> {
  if (!scopes.includes("superadmin.read")) return;
  if (!Number.isSafeInteger(actorId))
    throw new AppError("Superadmin não identificado.", 403);
  const actor = await User.findOne({
    where: { id: actorId, companyId, super: true },
    attributes: ["id"]
  });
  if (!actor)
    throw new AppError("O escopo global exige Superadmin verificado.", 403);
}
export function config(input: any): {
  name: string;
  scopes: string[];
  origins: string[];
  active: boolean;
} {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some(
      k => !["name", "scopes", "origins", "active"].includes(k)
    )
  )
    throw new AppError("Configuração MCP inválida.");
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (
    !name ||
    name.length > 100 ||
    !Array.isArray(input.scopes) ||
    input.scopes.length > Object.keys(SCOPES).length ||
    input.scopes.some(
      (s: any) =>
        typeof s !== "string" ||
        !Object.prototype.hasOwnProperty.call(SCOPES, s)
    )
  )
    throw new AppError("Nome ou permissões inválidos.");
  if (!Array.isArray(input.origins) || input.origins.length > 10)
    throw new AppError("Informe até 10 origens HTTPS.");
  const origins = input.origins.map((o: any) => {
    try {
      const u = new URL(o);
      if (
        typeof o !== "string" ||
        u.protocol !== "https:" ||
        u.username ||
        u.password ||
        u.origin !== o
      )
        throw new Error();
      return u.origin;
    } catch {
      throw new AppError(
        "Origem inválida. Use somente a origem HTTPS, sem caminho."
      );
    }
  });
  if (typeof input.active !== "boolean") throw new AppError("Estado inválido.");
  return {
    name,
    scopes: [...new Set<string>(input.scopes)],
    origins: [...new Set<string>(origins)],
    active: input.active
  };
}
export const secret = (): string =>
  randomBytes(32)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=/g, "");
export async function issueToken(
  connectionId: string,
  transaction?: Transaction,
  scopes: string[] = []
): Promise<{ token: string; expiresAt: string }> {
  const token = `wamcp_${secret()}`;
  const expiresAt = new Date(Date.now() + 90 * 86400000).toISOString();
  await rows(
    `INSERT INTO company_mcp_tokens(id, connection_id, token_hash, expires_at, scopes)
    VALUES(:id, :connectionId, :digest, :expiresAt, CAST(:scopes AS jsonb)) RETURNING id`,
    {
      id: uuid(),
      connectionId,
      digest: hash(token),
      expiresAt,
      scopes: JSON.stringify(scopes)
    },
    transaction
  );
  return { token, expiresAt };
}
export async function authenticate(
  connectionId: string,
  authorization: string | undefined
): Promise<Connection> {
  if (
    !validId(connectionId) ||
    !/^Bearer wamcp_[A-Za-z0-9_-]{43}$/.test(authorization || "")
  )
    throw new AppError("Credencial MCP inválida ou expirada.", 401);
  const [connection] = await rows<
    Connection & { token_id: string; grant_scopes: string[] | null }
  >(
    `SELECT c.*, COALESCE(t.actor_id,c.actor_id) AS actor_id,t.scopes AS grant_scopes,t.id AS token_id
    FROM company_mcp_connections c JOIN company_mcp_tokens t ON t.connection_id=c.id
    WHERE c.id=:connectionId AND c.active AND t.token_hash=:digest AND NOT t.revoked AND t.expires_at>now()`,
    { connectionId, digest: hash(authorization!.slice(7)) }
  );
  if (!connection)
    throw new AppError("Credencial MCP inválida ou expirada.", 401);
  if (connection.grant_scopes)
    connection.scopes = connection.scopes.filter(s =>
      connection.grant_scopes!.includes(s)
    );
  else
    connection.scopes = connection.scopes.filter(s => s !== "superadmin.read");
  // Removed users and changed roles invalidate their integrations immediately.
  await admin(connection.company_id, connection.actor_id);
  await checkGlobalGrant(
    connection.company_id,
    connection.actor_id,
    connection.scopes
  );
  await rows(
    `UPDATE company_mcp_tokens SET last_used_at=now() WHERE id=:id RETURNING id`,
    { id: connection.token_id }
  );
  return connection;
}
// Shared between replicas, atomic, fixed window; never keyed by a supplied bearer token.
export async function rate(bucket: string, max: number): Promise<void> {
  const [row] = await rows<{ hits: number }>(
    `INSERT INTO company_mcp_rate(bucket,hits,expires_at)
    VALUES(:bucket,1,now()+interval '1 minute') ON CONFLICT(bucket) DO UPDATE SET
    hits=CASE WHEN company_mcp_rate.expires_at<now() THEN 1 ELSE company_mcp_rate.hits+1 END,
    expires_at=CASE WHEN company_mcp_rate.expires_at<now() THEN now()+interval '1 minute' ELSE company_mcp_rate.expires_at END
    RETURNING hits`,
    { bucket }
  );
  if (row.hits > max)
    throw new AppError(
      "Limite MCP atingido. Tente novamente em um minuto.",
      429
    );
}
export async function mcpCors(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const id = req.path.slice(1),
    origin = req.get("origin");
  if (!origin || !validId(id)) {
    next();
    return;
  }
  try {
    const [c] = await rows<Connection>(
      `SELECT origins FROM company_mcp_connections WHERE id=:id AND active`,
      { id }
    );
    if (!c || !c.origins.includes(origin)) {
      res.status(403).json({ error: "Origem MCP não autorizada." });
      return;
    }
    await rate(`cors-connection:${id}`, 240);
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.vary("Origin");
    res.setHeader("Access-Control-Allow-Methods", "POST");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type, MCP-Protocol-Version"
    );
    res.setHeader(
      "Access-Control-Expose-Headers",
      "WWW-Authenticate, Retry-After"
    );
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  } catch (err) {
    res
      .status(err instanceof AppError ? err.statusCode : 503)
      .json({ error: "Não foi possível validar a origem MCP." });
  }
}
export async function list(companyId: number): Promise<any[]> {
  return rows(
    `SELECT c.*, t.expires_at, t.last_used_at FROM company_mcp_connections c
    LEFT JOIN LATERAL (SELECT expires_at,last_used_at FROM company_mcp_tokens
      WHERE connection_id=c.id AND NOT revoked ORDER BY created_at DESC LIMIT 1) t ON true
    WHERE c.company_id=:companyId ORDER BY c.created_at DESC LIMIT 50`,
    { companyId }
  );
}
export async function create(
  companyId: number,
  actorId: number,
  input: any
): Promise<any> {
  const data = config(input);
  await checkGlobalGrant(companyId, actorId, data.scopes);
  return sequelize.transaction(async transaction => {
    // Serialize the per-company connection cap across simultaneous administrators.
    await rows(
      `SELECT id FROM "Companies" WHERE id=:companyId FOR UPDATE`,
      { companyId },
      transaction
    );
    const [{ count }] = await rows<{ count: string }>(
      `SELECT count(*) FROM company_mcp_connections WHERE company_id=:companyId`,
      { companyId },
      transaction
    );
    if (Number(count) >= 20)
      throw new AppError("Limite de 20 integrações por empresa.");
    const id = uuid();
    await rows(
      `INSERT INTO company_mcp_connections(id,company_id,actor_id,name,scopes,origins,active)
      VALUES(:id,:companyId,:actorId,:name,CAST(:scopes AS jsonb),CAST(:origins AS jsonb),:active) RETURNING id`,
      {
        id,
        companyId,
        actorId,
        ...data,
        scopes: JSON.stringify(data.scopes),
        origins: JSON.stringify(data.origins)
      },
      transaction
    );
    return { id, ...(await issueToken(id, transaction, data.scopes)) };
  });
}
export async function change(
  companyId: number,
  id: string,
  input: any,
  actorId: number
): Promise<void> {
  if (!validId(id)) throw new AppError("Integração não encontrada.", 404);
  const data = config(input);
  await checkGlobalGrant(companyId, actorId, data.scopes);
  const changed = await rows(
    `UPDATE company_mcp_connections SET name=:name,scopes=CAST(:scopes AS jsonb),origins=CAST(:origins AS jsonb),active=:active
    WHERE id=:id AND company_id=:companyId RETURNING id`,
    {
      id,
      companyId,
      ...data,
      scopes: JSON.stringify(data.scopes),
      origins: JSON.stringify(data.origins)
    }
  );
  if (!changed.length) throw new AppError("Integração não encontrada.", 404);
}
export async function remove(companyId: number, id: string, actorId: number) {
  if (!validId(id)) throw new AppError("Integração não encontrada.", 404);
  return sequelize.transaction(async transaction => {
    const found = await rows(
      `SELECT id,scopes FROM company_mcp_connections WHERE id=:id AND company_id=:companyId FOR UPDATE`,
      { id, companyId }, transaction
    );
    if (!found.length) throw new AppError("Integração não encontrada.", 404);
    await checkGlobalGrant(companyId, actorId, found[0].scopes);
    // Foreign keys cascade only to MCP credentials, clients, authorizations and logs.
    await rows(
      `DELETE FROM company_mcp_connections WHERE id=:id AND company_id=:companyId RETURNING id`,
      { id, companyId }, transaction
    );
    return { deleted: true };
  });
}

export async function revoke(
  companyId: number,
  id: string,
  rotate: boolean,
  actorId?: number
): Promise<any> {
  if (!validId(id)) throw new AppError("Integração não encontrada.", 404);
  return sequelize.transaction(async transaction => {
    const found = await rows(
      `SELECT id,scopes FROM company_mcp_connections WHERE id=:id AND company_id=:companyId FOR UPDATE`,
      { id, companyId },
      transaction
    );
    if (!found.length) throw new AppError("Integração não encontrada.", 404);
    if (rotate) await checkGlobalGrant(companyId, actorId, found[0].scopes);
    await rows(
      `UPDATE company_mcp_tokens SET revoked=true WHERE connection_id=:id RETURNING id`,
      { id },
      transaction
    );
    await rows(
      `UPDATE company_mcp_authorizations SET consumed=true,decided=true,code_hash=NULL WHERE connection_id=:id RETURNING id`,
      { id },
      transaction
    );
    if (rotate) return issueToken(id, transaction, found[0].scopes);
    await rows(
      `UPDATE company_mcp_connections SET active=false WHERE id=:id RETURNING id`,
      { id },
      transaction
    );
    return { revoked: true };
  });
}
