import { Request, Response } from "express";
import crypto from "crypto";
import axios from "axios";
import { URL } from "url";
import * as Sentry from "@sentry/node";
import AppError from "../errors/AppError";
import User from "../models/User";
import Company from "../models/Company";
import Plan from "../models/Plan";
import Setting from "../models/Setting";
import CompanyChannelHubSetting from "../models/CompanyChannelHubSetting";
import ZernioWebhookEvent from "../models/ZernioWebhookEvent";
import { processZernioWebhookEventSafely } from "../services/ChannelHubService/ProcessZernioWebhookEvent";
import { Op } from "sequelize";
import Message from "../models/Message";
import Ticket from "../models/Ticket";
import Whatsapp from "../models/Whatsapp";
import { getIO } from "../libs/socket";
import {
  HUB_CHANNELS,
  HubChannel,
  getConnectAuthUrl,
  disconnectAccount,
  ensureProfile,
  getCompanyHubSetting,
  getCompanyHubSettings,
  getAccountHubSetting,
  isValidWebhookSignature,
  listAccounts
} from "../services/ChannelHubService/ZernioService";
import { resolveHubAttachmentUrl } from "../services/ChannelHubService/ZernioMediaService";
import { syncHubConnections } from "../services/ChannelHubService/SyncHubConnectionsService";

// Módulo "API Canais" (superadmin): cadastra a API key Zernio POR EMPRESA,
// os canais liberados e o limite de contas. A empresa (com plano
// useApiCanais) conecta os canais plug-and-play na aba Canais.

const ensureSuper = async (req: Request): Promise<void> => {
  const requestUser = await User.findByPk(req.user.id);
  if (!requestUser?.super) {
    throw new AppError("Acesso restrito ao superadmin.", 403);
  }
};

// Limite por canal enviado pelo superadmin. Só canais válidos entram, e o
// valor 0 significa "sem contas liberadas neste canal".
const sanitizeChannelLimits = (limits: any): Record<string, number> => {
  if (!limits || typeof limits !== "object") return {};

  return Object.entries(limits).reduce((acc, [channel, value]) => {
    const key = String(channel).toLowerCase();
    if (!(HUB_CHANNELS as readonly string[]).includes(key)) return acc;

    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) return acc;

    acc[key] = Math.min(50, Math.floor(parsed));
    return acc;
  }, {} as Record<string, number>);
};

// Quantas contas o canal aceita: o limite próprio quando definido; senão o
// teto global da empresa, que é como as configurações antigas funcionavam.
const getChannelLimit = (
  setting: CompanyChannelHubSetting,
  channel: string
): number => {
  const limits = setting.channelLimits || {};
  const own = limits[channel];
  return Number.isFinite(own) ? Number(own) : setting.accountLimit;
};

const countAccountsByChannel = (accounts: any[], channel: string): number =>
  accounts.filter(
    account => String(account.platform || "").toLowerCase() === channel
  ).length;

const sanitizeChannels = (channels: any): HubChannel[] =>
  (Array.isArray(channels) ? channels : [])
    .map((c: any) => String(c).toLowerCase())
    .filter((c: any): c is HubChannel =>
      (HUB_CHANNELS as readonly string[]).includes(c)
    );

// ── Superadmin CRUD ─────────────────────────────────────────────────────────

export const adminIndex = async (
  req: Request,
  res: Response
): Promise<Response> => {
  await ensureSuper(req);
  const records = await CompanyChannelHubSetting.findAll({
    include: [{ model: Company, as: "company", attributes: ["id", "name"] }],
    order: [["id", "DESC"]]
  });
  return res.json(
    records.map(record => ({
      id: record.id,
      companyId: record.companyId,
      companyName: (record as any).company?.name,
      channels: record.channels || [],
      accountLimit: record.accountLimit,
      channelLimits: record.channelLimits || {},
      active: record.active,
      hasProfile: Boolean(record.zernioProfileId),
      // nunca expõe a chave completa
      apiKeyMasked: record.apiKey
        ? `${record.apiKey.slice(0, 6)}********${record.apiKey.slice(-4)}`
        : "",
      updatedAt: record.updatedAt
    }))
  );
};

