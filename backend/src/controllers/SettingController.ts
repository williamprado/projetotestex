import { legacyContent } from "../services/PublicSiteServices/SiteValidation";
import { Request, Response } from "express";
import { TIMEZONE_SETTING_KEY, isValidTimezone } from "../helpers/GetCompanyTimezone";
import {
  AUTENTIQUE_SANDBOX_SETTING,
  NFSE_URL_SETTING_KEY,
  SECRET_SETTING_KEYS
} from "../helpers/IntegrationSettings";
import { normalizeSafeUrl } from "../helpers/normalizeSafeUrl";
import { encrypt } from "../helpers/crypto";

import { getIO } from "../libs/socket";
import AppError from "../errors/AppError";

import { head } from "lodash";
import User from "../models/User";
import Company from "../models/Company";
import UpdateSettingService from "../services/SettingServices/UpdateSettingService";
import ListSettingsService from "../services/SettingServices/ListSettingsService";
import ListSettingsServiceOne from "../services/SettingServices/ListSettingsServiceOne";
import GetSettingService from "../services/SettingServices/GetSettingService";
import UpdateOneSettingService from "../services/SettingServices/UpdateOneSettingService";
import GetPublicSettingService from "../services/SettingServices/GetPublicSettingService";
import { getMaskedSecret } from "../services/AIProviderService/AIProviderService";
import { SIDEBAR_WHITELABEL_KEYS, normalizeSidebarColor } from "../helpers/SidebarWhitelabelSettings";

const GLOBAL_COMMUNICATION_SETTING_KEYS = new Set([
  "smtpHost", "smtpPort", "smtpUser", "smtpPass", "smtpFrom", "smtpFromName", "smtpSecure",
  "welcomeEmailText", "welcomeWhatsappText", "welcomeWhatsappId", "passwordRecoveryWhatsappText",
  "supportWhatsappNumber"
]);

type LogoRequest = {
  mode: string;
  typeArch?: string;
};

type PrivateFileRequest = {
  settingKey: string;
};

export const ensureGlobalSidebarWhitelabelWrite = (isSuperAdmin: boolean, key: string, value: unknown): string | null => {
  if (!SIDEBAR_WHITELABEL_KEYS.includes(key)) return null;
  if (!isSuperAdmin) throw new AppError("ERR_NO_PERMISSION", 403);
  const color = normalizeSidebarColor(value);
  if (!color) throw new AppError("ERR_INVALID_SIDEBAR_COLOR", 400);
  return color;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;

  // if (req.user.profile !== "admin") {
  //   throw new AppError("ERR_NO_PERMISSION", 403);
  // }

  const settings = (await ListSettingsService({ companyId })) || [];

  const maskedSettings = settings.map(setting => {
    if (SECRET_SETTING_KEYS.includes(setting.key)) {
      const payload = setting.toJSON() as Record<string, any>;
      payload.value = getMaskedSecret(setting.value);
      return payload;
    }
    return setting;
  });

  return res.status(200).json(maskedSettings);
};

export const showOne = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { settingKey: key } = req.params;

  console.log("|======== GetPublicSettingService ========|")
  console.log("key", key)
  console.log("|=========================================|")

  
  const settingsTransfTicket = await ListSettingsServiceOne({ companyId: companyId, key: key });

  if (SECRET_SETTING_KEYS.includes(key) && settingsTransfTicket?.[0]) {
    const payload = settingsTransfTicket[0].toJSON() as Record<string, any>;
    payload.value = getMaskedSecret(settingsTransfTicket[0].value);
    return res.status(200).json(payload);
  }

  return res.status(200).json(settingsTransfTicket);
};

