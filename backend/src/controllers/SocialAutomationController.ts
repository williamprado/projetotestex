import { Request, Response } from "express";
import AppError from "../errors/AppError";
import { getEnabledHubSetting } from "../services/ChannelHubService/GetEnabledHubSetting";
import { listAccounts, getCompanyHubSettings } from "../services/ChannelHubService/ZernioService";
import {
  AUTOMATION_PLATFORMS,
  createCommentAutomation,
  deleteCommentAutomation,
  listAutomationLogs,
  listCommentAutomations,
  updateCommentAutomation
} from "../services/ChannelHubService/ZernioCommentAutomationService";

// Automações de comentário: o funil "comenta AQUI que eu te mando o material".
// A criação vinculada a uma publicação acontece junto com o próprio post
// (SocialPostController); estes endpoints cuidam da listagem, da edição e das
// automações que valem para qualquer post da conta.

const automationSetting = async (companyId: number, automationId: string) => {
  await getEnabledHubSetting(companyId);
  const settings = await getCompanyHubSettings(companyId);
  for (const setting of settings) {
    const automations = await listCommentAutomations(setting);
    if (automations.some(item => String(item._id || item.id) === automationId)) return setting;
  }
  throw new AppError("Automação não encontrada nesta empresa.", 404);
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  await getEnabledHubSetting(companyId);

  const settings = await getCompanyHubSettings(companyId);
  const entries = await Promise.all(settings.map(item => Promise.all([listCommentAutomations(item), listAccounts(item).catch(() => [])])));
  const automations = entries.flatMap(item => item[0]);
  const accounts = entries.flatMap(item => item[1]);

  const eligible = accounts
    .map((account: any) => ({
      id: String(account._id || account.id || ""),
      platform: String(account.platform || "").toLowerCase(),
      username: account.username || account.name || ""
    }))
    .filter(
      account =>
        account.id &&
        (AUTOMATION_PLATFORMS as readonly string[]).includes(account.platform)
    );

  return res.json({
    automations,
    accounts: eligible,
    platforms: AUTOMATION_PLATFORMS
  });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const setting = await getEnabledHubSetting(companyId, String(req.body?.accountId || "") || undefined);

  const { accountId, name, dmMessage } = req.body || {};
  if (!String(accountId || "").trim()) {
    throw new AppError("Selecione a conta da automação.", 400);
  }
  if (!String(dmMessage || "").trim()) {
    throw new AppError("Escreva a mensagem que a automação vai enviar.", 400);
  }

  const automation = await createCommentAutomation(setting, {
    ...req.body,
    accountId: String(accountId),
    name: String(name || "").trim() || "Automação de comentário",
    dmMessage: String(dmMessage)
  });

  return res.status(201).json(automation);
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const setting = await automationSetting(companyId, String(req.params.id));
  const automation = await updateCommentAutomation(
    setting,
    String(req.params.id),
    req.body || {}
  );
  return res.json(automation);
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const setting = await automationSetting(companyId, String(req.params.id));
  await deleteCommentAutomation(setting, String(req.params.id));
  return res.json({ ok: true });
};

export const logs = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const setting = await automationSetting(companyId, String(req.params.id));
  const items = await listAutomationLogs(setting, String(req.params.id));
  return res.json({ logs: items });
};