export const adminUpsert = async (
  req: Request,
  res: Response
): Promise<Response> => {
  await ensureSuper(req);
  const { id, companyId, apiKey, channels, accountLimit, channelLimits, active } =
    req.body;

  if (!Number(companyId)) {
    throw new AppError("Selecione a empresa.", 400);
  }

  const company = await Company.findByPk(Number(companyId));
  if (!company) {
    throw new AppError("Empresa não encontrada.", 404);
  }

  const existing = id ? await CompanyChannelHubSetting.findOne({
    where: { id: Number(id), companyId: Number(companyId) }
  }) : null;
  if (id && !existing) throw new AppError("Configuração não encontrada.", 404);

  const cleanKey = typeof apiKey === "string" ? apiKey.trim() : "";
  if (cleanKey && !cleanKey.includes("****")) {
    const duplicate = await CompanyChannelHubSetting.findOne({ where: { apiKey: cleanKey } });
    if (duplicate && duplicate.id !== existing?.id) {
      throw new AppError("Esta chave já está cadastrada. Edite sua configuração existente.", 409);
    }
    if (existing && cleanKey !== existing.apiKey) {
      throw new AppError("Para usar outra chave, crie uma nova configuração. Isso preserva as conexões atuais.", 400);
    }
  }
  if (!existing && (!cleanKey || cleanKey.includes("****"))) {
    throw new AppError("Informe a API key do Zernio desta empresa.", 400);
  }

  const payload: any = {
    channels: sanitizeChannels(channels),
    accountLimit: Math.min(50, Math.max(1, Math.floor(Number(accountLimit) || 2))),
    channelLimits: sanitizeChannelLimits(channelLimits),
    active: active !== false
  };
  // Chave mascarada (contém ****) não sobrescreve a real
  if (cleanKey && !cleanKey.includes("****")) {
    payload.apiKey = cleanKey;
  }

  const record = existing
    ? await existing.update(payload)
    : await CompanyChannelHubSetting.create({
        companyId: Number(companyId),
        ...payload
      });

  return res.status(existing ? 200 : 201).json({ id: record.id, ok: true });
};

export const adminRemove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  await ensureSuper(req);
  const record = await CompanyChannelHubSetting.findByPk(Number(req.params.id));
  if (!record) {
    throw new AppError("Configuração não encontrada.", 404);
  }
  const connections = await Whatsapp.count({ where: { channelHubSettingId: record.id } });
  if (connections) throw new AppError("Esta configuração possui conexões. Desative-a para preservar o histórico.", 409);
  await record.destroy();
  return res.json({ ok: true });
};

// ── Empresa (aba Canais) ────────────────────────────────────────────────────

const getEnabledSetting = async (companyId: number, settingId?: number) => {
  const company = await Company.findByPk(companyId, {
    include: [{ model: Plan, as: "plan" }]
  });
  const planEnabled = Boolean((company as any)?.plan?.useApiCanais);
  const setting = await getCompanyHubSetting(companyId, settingId);
  return {
    planEnabled,
    setting: setting && setting.active ? setting : null
  };
};

// Estado do hub para a empresa: canais liberados, limite e contas conectadas
export const myChannels = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const { planEnabled, setting } = await getEnabledSetting(companyId);

  if (!planEnabled || !setting) {
    return res.json({
      enabled: false,
      channels: [],
      accounts: [],
      accountLimit: 0
    });
  }

  const settings = await getCompanyHubSettings(companyId);
  const configurations = await Promise.all(settings.map(async item => {
    try {
      const accounts = await listAccounts(item);
      return { id: item.id, channels: item.channels || [], accountLimit: item.accountLimit,
        accounts, available: true, channelUsage: (item.channels || []).map(channel => ({
          channel, limit: getChannelLimit(item, channel), used: countAccountsByChannel(accounts, channel),
          canConnect: countAccountsByChannel(accounts, channel) < getChannelLimit(item, channel) && accounts.length < item.accountLimit
        })) };
    } catch (_error) {
      return { id: item.id, channels: item.channels || [], accountLimit: item.accountLimit,
        accounts: [], available: false, channelUsage: (item.channels || []).map(channel => ({
          channel, limit: getChannelLimit(item, channel), used: 0, canConnect: false
        })) };
    }
  }));
  const accounts = configurations.flatMap(item => item.accounts.map(account => ({ ...account, settingId: item.id })));
  const releasedChannels = Array.from(new Set(configurations.flatMap(item => item.channels)));

  // A tela precisa saber, por canal, quantas contas cabem e quantas já estão
  // em uso — é isso que decide se o botão de conectar aparece.
  const channelUsage = releasedChannels.map(channel => {
    const limit = configurations.reduce((sum, item) => sum + (item.channelUsage.find(usage => usage.channel === channel)?.limit || 0), 0);
    const used = countAccountsByChannel(accounts, channel);
    return {
      channel,
      limit,
      used,
      canConnect: configurations.some(item => item.channelUsage.some(usage => usage.channel === channel && usage.canConnect))
    };
  });

  return res.json({
    enabled: true,
    channels: releasedChannels,
    accountLimit: configurations.reduce((sum, item) => sum + item.accountLimit, 0),
    configurations: configurations.map(({ accounts: _accounts, ...item }) => item),
    channelUsage,
    accounts: accounts.map((account: any) => ({
      id: account._id || account.id,
      settingId: account.settingId,
      platform: account.platform,
      username: account.username || account.name,
      status: account.status || "connected"
    }))
  });
};

