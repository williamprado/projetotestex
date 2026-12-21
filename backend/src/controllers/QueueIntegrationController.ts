import { Request, Response } from "express";
import { getIO } from "../libs/socket";
import QueueIntegrations from "../models/QueueIntegrations";
import CreateQueueIntegrationService from "../services/QueueIntegrationServices/CreateQueueIntegrationService";
import DeleteQueueIntegrationService from "../services/QueueIntegrationServices/DeleteQueueIntegrationService";
import ListQueueIntegrationService from "../services/QueueIntegrationServices/ListQueueIntegrationService";
import ShowQueueIntegrationService from "../services/QueueIntegrationServices/ShowQueueIntegrationService";
import TestSessionIntegrationService from "../services/QueueIntegrationServices/TestSessionDialogflowService";
import UpdateQueueIntegrationService from "../services/QueueIntegrationServices/UpdateQueueIntegrationService";

type IndexQuery = {
  searchParam: string;
  pageNumber: string;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { searchParam, pageNumber } = req.query as IndexQuery;
  const { companyId } = req.user;

  const { queueIntegrations, count, hasMore } = await ListQueueIntegrationService({
    searchParam,
    pageNumber,
    companyId
  });

  return res.status(200).json({ queueIntegrations, count, hasMore });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { type, name, projectName, jsonContent, language, urlN8N,
    typebotKeywordFinish,
    typebotSlug,
    typebotUnknownMessage,
    typebotKeywordRestart,
    typebotRestartMessage } = req.body;

  const promptId = req.body.promptId ? req.body.promptId : null;
  const typebotExpires = req.body.typebotExpires ? req.body.typebotExpires : 0;
  const typebotDelayMessage = req.body.typebotDelayMessage ? req.body.typebotDelayMessage : 1000;
  const webhookEvents = Array.isArray(req.body.webhookEvents) ? req.body.webhookEvents : [];
  const { companyId } = req.user;
  const queueIntegration = await CreateQueueIntegrationService({
    type, name, projectName, jsonContent, language, urlN8N, companyId,
    typebotExpires,
    typebotKeywordFinish,
    typebotSlug,
    typebotUnknownMessage,
    typebotDelayMessage,
    typebotKeywordRestart,
    typebotRestartMessage,
    promptId,
    webhookEvents
  });

  const io = getIO();
  io.of(String(companyId))
    .emit(`company-${companyId}-queueIntegration`, {
      action: "create",
      queueIntegration
    });

  return res.status(200).json(queueIntegration);
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { integrationId } = req.params;
  const { companyId } = req.user;

  const queueIntegration = await ShowQueueIntegrationService(integrationId, companyId);

  return res.status(200).json(queueIntegration);
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { integrationId } = req.params;
  const integrationData = { ...req.body };
  
  if (integrationData.promptId === "") integrationData.promptId = null;
  if (integrationData.typebotExpires === "") integrationData.typebotExpires = 0;
  if (integrationData.typebotDelayMessage === "") integrationData.typebotDelayMessage = 1000;
  if (!Array.isArray(integrationData.webhookEvents)) integrationData.webhookEvents = [];
  const { companyId } = req.user;

  const queueIntegration = await UpdateQueueIntegrationService({ integrationData, integrationId, companyId });

  const io = getIO();
  io.of(String(companyId))
    .emit(`company-${companyId}-queueIntegration`, {
      action: "update",
      queueIntegration
    });

  return res.status(201).json(queueIntegration);
};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { integrationId } = req.params;
  const { companyId } = req.user;

  await DeleteQueueIntegrationService(integrationId);

  const io = getIO();
  io.of(String(companyId))
    .emit(`company-${companyId}-queueIntegration`, {
      action: "delete",
      integrationId: +integrationId
    });

  return res.status(200).send();
};

export const toggleActive = async (req: Request, res: Response): Promise<Response> => {
  const { integrationId } = req.params;
  const { companyId } = req.user;

  const integration = await QueueIntegrations.findOne({
    where: { id: integrationId, companyId }
  });

  if (!integration) {
    return res.status(404).json({ error: "Integração não encontrada." });
  }

  const newActive = !integration.active;
  await integration.update({ active: newActive });

  const io = getIO();
  io.of(String(companyId))
    .emit(`company-${companyId}-queueIntegration`, {
      action: "update",
      queueIntegration: integration
    });

  return res.status(200).json({ id: integration.id, active: newActive });
};

export const testSession = async (req: Request, res: Response): Promise<Response> => {
  const { projectName, jsonContent, language } = req.body;
  const { companyId } = req.user;

  const response = await TestSessionIntegrationService({ projectName, jsonContent, language });

  const io = getIO();
  io.of(String(companyId))
    .emit(`company-${companyId}-queueIntegration`, {
      action: "testSession",
      response
    });

  return res.status(200).json(response);
};