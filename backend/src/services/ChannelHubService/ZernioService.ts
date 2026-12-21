import axios, { AxiosInstance } from "axios";
import crypto from "crypto";
import AppError from "../../errors/AppError";
import CompanyChannelHubSetting from "../../models/CompanyChannelHubSetting";
import logger from "../../utils/logger";

// Hub de canais Zernio (docs.zernio.com) — cada EMPRESA tem a própria conta/
// API key do Zernio (cadastrada pelo superadmin no módulo API Canais).
// Camadas do Zernio: profile (container da empresa) > accounts (canais
// conectados: instagram/whatsapp/facebook...).

const ZERNIO_BASE_URL = process.env.ZERNIO_BASE_URL || "https://zernio.com/api/v1";

export const HUB_CHANNELS = ["whatsapp", "instagram", "facebook", "tiktok"] as const;
export type HubChannel = (typeof HUB_CHANNELS)[number];

const client = (apiKey: string): AxiosInstance =>
  axios.create({
    baseURL: ZERNIO_BASE_URL,
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    timeout: 30000
  });

export const getCompanyHubSetting = async (
  companyId: number,
  settingId?: number
): Promise<CompanyChannelHubSetting | null> =>
  CompanyChannelHubSetting.findOne({
    where: { companyId, active: true, ...(settingId ? { id: settingId } : {}) },
    order: [["id", "ASC"]]
  });

export const getCompanyHubSettings = (companyId: number) =>
  CompanyChannelHubSetting.findAll({ where: { companyId, active: true }, order: [["id", "ASC"]] });

// Account IDs belong to one credential. Never guess a key when there are several.
export const getAccountHubSetting = async (companyId: number, accountId: string) => {
  const { default: Whatsapp } = await import("../../models/Whatsapp");
  const connection = await Whatsapp.findOne({ where: { companyId, zernioAccountId: accountId } });
  if (connection?.channelHubSettingId) {
    const setting = await getCompanyHubSetting(companyId, connection.channelHubSettingId);
    if (!setting) throw new AppError("Configuração deste canal está inativa ou foi removida.", 400);
    return setting;
  }
  const settings = await getCompanyHubSettings(companyId);
  for (const setting of settings) {
    const accounts = await listAccounts(setting).catch(() => []);
    if (accounts.some(account => String(account._id || account.id) === accountId)) {
      if (connection) await connection.update({ channelHubSettingId: setting.id });
      return setting;
    }
  }
  throw new AppError("Conta não pertence a uma configuração ativa desta empresa.", 404);
};

const profileNameFor = (setting: CompanyChannelHubSetting): string =>
  `empresa-${setting.companyId}`;

const extractProfileId = (profile: any): string =>
  String(profile?._id || profile?.id || "").trim();

// Procura o profile da empresa pelo nome (GET /profiles?name=, filtro exato).
// Devolve "" quando não existe. Usado antes de criar e ao receber 409.
const findProfileByName = async (
  setting: CompanyChannelHubSetting
): Promise<string> => {
  const name = profileNameFor(setting);
  try {
    const { data } = await client(setting.apiKey).get("/profiles", {
      params: { name, include_over_limit: true, limit: 50 }
    });
    const list: any[] = data?.profiles || data?.data || (Array.isArray(data) ? data : []);
    const exact = list.find(item => String(item?.name || "") === name);
    return extractProfileId(exact || (list.length === 1 ? list[0] : null));
  } catch (err: any) {
    logger.warn(
      `[Zernio] falha ao listar profiles companyId=${setting.companyId}: ${err?.message}`
    );
    return "";
  }
};

// Garante o profile Zernio da empresa. Reaproveita um profile já existente
// com o nome "empresa-<id>" (o Zernio devolve 409 ao tentar criar de novo:
// acontece quando a API Canais é reconfigurada e o id local se perde) e só
// cria quando não há nenhum.
export const ensureProfile = async (
  setting: CompanyChannelHubSetting
): Promise<string> => {
  if (setting.zernioProfileId) return setting.zernioProfileId;

  const existingId = await findProfileByName(setting);
  if (existingId) {
    logger.info(
      `[Zernio] profile existente reaproveitado companyId=${setting.companyId} profileId=${existingId}`
    );
    await setting.update({ zernioProfileId: existingId });
    return existingId;
  }

  try {
    const { data } = await client(setting.apiKey).post("/profiles", {
      name: profileNameFor(setting)
    });
    const profileId = extractProfileId(data?.profile || data);
    if (!profileId) {
      throw new Error("Zernio não retornou o id do profile.");
    }
    await setting.update({ zernioProfileId: profileId });
    return profileId;
  } catch (err: any) {
    const status = Number(err?.response?.status || 0);

    // 409 = nome já em uso: o Zernio informa o id do profile existente.
    if (status === 409) {
      const conflictId =
        extractProfileId({ _id: err?.response?.data?.existingProfileId }) ||
        extractProfileId({ _id: err?.response?.data?.details?.existingProfileId }) ||
        extractProfileId({ _id: err?.response?.data?.error?.existingProfileId }) ||
        (await findProfileByName(setting));
      if (conflictId) {
        logger.info(
          `[Zernio] profile em conflito reaproveitado companyId=${setting.companyId} profileId=${conflictId}`
        );
        await setting.update({ zernioProfileId: conflictId });
        return conflictId;
      }
    }

    const message =
      err?.response?.data?.message || err?.message || "erro desconhecido";
    logger.error(`[Zernio] falha ao criar profile companyId=${setting.companyId}: ${message}`);
    if (status === 409) {
      throw new AppError(
        "[Zernio] Já existe um profile com este nome na conta Zernio, mas não foi possível identificá-lo. Verifique a chave da API Canais desta empresa.",
        409
      );
    }
    throw new AppError(`[Zernio] ${message}`, status || 502);
  }
};