export const saveLegacyLandingSetting = async (req: Request, key: string, value: unknown): Promise<any> => {
  const user = await User.findByPk(req.user.id, { attributes: ["super", "companyId"] });
  if (user?.super !== true) throw new AppError("ERR_NO_PERMISSION", 403);
  let normalized: string;
  if (key === "landingPageContent") {
    if (typeof value !== "string" || value.length > 250000) throw new AppError("Conteúdo inválido ou acima do limite.", 400);
    let parsed: any;
    try { parsed = JSON.parse(value); } catch { throw new AppError("JSON da página inválido.", 400); }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new AppError("Conteúdo da página inválido.", 400);
    normalized = JSON.stringify(legacyContent(parsed));
  } else {
    if (!["enabled", "disabled"].includes(String(value))) throw new AppError("Estado da página inválido.", 400);
    normalized = String(value);
  }
  return UpdateSettingService({ key, value: normalized, companyId: user.companyId });
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {

  if (req.user.profile !== "admin") {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }
  invalidatePublicSettingsCache();

  const { settingKey: key } = req.params;
  const { value } = req.body;
  if (["landingPageContent", "landingEnabled"].includes(key)) {
    return res.status(200).json(await saveLegacyLandingSetting(req, key, value));
  }
  let { companyId } = req.user;
  const sidebarWhitelabelRequest = SIDEBAR_WHITELABEL_KEYS.includes(key);
  const globalCommunicationRequest = GLOBAL_COMMUNICATION_SETTING_KEYS.has(key);
  const requestUser = sidebarWhitelabelRequest || globalCommunicationRequest
    ? await User.findByPk(req.user.id, { attributes: ["super"] })
    : null;
  if (globalCommunicationRequest) {
    if (!requestUser?.super) throw new AppError("ERR_NO_PERMISSION", 403);
    companyId = 1;
  }
  const globalSidebarColor = ensureGlobalSidebarWhitelabelWrite(Boolean(requestUser?.super), key, value);
  if (globalSidebarColor) {
    const setting = await UpdateSettingService({ key, value: globalSidebarColor, companyId: 1 });
    return res.status(200).json(setting);
  }

  // Fuso horário da empresa: só aceita nome IANA válido (ex.: America/Sao_Paulo)
  if (key === TIMEZONE_SETTING_KEY && !isValidTimezone(value)) {
    throw new AppError("ERR_INVALID_TIMEZONE", 400);
  }

  // URL do emissor de NFS-e: só http(s); vazio volta para o padrão (gov.br)
  let nextValue = value;
  if (globalCommunicationRequest) {
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
      throw new AppError("ERR_INVALID_SETTING_VALUE", 400);
    }
    const stringValue = String(value).trim();
    if (["welcomeEmailText", "welcomeWhatsappText", "passwordRecoveryWhatsappText"].includes(key) && stringValue.length > 5000) {
      throw new AppError("ERR_SETTING_VALUE_TOO_LONG", 400);
    }
    if (key === "smtpPass" && stringValue.length > 1024) throw new AppError("ERR_INVALID_SETTING_VALUE", 400);
    if (key === "smtpPort" && (!/^\d{1,5}$/.test(stringValue) || Number(stringValue) < 1 || Number(stringValue) > 65535)) {
      throw new AppError("ERR_INVALID_SMTP_PORT", 400);
    }
    if (key === "welcomeWhatsappId" && stringValue && !/^\d+$/.test(stringValue)) {
      throw new AppError("ERR_INVALID_WHATSAPP_ID", 400);
    }
    if (key === "supportWhatsappNumber") {
      const digits = stringValue.replace(/\D/g, "");
      if (digits && (digits.length < 8 || digits.length > 15)) throw new AppError("ERR_INVALID_SUPPORT_PHONE", 400);
      nextValue = digits;
    }
    if (key === "smtpSecure") nextValue = value === true || stringValue.toLowerCase() === "true" ? "true" : "false";
  }
  if (key === NFSE_URL_SETTING_KEY) {
    const trimmed = String(value || "").trim();
    if (trimmed) {
      const safe = normalizeSafeUrl(trimmed);
      if (!safe) throw new AppError("ERR_INVALID_URL", 400);
      nextValue = safe;
    } else {
      nextValue = "";
    }
  }

  if (key === AUTENTIQUE_SANDBOX_SETTING) {
    nextValue = value === "enabled" || value === "true" || value === true ? "enabled" : "disabled";
  }

  // Segredos: a tela recebe o valor mascarado (abcd********wxyz); se ele
  // voltar sem alteração, mantém o que está salvo em vez de gravar a máscara.
  if ((SECRET_SETTING_KEYS.includes(key) && typeof value === "string" && value.includes("****")) || (key === "smtpPass" && !String(value || "").trim())) {
    const current = await ListSettingsServiceOne({ companyId, key });
    const payload = current?.[0] ? (current[0].toJSON() as Record<string, any>) : { key, value: "" };
    payload.value = getMaskedSecret(current?.[0]?.value);
    return res.status(200).json(payload);
  }

  if (key === "smtpPass" && typeof nextValue === "string" && nextValue) {
    nextValue = encrypt(nextValue.trim());
  }

  const setting = await UpdateSettingService({
    key,
    value: typeof nextValue === "string" ? nextValue.trim() : nextValue,
    companyId
  });

  // When a company saves their own API key with a real value, mark them as using "own" mode
  // so resolveAIProviderConfig picks up the key they just saved.
  const AI_KEY_FIELDS = ["openaiApiKey", "geminiApiKey"];
  if (AI_KEY_FIELDS.includes(key) && value && value.trim() && !value.includes("****")) {
    await Company.update({ aiUsageMode: "own" }, { where: { id: companyId } }).catch(() => undefined);
  }

  // Segredos nunca saem em claro: nem na resposta, nem no evento de socket
  // (que chega a todos os usuários da empresa).
  let responsePayload: any = setting;
  if (SECRET_SETTING_KEYS.includes(key) && setting) {
    const payload = setting.toJSON() as Record<string, any>;
    payload.value = getMaskedSecret(setting.value);
    responsePayload = payload;
  }

  const io = getIO();
  io.of(String(companyId))
  .emit(`company-${companyId}-settings`, {
    action: "update",
    setting: responsePayload
  });

  return res.status(200).json(responsePayload);
};

