import Company from "../../models/Company";
import Setting from "../../models/Setting";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import { getWbot } from "../../libs/wbot";
import { DEFAULT_RECOVERY_WHATSAPP_TEXT, replaceMessageVariables } from "./PasswordRecoveryMessage";

const normalizeWhatsAppJid = (rawPhone?: string): string | null => {
  let digits = String(rawPhone || "").replace(/\D/g, "");
  if (!digits) return null;
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith("55")) digits = `55${digits}`;
  if (digits.length < 10 || digits.length > 15) return null;
  return `${digits}@s.whatsapp.net`;
};

export default async function sendRecoveryWhatsApp(user: User, token: string): Promise<boolean> {
  try {
    const settings = await Setting.findAll({
      where: { companyId: 1, key: ["welcomeWhatsappId", "passwordRecoveryWhatsappText", "appName"] }
    });
    const selectedId = Number(settings.find(row => row.key === "welcomeWhatsappId")?.value);
    if (!Number.isInteger(selectedId) || selectedId < 1) return false;

    const [channel, company] = await Promise.all([
      Whatsapp.findOne({ where: { id: selectedId, companyId: 1, status: "CONNECTED" } }),
      Company.findByPk(user.companyId, { attributes: ["name"] })
    ]);
    const jid = normalizeWhatsAppJid(user.phone);
    if (!channel || !jid) return false;

    const template = settings.find(row => row.key === "passwordRecoveryWhatsappText")?.value || DEFAULT_RECOVERY_WHATSAPP_TEXT;
    const body = replaceMessageVariables(template, {
      nome: String(user.name || ""),
      codigo: token,
      empresa: String(company?.name || ""),
      sistema: String(settings.find(row => row.key === "appName")?.value || "Sistema")
    });
    if (!body.trim()) return false;

    await getWbot(channel.id).sendMessage(jid, { text: body }, { createChat: false } as any);
    return true;
  } catch {
    // Keep the public forgot-password response generic and avoid logging tokens or phone numbers.
    return false;
  }
}
