import { verify } from "jsonwebtoken";
import { Request, Response } from "express";
import { getIO } from "../libs/socket";
import CreatePromptService from "../services/PromptServices/CreatePromptService";
import DeletePromptService from "../services/PromptServices/DeletePromptService";
import ListPromptsService from "../services/PromptServices/ListPromptsService";
import ShowPromptService from "../services/PromptServices/ShowPromptService";
import UpdatePromptService from "../services/PromptServices/UpdatePromptService";
import DuplicatePromptService from "../services/PromptServices/DuplicatePromptService";
import GetPromptMetricsService from "../services/PromptServices/GetPromptMetricsService";
import TestPromptService from "../services/PromptServices/TestPromptService";
import SavePromptChannelBindingsService from "../services/PromptChannelBindingServices/SavePromptChannelBindingsService";
import {
  listPromptVersions,
  restorePromptVersion
} from "../services/PromptServices/PromptVersionService";
import Whatsapp from "../models/Whatsapp";
import authConfig from "../config/auth";
import { getPromptSafeResponse } from "../services/AIProviderService/AIProviderService";
import toolPolicyImpactService from "../services/PromptToolSettingService/ToolPolicyImpactService";
import AppError from "../errors/AppError";

export const toolPolicyImpact = async (req: Request, res: Response): Promise<Response> =>
  res.json(await toolPolicyImpactService(Number(req.user.companyId)));

interface TokenPayload {
  id: string;
  username: string;
  profile: string;
  companyId: number;
  iat: number;
  exp: number;
}

type IndexQuery = {
  searchParam?: string;
  pageNumber?: string | number;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { pageNumber, searchParam } = req.query as IndexQuery;
  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { companyId } = decoded as TokenPayload;
  const { prompts, count, hasMore } = await ListPromptsService({ searchParam, pageNumber, companyId });

  return res.status(200).json({
    prompts: prompts.map(prompt => getPromptSafeResponse(prompt)),
    count,
    hasMore
  });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { companyId } = decoded as TokenPayload;
  const {
    name,
    apiKey,
    prompt,
    maxTokens,
    temperature,
    promptTokens,
    completionTokens,
    totalTokens,
    queueId,
    maxMessages,
    voice,
    voiceKey,
    voiceRegion,
    provider,
    model,
    aiUsageMode,
    templateKey,
    description,
    toolsEnabled,
    knowledgeBase,
    knowledgeSourceMode,
    config,
    versionNote,
    channelBinding,
    channelBindings,
    managedChannelTypes
  } = req.body;
  const promptTable = await CreatePromptService({
    name,
    apiKey,
    prompt,
    maxTokens,
    temperature,
    promptTokens,
    completionTokens,
    totalTokens,
    queueId,
    maxMessages,
    companyId,
    voice,
    voiceKey,
    voiceRegion,
    provider,
    model,
    aiUsageMode,
    templateKey,
    description,
    toolsEnabled,
    knowledgeBase,
    knowledgeSourceMode,
    config,
    channelBindings: Array.isArray(channelBindings) ? channelBindings : undefined,
    managedChannelTypes: Array.isArray(channelBindings) ? managedChannelTypes || [] : undefined,
    channelBinding,
    createInitialVersion: true,
    versionNote,
    createdByUserId: Number((decoded as TokenPayload).id) || null
  });

  const promptWithBindings = await ShowPromptService({ promptId: promptTable.id, companyId });

  const io = getIO();
  io.of(String(companyId))
  .emit(`company-${companyId}-prompt`, {
    action: "create",
    prompt: getPromptSafeResponse(promptWithBindings)
  });

  return res.status(200).json(getPromptSafeResponse(promptWithBindings));
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { promptId } = req.params;
  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { companyId } = decoded as TokenPayload;
  const prompt = await ShowPromptService({ promptId, companyId });

  return res.status(200).json(getPromptSafeResponse(prompt));
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { promptId } = req.params;
  const promptData = req.body;
  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { companyId } = decoded as TokenPayload;

  await UpdatePromptService({ promptData: {
    ...promptData,
    createVersion: true,
    createdByUserId: Number((decoded as TokenPayload).id) || null
  }, promptId, companyId });

  const promptWithBindings = await ShowPromptService({ promptId, companyId });

  const io = getIO();
  io.of(String(companyId))
  .emit(`company-${companyId}-prompt`, {
    action: "update",
    prompt: getPromptSafeResponse(promptWithBindings)
  });

  return res.status(200).json(getPromptSafeResponse(promptWithBindings));
};

export const versions = async (req: Request, res: Response): Promise<Response> => {
  const { promptId } = req.params;
  const companyId = Number(req.user.companyId);

  const items = await listPromptVersions(companyId, Number(promptId));
  return res.status(200).json(items);
};

