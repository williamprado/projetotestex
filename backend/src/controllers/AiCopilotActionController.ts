import { Request, Response } from "express";
import * as Yup from "yup";
import AppError from "../errors/AppError";
import AiCopilotMcpServer from "../models/AiCopilotMcpServer";
import {
  approveAction,
  rejectAction,
  listConversationActions
} from "../services/AiCopilotService/AiCopilotActionService";
import {
  testMcpServer,
  invalidateMcpCache
} from "../services/AiCopilotService/AiCopilotMcpService";

// ============================ Ações (aprovação humana) ============================

export const listActions = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const conversationId = parseInt(req.params.conversationId, 10);

  const actions = await listConversationActions(companyId, conversationId);
  return res.status(200).json(actions);
};

export const approve = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId, profile } = req.user;
  const actionId = parseInt(req.params.actionId, 10);

  const overrides = req.body?.overrides;

  const action = await approveAction(
    companyId,
    Number(userId),
    actionId,
    profile,
    overrides && typeof overrides === "object" ? overrides : undefined
  );
  return res.status(200).json(action);
};

export const reject = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const actionId = parseInt(req.params.actionId, 10);

  const action = await rejectAction(companyId, actionId);
  return res.status(200).json(action);
};

// ============================ Servidores MCP (admin) ============================

const ensureAdmin = (req: Request): void => {
  if (req.user.profile !== "admin" && req.user.profile !== "super") {
    throw new AppError("Apenas administradores podem gerenciar integrações MCP.", 403);
  }
};

const mcpSchema = Yup.object().shape({
  name: Yup.string().trim().min(2).max(60).required(),
  url: Yup.string()
    .trim()
    .url("URL inválida")
    .matches(/^https:\/\//, "A URL do servidor MCP deve usar HTTPS")
    .required(),
  authToken: Yup.string().nullable().max(500),
  active: Yup.boolean()
});

const safeMcpServer = (server: AiCopilotMcpServer) => ({
  id: server.id,
  name: server.name,
  url: server.url,
  hasToken: Boolean(server.authToken),
  active: server.active,
  lastStatus: server.lastStatus,
  createdAt: server.createdAt
});

export const listMcpServers = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;

  const servers = await AiCopilotMcpServer.findAll({
    where: { companyId },
    order: [["id", "ASC"]]
  });

  return res.status(200).json(servers.map(safeMcpServer));
};

export const storeMcpServer = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;

  const count = await AiCopilotMcpServer.count({ where: { companyId } });
  if (count >= 5) {
    throw new AppError("Limite de 5 servidores MCP por empresa atingido.", 400);
  }

  const payload = await mcpSchema.validate(req.body, {
    abortEarly: false,
    stripUnknown: true
  });

  const server = await AiCopilotMcpServer.create({
    ...payload,
    companyId
  } as any);

  return res.status(201).json(safeMcpServer(server));
};

export const updateMcpServer = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const serverId = parseInt(req.params.serverId, 10);

  const server = await AiCopilotMcpServer.findOne({ where: { id: serverId, companyId } });
  if (!server) throw new AppError("Servidor MCP não encontrado.", 404);

  const payload = await mcpSchema.validate(req.body, {
    abortEarly: false,
    stripUnknown: true
  });

  // Token vazio no update = manter o atual
  const updateData: any = { ...payload };
  if (!payload.authToken) delete updateData.authToken;

  await server.update(updateData);
  invalidateMcpCache(server.id);

  return res.status(200).json(safeMcpServer(server));
};

export const removeMcpServer = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const serverId = parseInt(req.params.serverId, 10);

  const server = await AiCopilotMcpServer.findOne({ where: { id: serverId, companyId } });
  if (!server) throw new AppError("Servidor MCP não encontrado.", 404);

  invalidateMcpCache(server.id);
  await server.destroy();
  return res.status(200).json({ success: true });
};

export const testMcpConnection = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const { companyId } = req.user;
  const serverId = parseInt(req.params.serverId, 10);

  const server = await AiCopilotMcpServer.findOne({ where: { id: serverId, companyId } });
  if (!server) throw new AppError("Servidor MCP não encontrado.", 404);

  const result = await testMcpServer(server);
  await server
    .update({ lastStatus: result.ok ? "ok" : `error: ${result.error}`.slice(0, 250) } as any)
    .catch(() => undefined);

  return res.status(200).json(result);
};
