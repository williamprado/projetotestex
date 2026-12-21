import axios, { AxiosInstance } from "axios";
import AiCopilotMcpServer from "../../models/AiCopilotMcpServer";
import logger from "../../utils/logger";
import type { CopilotToolDefinition } from "./AiCopilotTools";

// Cliente MCP minimalista via Streamable HTTP (JSON-RPC 2.0).
// Implementação própria sobre axios: evita dependência do SDK (exports ESM
// incompatíveis com o moduleResolution atual do backend) e cobre o que o
// Copiloto precisa — initialize, tools/list e tools/call.

const PROTOCOL_VERSION = "2025-03-26";
const REQUEST_TIMEOUT = 30000;
const TOOLS_CACHE_TTL = 5 * 60 * 1000;

interface McpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, any>;
}

interface McpConnection {
  http: AxiosInstance;
  sessionId: string | null;
}

interface CachedTools {
  tools: McpTool[];
  fetchedAt: number;
}

const toolsCache = new Map<number, CachedTools>();

// Resposta streamable HTTP pode vir como JSON puro ou como SSE.
const parseRpcResponse = (data: any, contentType: string): any => {
  if (typeof data === "object" && data !== null) return data;

  const text = String(data || "");
  if (contentType.includes("text/event-stream") || text.startsWith("event:") || text.includes("\ndata:") || text.startsWith("data:")) {
    const events = text
      .split("\n")
      .filter(line => line.startsWith("data:"))
      .map(line => line.slice(5).trim())
      .filter(Boolean);
    for (const event of events.reverse()) {
      try {
        const parsed = JSON.parse(event);
        if (parsed?.result !== undefined || parsed?.error !== undefined) return parsed;
      } catch {
        // segue para o próximo evento
      }
    }
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

let rpcId = 0;

const rpcCall = async (
  connection: McpConnection,
  method: string,
  params: Record<string, any> = {},
  isNotification = false
): Promise<any> => {
  rpcId += 1;
  const body: Record<string, any> = {
    jsonrpc: "2.0",
    method,
    params
  };
  if (!isNotification) body.id = rpcId;

  const response = await connection.http.post("", body, {
    headers: connection.sessionId ? { "mcp-session-id": connection.sessionId } : {}
  });

  const newSessionId = response.headers?.["mcp-session-id"];
  if (newSessionId) connection.sessionId = String(newSessionId);

  if (isNotification) return null;

  const parsed = parseRpcResponse(
    response.data,
    String(response.headers?.["content-type"] || "")
  );

  if (parsed?.error) {
    throw new Error(parsed.error.message || `Erro MCP em ${method}`);
  }

  return parsed?.result ?? null;
};

const connect = async (server: AiCopilotMcpServer): Promise<McpConnection> => {
  const http = axios.create({
    baseURL: server.url,
    timeout: REQUEST_TIMEOUT,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(server.authToken ? { Authorization: `Bearer ${server.authToken}` } : {})
    },
    // Corpo pode ser SSE: recebe como texto e parseia manualmente.
    responseType: "text",
    transformResponse: [(data: any) => data]
  });

  const connection: McpConnection = { http, sessionId: null };

  await rpcCall(connection, "initialize", {
    protocolVersion: PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: "atendzappy-copilot", version: "1.0.0" }
  });

  await rpcCall(connection, "notifications/initialized", {}, true).catch(() => undefined);

  return connection;
};

export const testMcpServer = async (
  server: AiCopilotMcpServer
): Promise<{ ok: boolean; toolCount: number; error?: string }> => {
  try {
    const connection = await connect(server);
    const result = await rpcCall(connection, "tools/list", {});
    const tools: McpTool[] = result?.tools || [];
    toolsCache.set(server.id, { tools, fetchedAt: Date.now() });
    return { ok: true, toolCount: tools.length };
  } catch (err: any) {
    return { ok: false, toolCount: 0, error: err?.message || "erro desconhecido" };
  }
};

const listServerTools = async (server: AiCopilotMcpServer): Promise<McpTool[]> => {
  const cached = toolsCache.get(server.id);
  if (cached && Date.now() - cached.fetchedAt < TOOLS_CACHE_TTL) {
    return cached.tools;
  }

  const connection = await connect(server);
  const result = await rpcCall(connection, "tools/list", {});
  const tools: McpTool[] = result?.tools || [];
  toolsCache.set(server.id, { tools, fetchedAt: Date.now() });
  return tools;
};

export const invalidateMcpCache = (serverId: number): void => {
  toolsCache.delete(serverId);
};

const sanitizeName = (name: string): string =>
  name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40);

export const MCP_TOOL_PREFIX = "mcp";

// Nome exposto ao LLM: mcp__<serverId>__<tool> (compatível com todos os provedores)
const buildToolName = (serverId: number, toolName: string): string =>
  `${MCP_TOOL_PREFIX}__${serverId}__${sanitizeName(toolName)}`;

export interface McpToolBinding {
  definition: CopilotToolDefinition;
  serverId: number;
  serverName: string;
  originalName: string;
}

// Carrega as tools de todos os servidores MCP ativos da empresa.
// Falha de um servidor não derruba o chat — apenas loga e segue.
export const loadCompanyMcpTools = async (
  companyId: number
): Promise<McpToolBinding[]> => {
  const servers = await AiCopilotMcpServer.findAll({
    where: { companyId, active: true },
    limit: 5
  }).catch(() => [] as AiCopilotMcpServer[]);

  if (servers.length === 0) return [];

  const bindings: McpToolBinding[] = [];

  for (const server of servers) {
    try {
      const tools = await listServerTools(server);
      for (const tool of tools.slice(0, 20)) {
        const schema = tool.inputSchema || { type: "object", properties: {} };
        bindings.push({
          serverId: server.id,
          serverName: server.name,
          originalName: tool.name,
          definition: {
            name: buildToolName(server.id, tool.name),
            description: `[Integração ${server.name}] ${tool.description || tool.name}`,
            parameters: {
              type: "object",
              properties: schema.properties || {},
              ...(schema.required ? { required: schema.required } : {})
            }
          }
        });
      }
      if (server.lastStatus !== "ok") {
        await server.update({ lastStatus: "ok" } as any).catch(() => undefined);
      }
    } catch (err: any) {
      logger.warn(
        `[AiCopilotMcp] Servidor MCP ${server.id} (${server.name}) indisponível: ${err?.message}`
      );
      await server
        .update({ lastStatus: `error: ${err?.message}`.slice(0, 250) } as any)
        .catch(() => undefined);
    }
  }

  return bindings;
};

export const callMcpTool = async (
  companyId: number,
  binding: McpToolBinding,
  args: Record<string, any>
): Promise<any> => {
  const server = await AiCopilotMcpServer.findOne({
    where: { id: binding.serverId, companyId, active: true }
  });
  if (!server) {
    return { error: "Servidor MCP não encontrado ou inativo." };
  }

  try {
    const connection = await connect(server);
    const result = await rpcCall(connection, "tools/call", {
      name: binding.originalName,
      arguments: args || {}
    });

    // Formato MCP: result.content é uma lista de blocos (text/resource/...)
    const content = result?.content;
    if (Array.isArray(content)) {
      const texts = content
        .filter((block: any) => block?.type === "text")
        .map((block: any) => block.text)
        .join("\n");
      return {
        result: texts || content,
        ...(result?.isError ? { isError: true } : {})
      };
    }
    return { result };
  } catch (err: any) {
    return { error: `Falha na integração ${server.name}: ${err?.message || "erro"}` };
  }
};
