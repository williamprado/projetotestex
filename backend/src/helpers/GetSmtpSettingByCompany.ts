import SmtpSetting from "../models/SmtpSetting";
import Setting from "../models/Setting";
import { decrypt } from "./crypto";

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  secure: boolean;
  senderName: string;
  senderEmail: string;
  source?: "smtp_setting" | "whitelabel" | "env";
}

const SUPERADMIN_COMPANY_ID = 1;

// SMTP do superadmin configurado em White Label (Settings da empresa 1:
// smtpHost, smtpPort, smtpUser, smtpPass, smtpFrom). É o que a tela do
// superadmin chama de "SMTP" e serve de remetente dos e-mails do sistema
// (cadastro, boas-vindas, recuperação de senha).
async function getWhitelabelSmtp(): Promise<SmtpConfig | null> {
  try {
    const rows = await Setting.findAll({
      where: {
        companyId: SUPERADMIN_COMPANY_ID,
        key: ["smtpHost", "smtpPort", "smtpUser", "smtpPass", "smtpFrom", "smtpFromName", "smtpSecure"]
      }
    });
    const get = (key: string) => String(rows.find(r => r.key === key)?.value || "").trim();
    const host = get("smtpHost");
    const user = get("smtpUser");
    const storedPassword = get("smtpPass");
    const password = storedPassword.includes(":") ? decrypt(storedPassword) : storedPassword;
    if (!host || !user || !password) return null;
    const port = parseInt(get("smtpPort"), 10) || 587;
    const from = get("smtpFrom") || user;
    return {
      host,
      port,
      user,
      password,
      secure: port === 465 || get("smtpSecure") === "true",
      senderName: get("smtpFromName") || from,
      senderEmail: from,
      source: "whitelabel"
    };
  } catch {
    return null;
  }
}

async function hasWhitelabelSmtpSettings(): Promise<boolean> {
  try {
    return (await Setting.count({
      where: {
        companyId: SUPERADMIN_COMPANY_ID,
        key: ["smtpHost", "smtpPort", "smtpUser", "smtpPass", "smtpFrom", "smtpFromName", "smtpSecure"]
      }
    })) > 0;
  } catch {
    return false;
  }
}

/**
 * Obtém as configurações SMTP da empresa.
 * A configuração de Settings (White Label) é canônica para o Super Admin,
 * incluindo quando existe uma linha legada em SmtpSettings. Outros tenants
 * continuam usando seu próprio modelo SmtpSetting.
 */
export async function GetSmtpSettingByCompany(companyId: number): Promise<SmtpConfig | null> {
  try {
    if (Number(companyId) === SUPERADMIN_COMPANY_ID) {
      const whitelabel = await getWhitelabelSmtp();
      if (whitelabel) return whitelabel;
      if (await hasWhitelabelSmtpSettings()) return null;
    }

    const smtp = await SmtpSetting.findOne({ where: { companyId } });

    if (smtp && smtp.host && smtp.user && smtp.password) {
      return {
        host: smtp.host,
        port: smtp.port || 587,
        user: smtp.user,
        password: smtp.password, // getter já decripta
        secure: smtp.secure ?? false,
        senderName: smtp.senderName || smtp.user,
        senderEmail: smtp.senderEmail || smtp.user,
        source: "smtp_setting"
      };
    }
  } catch (err) {
    // fallback abaixo
  }

  // Fallback para variáveis de ambiente globais
  if (process.env.MAIL_HOST && process.env.MAIL_USER && process.env.MAIL_PASS) {
    return {
      host: process.env.MAIL_HOST,
      port: parseInt(process.env.MAIL_PORT || "465"),
      user: process.env.MAIL_USER,
      password: process.env.MAIL_PASS,
      secure: parseInt(process.env.MAIL_PORT || "465") === 465,
      senderName: process.env.MAIL_FROM || process.env.MAIL_USER,
      senderEmail: process.env.MAIL_FROM || process.env.MAIL_USER,
      source: "env"
    };
  }

  return null;
}