// Lista as contas conectadas do profile da empresa
export const listAccounts = async (
  setting: CompanyChannelHubSetting
): Promise<any[]> => {
  const profileId = await ensureProfile(setting);
  try {
    const { data } = await client(setting.apiKey).get("/accounts", {
      params: { profileId }
    });
    return data?.accounts || data?.data || (Array.isArray(data) ? data : []);
  } catch (err: any) {
    logger.warn(`[Zernio] falha ao listar contas companyId=${setting.companyId}: ${err?.message}`);
    throw new AppError("Não foi possível consultar as contas desta configuração Zernio.", 502);
  }
};

// Obtém o authUrl de conexão do canal. O endpoint /connect/{platform} do
// Zernio NÃO redireciona: responde JSON { authUrl, state } — buscamos
// server-side e devolvemos só o authUrl da Meta ao frontend (o usuário nunca
// vê link do Zernio; o popup abre direto no OAuth do Instagram/Facebook).
export const getConnectAuthUrl = async (
  setting: CompanyChannelHubSetting,
  platform: HubChannel,
  profileId: string,
  redirectUrl: string
): Promise<string> => {
  try {
    const { data } = await client(setting.apiKey).get(`/connect/${platform}`, {
      params: {
        profileId,
        redirect_url: redirectUrl,
        apiKey: setting.apiKey
      }
    });
    const authUrl = data?.authUrl || data?.auth_url || data?.url;
    if (!authUrl) {
      throw new Error("Zernio não retornou o authUrl de conexão.");
    }
    return String(authUrl);
  } catch (err: any) {
    const message =
      err?.response?.data?.message || err?.message || "erro desconhecido";
    logger.error(`[Zernio] falha no connect ${platform} companyId=${setting.companyId}: ${message}`);
    throw new AppError(`[Zernio] ${message}`, err?.response?.status || 502);
  }
};

// Desconecta a conta no Zernio: DELETE /accounts/{accountId} (id no caminho,
// sem query). Chamar "/accounts" com accountId na query devolvia 405, porque
// essa rota só aceita GET. Conta já desconectada responde 404 e é tratada
// como sucesso, para o espelho local poder ser limpo mesmo assim.
export const disconnectAccount = async (
  setting: CompanyChannelHubSetting,
  accountId: string
): Promise<{ alreadyDisconnected: boolean }> => {
  const cleanId = String(accountId || "").trim();
  if (!cleanId) {
    throw new AppError("Conta do hub não informada.", 400);
  }
  try {
    await client(setting.apiKey).delete(`/accounts/${encodeURIComponent(cleanId)}`);
    return { alreadyDisconnected: false };
  } catch (err: any) {
    const status = Number(err?.response?.status || 0);
    if (status === 404) {
      logger.warn(
        `[Zernio] conta ${cleanId} já estava desconectada no hub (companyId=${setting.companyId})`
      );
      return { alreadyDisconnected: true };
    }
    const message = err?.response?.data?.message || err?.message;
    logger.error(
      `[Zernio] falha ao desconectar conta ${cleanId} companyId=${setting.companyId}: ${message}`
    );
    throw new AppError(`[Zernio] ${message}`, status || 502);
  }
};

// Valida a assinatura HMAC-SHA256 do webhook (header X-Zernio-Signature =
// hex do HMAC do corpo bruto com o webhook secret)
export const isValidWebhookSignature = (
  rawBody: string | Buffer,
  signature: string | undefined,
  secret: string
): boolean => {
  if (!secret) return true; // sem secret configurado, aceita (dev)
  if (!signature) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected),
      Buffer.from(String(signature).toLowerCase())
    );
  } catch {
    return false;
  }
};