export const restoreVersion = async (req: Request, res: Response): Promise<Response> => {
  const { promptId, versionId } = req.params;
  const companyId = Number(req.user.companyId);

  const restored = await restorePromptVersion({
    companyId,
    promptId: Number(promptId),
    versionId: Number(versionId),
    userId: Number(req.user.id) || null
  });

  const promptWithBindings = await ShowPromptService({ promptId, companyId });

  const io = getIO();
  io.of(String(companyId)).emit(`company-${companyId}-prompt`, {
    action: "update",
    prompt: getPromptSafeResponse(promptWithBindings)
  });

  return res.status(200).json({
    ...getPromptSafeResponse(promptWithBindings),
    knowledgeRestore: restored.knowledgeRestore
  });
};

export const test = async (req: Request, res: Response): Promise<Response> => {
  let payload: any = req.body || {};
  if (typeof req.body?.payload === "string") {
    try { payload = JSON.parse(req.body.payload); }
    catch { throw new AppError("Dados do teste inválidos.", 400); }
  }
  const promptId = req.params.promptId ? Number(req.params.promptId) : null;
  const companyId = Number(req.user.companyId);

  const data = await TestPromptService({
    companyId,
    promptId,
    prompt: payload.prompt,
    message: payload.message,
    provider: payload.provider,
    model: payload.model,
    temperature: payload.temperature,
    maxTokens: payload.maxTokens,
    aiUsageMode: payload.aiUsageMode,
    allowedTools: payload.allowedTools,
    knowledgeSourceMode: payload.knowledgeSourceMode,
    knowledgeBase: payload.knowledgeBase,
    context: payload.context,
    config: payload.config,
    attachment: req.file ? { buffer: req.file.buffer, originalname: req.file.originalname } : null
  });

  return res.status(200).json(data);
};

export const duplicate = async (req: Request, res: Response): Promise<Response> => {
  const { promptId } = req.params;
  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { companyId } = decoded as TokenPayload;

  const prompt = await DuplicatePromptService({ promptId, companyId });

  const io = getIO();
  io.of(String(companyId))
    .emit(`company-${companyId}-prompt`, {
      action: "create",
      prompt: getPromptSafeResponse(prompt)
    });

  return res.status(200).json(getPromptSafeResponse(prompt));
};

export const metrics = async (req: Request, res: Response): Promise<Response> => {
  const { promptId } = req.params;
  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { companyId } = decoded as TokenPayload;

  const data = await GetPromptMetricsService({ promptId, companyId });
  return res.status(200).json(data);
};

export const toggleBinding = async (req: Request, res: Response): Promise<Response> => {
  const { promptId } = req.params;
  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { companyId } = decoded as TokenPayload;

  const prompt = await ShowPromptService({ promptId, companyId });
  // Qualquer canal com conexão, e não só "whatsapp": o agente vinculado ao
  // Instagram ficava "Inativo" com o interruptor travado, porque este ponto só
  // enxergava o vínculo do WhatsApp.
  const bindings: any[] = ((prompt as any).channelBindings || []).filter(
    (item: any) => item?.whatsappId
  );
  if (!bindings.length) {
    return res.status(400).json({ error: "Configure um canal de atuação para ativar este agente." });
  }
  const nextActive = !bindings.some((item: any) => item.isActive);
  await SavePromptChannelBindingsService({
    companyId: Number(companyId),
    promptId: Number(promptId),
    managedChannelTypes: Array.from(new Set(bindings.map((item: any) => item.channelType))),
    bindings: bindings.map((binding: any) => ({
      channelType: binding.channelType || "whatsapp",
      whatsappId: binding.whatsappId,
      channelId: binding.channelId,
      isActive: nextActive,
      events: binding.events,
      allowedContacts: binding.allowedContacts
    }))
  });

  const updated = await ShowPromptService({ promptId, companyId });
  return res.status(200).json(getPromptSafeResponse(updated));
};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { promptId } = req.params;
  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { companyId } = decoded as TokenPayload;
  try {
    const { count } = await Whatsapp.findAndCountAll({ where: { promptId: +promptId, companyId } });

    if (count > 0) return res.status(200).json({ message: "Não foi possível excluir! Verifique se este prompt está sendo usado nas conexões Whatsapp!" });

    await DeletePromptService(promptId, companyId);

    const io = getIO();
    io.of(String(companyId))
  .emit(`company-${companyId}-prompt`, {
      action: "delete",
      promptId: +promptId
    });

    return res.status(200).json({ message: "Prompt deleted" });
  } catch (err) {
    return res.status(500).json({ message: "Não foi possível excluir! Verifique se este prompt está sendo usado!" });
  }
};