// Espelha localmente as contas já conectadas no hub, para que elas possam ser
// escolhidas em telas que precisam da conexão antes de existir conversa — o
// vínculo do agente de IA com o canal é o caso concreto. Idempotente: rodar de
// novo não duplica nada.
export const syncConnections = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const connections = await syncHubConnections(companyId);
  const io = getIO();
  for (const connection of connections) {
    await connection.reload({ include: ["queues", "prompt"] });
    io.of(String(companyId)).emit(`company-${companyId}-whatsapp`, {
      action: "update", whatsapp: connection
    });
  }

  return res.json({
    synced: connections.length,
    connections: connections.map(connection => ({
      id: connection.id,
      name: connection.name,
      channel: connection.channel,
      provider: connection.provider,
      zernioAccountId: connection.zernioAccountId
    }))
  });
};

// Gera o link hosted de conexão do canal (plug and play)
export const connectLink = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const platform = String(req.body?.platform || "").toLowerCase() as HubChannel;

  const requestedSettingId = Number(req.body?.settingId);
  const { planEnabled, setting: initialSetting } = await getEnabledSetting(companyId, requestedSettingId || undefined);
  if (!planEnabled) throw new AppError("Seu plano não inclui a API Canais.", 403);
  let setting = initialSetting;
  if (!requestedSettingId) {
    const candidates = await getCompanyHubSettings(companyId);
    setting = null;
    for (const candidate of candidates) {
      if (!(candidate.channels || []).includes(platform)) continue;
      const candidateAccounts = await listAccounts(candidate).catch(() => null);
      if (!candidateAccounts) continue;
      if (candidateAccounts.length < candidate.accountLimit && countAccountsByChannel(candidateAccounts, platform) < getChannelLimit(candidate, platform)) {
        setting = candidate;
        break;
      }
    }
  }
  if (!setting) {
    throw new AppError(
      "API Canais não configurada para sua empresa. Contate o suporte.",
      400
    );
  }
  if (!(setting.channels || []).includes(platform)) {
    throw new AppError("Este canal não está liberado para sua empresa.", 403);
  }

  const accounts = await listAccounts(setting);

  const channelLimit = getChannelLimit(setting, platform);
  const channelUsed = countAccountsByChannel(accounts, platform);
  if (channelUsed >= channelLimit) {
    throw new AppError(
      channelLimit === 0
        ? "Este canal não tem contas liberadas no seu plano. Contate o suporte."
        : `Limite de ${channelLimit} conta(s) neste canal atingido. Desconecte uma conta ou contrate mais contas.`,
      400
    );
  }

  if (accounts.length >= setting.accountLimit) {
    throw new AppError(
      `Limite de ${setting.accountLimit} conta(s) conectada(s) atingido. Desconecte uma conta ou contate o suporte.`,
      400
    );
  }

  const profileId = await ensureProfile(setting);
  // Página de callback: fecha o popup e avisa a aba principal para atualizar
  const redirectUrl = `${(process.env.FRONTEND_URL || "").replace(
    /\/$/,
    ""
  )}/hub-conectado`;
  const url = await getConnectAuthUrl(
    setting,
    platform,
    profileId,
    redirectUrl
  );

  return res.json({ url });
};

export const disconnect = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const { accountId } = req.body || {};
  const { planEnabled } = await getEnabledSetting(companyId);
  if (!planEnabled) throw new AppError("Seu plano não inclui a API Canais.", 403);
  if (!String(accountId || "").trim()) throw new AppError("Selecione a conta.", 400);
  const setting = await getAccountHubSetting(companyId, String(accountId).trim());
  if (!setting) {
    throw new AppError("API Canais não configurada.", 400);
  }
  const result = await disconnectAccount(setting, String(accountId || ""));

  // Espelho local da conta (conexão "Instagram/Facebook" na lista de
  // Conexões): marca como desconectada e avisa a tela via socket. Sem isso a
  // conexão seguia "Conectado" depois de sair do hub.
  const mirrored = await Whatsapp.findAll({
    where: { companyId, zernioAccountId: String(accountId || "").trim() }
  });
  const io = getIO();
  for (const connection of mirrored) {
    // eslint-disable-next-line no-await-in-loop
    await connection.update({ status: "DISCONNECTED" });
    io.of(String(companyId)).emit(`company-${companyId}-whatsapp`, {
      action: "update",
      whatsapp: connection
    });
  }

  return res.json({
    ok: true,
    alreadyDisconnected: result.alreadyDisconnected,
    mirroredConnections: mirrored.map(connection => connection.id)
  });
};