export const getSetting = async (
  req: Request,
  res: Response): Promise<Response> => {

  const { settingKey: key } = req.params;
  if (key === "qwenApiKey") throw new AppError("ERR_NO_PERMISSION", 403);

  const setting = await GetSettingService({ key });

  return res.status(200).json(setting);

}

export const updateOne = async (
  req: Request,
  res: Response
): Promise<Response> => {

  const { settingKey: key } = req.params;
  if (key === "qwenApiKey") throw new AppError("ERR_NO_PERMISSION", 403);
  invalidatePublicSettingsCache();
  const { value } = req.body;
  if (["landingPageContent", "landingEnabled"].includes(key)) {
    return res.status(200).json(await saveLegacyLandingSetting(req, key, value));
  }
  let { companyId } = req.user;
  const sidebarWhitelabelRequest = SIDEBAR_WHITELABEL_KEYS.includes(key);
  const globalCommunicationRequest = GLOBAL_COMMUNICATION_SETTING_KEYS.has(key);
  const requestUser = sidebarWhitelabelRequest || globalCommunicationRequest
    ? await User.findByPk(req.user.id, { attributes: ["super"] })
    : null;
  if (globalCommunicationRequest) {
    if (!requestUser?.super) throw new AppError("ERR_NO_PERMISSION", 403);
    companyId = 1;
  }
  const globalSidebarColor = ensureGlobalSidebarWhitelabelWrite(Boolean(requestUser?.super), key, value);

  if (globalCommunicationRequest && key === "smtpPass" && (typeof value === "string" && value.includes("****") || !String(value || "").trim())) {
    const current = await ListSettingsServiceOne({ companyId: 1, key });
    const payload = current?.[0] ? (current[0].toJSON() as Record<string, any>) : { key, value: "" };
    payload.value = getMaskedSecret(current?.[0]?.value);
    return res.status(200).json(payload);
  }
  if (globalCommunicationRequest && ["welcomeEmailText", "welcomeWhatsappText", "passwordRecoveryWhatsappText"].includes(key) && String(value || "").length > 5000) {
    throw new AppError("ERR_SETTING_VALUE_TOO_LONG", 400);
  }
  if (globalCommunicationRequest && key === "supportWhatsappNumber") {
    const digits = String(value || "").replace(/\D/g, "");
    if (digits && (digits.length < 8 || digits.length > 15)) throw new AppError("ERR_INVALID_SUPPORT_PHONE", 400);
  }
  if (globalCommunicationRequest && key === "smtpPass" && value) {
    const setting = await UpdateSettingService({ key, value: encrypt(String(value).trim()), companyId: 1 });
    return res.status(200).json({ ...(setting?.toJSON() || { key }), value: getMaskedSecret(String(setting?.value || "")) });
  }

  const setting = globalSidebarColor
    ? await UpdateSettingService({ key, value: globalSidebarColor, companyId: 1 })
    : globalCommunicationRequest
      ? await UpdateSettingService({
        key,
        value: key === "supportWhatsappNumber" ? String(value || "").replace(/\D/g, "") : String(value ?? "").trim(),
        companyId: 1
      })
      : await UpdateOneSettingService({ key, value });

  return res.status(200).json(setting); 
};

