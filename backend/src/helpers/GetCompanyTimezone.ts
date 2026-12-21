import Setting from "../models/Setting";
import logger from "../utils/logger";

// Fuso horário da empresa: configuração geral do sistema (Sistema >
// Configurações > Fuso horário), gravada em Settings com a chave "timezone".
// Todo módulo que precisa saber o que é "hoje", "mês atual" ou "horário
// comercial" da empresa deve ler daqui, nunca do fuso do servidor (UTC).

export const DEFAULT_TIMEZONE = "America/Sao_Paulo";
export const TIMEZONE_SETTING_KEY = "timezone";

export const isValidTimezone = (tz: unknown): tz is string => {
  if (typeof tz !== "string" || !tz.trim()) return false;
  try {
    // Lança RangeError para nomes IANA desconhecidos
    new Intl.DateTimeFormat("en-US", { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
};

export const getCompanyTimezone = async (companyId: number): Promise<string> => {
  if (!companyId) return DEFAULT_TIMEZONE;
  try {
    const setting = await Setting.findOne({
      where: { companyId, key: TIMEZONE_SETTING_KEY },
      attributes: ["value"]
    });
    const value = String(setting?.value || "").trim();
    return isValidTimezone(value) ? value : DEFAULT_TIMEZONE;
  } catch (err) {
    logger.warn(
      `[GetCompanyTimezone] falha ao ler fuso da empresa ${companyId}, usando ${DEFAULT_TIMEZONE}: ${err?.message || err}`
    );
    return DEFAULT_TIMEZONE;
  }
};

export default getCompanyTimezone;