const isAllowedMediaHost = (hostname: string): boolean => {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return false;
  }

  return [
    "zernio.com",
    "instagram.com",
    "cdninstagram.com",
    "facebook.com",
    "fbcdn.net",
    "fbsbx.com"
  ].some(domain => host === domain || host.endsWith(`.${domain}`));
};

export const proxyMedia = async (
  req: Request,
  res: Response
): Promise<void> => {
  const rawUrl = String(req.query.url || "");
  let target: URL;

  try {
    target = new URL(rawUrl);
  } catch {
    throw new AppError("URL de mídia inválida.", 400);
  }

  if (target.protocol !== "https:" || !isAllowedMediaHost(target.hostname)) {
    throw new AppError("Origem de mídia não permitida.", 403);
  }

  try {
    const response = await axios.get(target.toString(), {
      responseType: "stream",
      timeout: 20000,
      maxContentLength: 30 * 1024 * 1024,
      maxBodyLength: 30 * 1024 * 1024,
      validateStatus: status => status >= 200 && status < 300
    });

    res.setHeader(
      "Content-Type",
      response.headers["content-type"] || "application/octet-stream"
    );
    if (response.headers["content-length"]) {
      res.setHeader("Content-Length", response.headers["content-length"]);
    }
    res.setHeader("Cache-Control", "private, max-age=300");
    response.data.pipe(res);
  } catch (error: any) {
    const status = error?.response?.status || 502;
    throw new AppError(
      `Não foi possível carregar a mídia (${status}).`,
      status >= 400 && status < 500 ? status : 502
    );
  }
};

// ── Reemissão de mídia do hub ───────────────────────────────────────────────
// Rede de segurança para quando o arquivo não foi baixado no momento em que a
// mensagem chegou (link já vencido, rede fora, arquivo removido do disco).
//
// O endereço da Meta expira, então não adianta guardá-lo. Esta rota pergunta ao
// Zernio um endereço novo a cada abertura e redireciona para ele. Fica sem
// autenticação porque é usada como origem de <img> e <video>, que não mandam
// cabeçalho — a mesma condição da pasta pública já servida pela aplicação. O
// identificador é o id da mensagem na plataforma, opaco e não sequencial.
export const resolveMedia = async (
  req: Request,
  res: Response
): Promise<void> => {
  const messageId = String(req.params.messageId || "");
  const index = Number(req.params.index || 0);

  if (!messageId || !Number.isInteger(index) || index < 0) {
    throw new AppError("Mídia não encontrada.", 404);
  }

  const message = await Message.findOne({
    where: {
      [Op.or]: [{ wid: messageId }, { externalMessageId: messageId }]
    },
    include: [{ model: Ticket, as: "ticket", attributes: ["whatsappId"] }],
    order: [["id", "DESC"]]
  });

  if (!message || !message.threadId) {
    throw new AppError("Mídia não encontrada.", 404);
  }
  const connection = message.ticket?.whatsappId
    ? await Whatsapp.findByPk(message.ticket.whatsappId)
    : null;

  const setting = connection?.zernioAccountId ? await getAccountHubSetting(message.companyId, connection.zernioAccountId).catch(() => null) : null;
  if (!setting?.apiKey || !connection?.zernioAccountId) {
    throw new AppError("Mídia não encontrada.", 404);
  }

  const url = await resolveHubAttachmentUrl({
    apiKey: setting.apiKey,
    conversationId: message.threadId,
    messageId,
    index,
    accountId: connection.zernioAccountId
  });

  if (!url) {
    throw new AppError(
      "A rede social não devolveu esta mídia. Ela pode ter sido apagada na origem.",
      404
    );
  }

  res.redirect(302, url);
};