// Cache em memória para /public-settings: são settings públicas de branding
// (mudam raramente) e a rota é servida a todo visitante — incluindo telas de
// login que eventualmente disparem muitas requisições. Cache curto absorve o
// tráfego sem martelar o banco. Invalidado em qualquer write de settings.
const PUBLIC_SETTINGS_TTL_MS = 30_000;
const publicSettingsCache = new Map<string, { value: unknown; expiresAt: number }>();

const invalidatePublicSettingsCache = (): void => {
  publicSettingsCache.clear();
};

export const publicShow = async (req: Request, res: Response): Promise<Response> => {
  const { settingKey: key } = req.params;
  const now = Date.now();
  const cached = publicSettingsCache.get(key);
  if (cached && cached.expiresAt > now) {
    return res.status(200).json(cached.value);
  }

  const settingValue = await GetPublicSettingService({ key });
  // Bound: a rota não passa mais pelo rate limiter global — sem bound, flood
  // de chaves aleatórias cresceria o Map sem limite (memory DoS).
  if (publicSettingsCache.size < 500) {
    publicSettingsCache.set(key, { value: settingValue, expiresAt: now + PUBLIC_SETTINGS_TTL_MS });
  }

  return res.status(200).json(settingValue);
};

export const storeLogo = async (req: Request, res: Response): Promise<Response> => {
  const file = req.file as Express.Multer.File;
  const { mode, typeArch }: LogoRequest = req.body;
  const { companyId } = req.user;
  const validModes = [ "Light", "Dark", "Favicon", "Loading", "Image", "image-1", "image-2", "image-3" ];

  console.log("|=============== storeLogo  ==============|", storeLogo)

  if ( validModes.indexOf(mode) === -1 ) {
    return res.status(406);
  }

  if (file && file.mimetype.startsWith("image/")) {
    let settingKey;
    
    // Se for imagem de dashboard
    if (typeArch === "dashboard") {
      settingKey = `dashboardImage${mode.replace("image-", "")}`;
    } 
    // Se for imagem de termos
    else if (typeArch === "terms") {
      settingKey = "termsImage";
    }
    // Logo normal
    else {
      settingKey = `appLogo${mode}`;
    }
    
    const setting = await UpdateSettingService({
      key: settingKey,
      value: file.filename,
      companyId
    });
    invalidatePublicSettingsCache();

    return res.status(200).json(setting.value);
  }
  
  return res.status(406);
}

export const deleteDashboardImage = async (req: Request, res: Response): Promise<Response> => {
  const { index } = req.params;
  const { companyId } = req.user;
  
  try {
    // Find and delete setting from database
    const Setting = require("../models/Setting").default;
    await Setting.destroy({
      where: {
        key: `dashboardImage${index}`,
        companyId
      }
    });
    
    // Delete physical file
    const fs = require('fs');
    const path = require('path');
    const filePath = path.join(__dirname, '..', '..', '..', 'public', `dashboard-image-${index}.png`);
    
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    
    return res.status(200).json({ message: "Imagem excluída com sucesso" });
  } catch (err) {
    console.error("Erro ao excluir imagem:", err);
    return res.status(500).json({ error: "Erro ao excluir imagem" });
  }
}

export const certUpload = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { body } = req.body;
  const { companyId } = req.user;

  const userId = req.user.id;
  const requestUser = await User.findByPk(userId);

  if (requestUser.super === false) {
    throw new AppError("você nao tem permissão para esta ação!");
  }

  if (req.user.profile !== "admin") {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }

  if (companyId !== 1) {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }

  const files = req.files as Express.Multer.File[];
  const file = head(files);
  console.log(file);
  return res.send({ mensagem: "Arquivo Anexado" });
};

export const storePrivateFile = async (req: Request, res: Response): Promise<Response> => {
  const file = req.file as Express.Multer.File;
  const { settingKey }: PrivateFileRequest = req.body;
  const { companyId } = req.user;


  console.log("|=============== storePrivateFile  ==============|", storeLogo)

  const setting = await UpdateSettingService({
    key: `_${settingKey}`,
    value: file.filename,
    companyId
  });
  
  return res.status(200).json(setting.value);
}