// ── Webhook público do Zernio ───────────────────────────────────────────────
// Responde 200 rápido; valida HMAC quando o secret global estiver setado
// (Setting companyId=1, key zernioWebhookSecret). O roteamento de
// message.received para tickets é a próxima fase — por ora registra e
// atualiza metadados de contas conectadas.
export const zernioWebhook = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const secretSetting = await Setting.findOne({
      where: { companyId: 1, key: "zernioWebhookSecret" }
    });
    const secret = secretSetting?.value || "";
    const signature = req.headers["x-zernio-signature"] as string | undefined;
    const rawBody = (req as any).rawBody || JSON.stringify(req.body || {});

    if (secret && !isValidWebhookSignature(rawBody, signature, secret)) {
      res.status(401).json({ ok: false });
      console.warn("[Zernio webhook] assinatura inválida — evento descartado");
      return;
    }

    const event = req.body?.event || req.body?.type;
    const payload = req.body?.payload || req.body?.data || req.body;
    if (!event) {
      res.status(400).json({ ok: false, error: "Evento ausente." });
      return;
    }

    const eventId = String(
      req.headers["x-zernio-event-id"] ||
        req.headers["x-late-event-id"] ||
        payload?.id ||
        crypto.createHash("sha256").update(rawBody).digest("hex")
    );

    const [record, created] = await ZernioWebhookEvent.findOrCreate({
      where: { eventId },
      defaults: {
        eventId,
        event: String(event),
        profileId: (payload?.profileId || payload?.account?.profileId || req.body?.account?.profileId) ? String(payload?.profileId || payload?.account?.profileId || req.body?.account?.profileId) : null,
        accountId: (payload?.accountId || payload?.account?.id || req.body?.account?.id) ? String(payload?.accountId || payload?.account?.id || req.body?.account?.id) : null,
        status: "received",
        payload: req.body
      }
    });

    res.status(200).json({ ok: true, duplicate: !created });
    if (!created) return;

    void processZernioWebhookEventSafely(record);

    console.log(
      `[Zernio webhook] evento=${event} profileId=${payload?.profileId || "-"}`
    );

    if (event === "account.connected" && record.profileId) {
      const setting = await CompanyChannelHubSetting.findOne({
        where: { zernioProfileId: record.profileId, active: true }
      });
      if (setting) {
        await syncHubConnections(setting.companyId);
        await setting.update({
          metadata: {
            ...(setting.metadata || {}),
            lastConnected: {
              platform: payload.platform,
              username: payload.username,
              accountId: payload.accountId,
              at: new Date().toISOString()
            }
          }
        });
      }
    }

    // TODO (próxima fase): event === "message.received" → resolver empresa
    // pelo profileId → FindOrCreateTicket (channel do hub) → CreateMessage
  } catch (error) {
    Sentry.captureException(error);
    console.error("[Zernio webhook] erro:", error);
    if (!res.headersSent) res.status(500).json({ ok: false });
  }
};


// Superadmin: últimos eventos recebidos do webhook do Zernio (diagnóstico).
// Mostra se o Zernio está chegando no backend, qual empresa foi resolvida
// pelo profileId e o erro de processamento, quando houver.
export const adminWebhookEvents = async (
  req: Request,
  res: Response
): Promise<Response> => {
  await ensureSuper(req);
  const limit = Math.min(200, Number(req.query.limit) || 50);

  const [events, settings, secretSetting] = await Promise.all([
    ZernioWebhookEvent.findAll({ order: [["createdAt", "DESC"]], limit }),
    CompanyChannelHubSetting.findAll({
      include: [{ model: Company, as: "company", attributes: ["id", "name"] }]
    }),
    Setting.findOne({ where: { companyId: 1, key: "zernioWebhookSecret" } })
  ]);

  const byProfile = new Map<string, { companyId: number; companyName: string }>();
  settings.forEach(setting => {
    if (setting.zernioProfileId) {
      byProfile.set(String(setting.zernioProfileId), {
        companyId: setting.companyId,
        companyName: (setting as any).company?.name || String(setting.companyId)
      });
    }
  });

  const backendUrl = String(process.env.BACKEND_URL || "").replace(/\/$/, "");

  return res.json({
    webhookUrl: backendUrl ? `${backendUrl}/webhook/zernio` : null,
    secretConfigured: Boolean(secretSetting?.value),
    knownProfiles: Array.from(byProfile.entries()).map(([profileId, info]) => ({ profileId, ...info })),
    events: events.map(event => {
      const payload: any = event.payload || {};
      const data = payload.payload || payload.data || payload;
      const account = payload.account || data?.account || {};
      const company = event.profileId ? byProfile.get(String(event.profileId)) : undefined;
      return {
        id: event.id,
        event: event.event,
        profileId: event.profileId,
        accountId: event.accountId,
        platform: account.platform || data?.platform || null,
        username: account.username || data?.username || null,
        status: event.status,
        errorMessage: event.errorMessage,
        companyName: company?.companyName || null,
        companyId: company?.companyId || null,
        createdAt: event.createdAt
      };
    })
  });
};
