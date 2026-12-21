import User from "../../models/User";
import Setting from "../../models/Setting";
import { createHash } from "crypto";
import { createTransporterFromConfig } from "../SmtpServices/smtpService";
import { GetSmtpSettingByCompany } from "../../helpers/GetSmtpSettingByCompany";
import logger from "../../utils/logger";
import sendRecoveryWhatsApp from "./SendRecoveryWhatsApp";
import { renderPasswordRecoveryEmail } from "./PasswordRecoveryMessage";

const SUPERADMIN_COMPANY_ID = 1;
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;

const SendMail = async (email: string, tokenSenha: string): Promise<boolean> => {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ where: { email: normalizedEmail } });
  if (!user) return false;

  const tokenHash = createHash("sha256").update(tokenSenha).digest("hex");
  const [updated] = await User.update(
    {
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS)
    },
    { where: { id: user.id } }
  );
  if (!updated) return false;

  let emailSent = false;
  try {
    const smtpConfig = await GetSmtpSettingByCompany(SUPERADMIN_COMPANY_ID);
    if (smtpConfig) {
      const settings = await Setting.findAll({
        where: { companyId: 1, key: ["appName", "supportWhatsappNumber"] }
      });
      const appName = String(settings.find(row => row.key === "appName")?.value || "Sistema");
      const supportWhatsappNumber = String(settings.find(row => row.key === "supportWhatsappNumber")?.value || "");
      const transporter = createTransporterFromConfig({
        host: smtpConfig.host,
        port: smtpConfig.port,
        secure: smtpConfig.secure,
        user: smtpConfig.user,
        password: smtpConfig.password
      });
      await transporter.sendMail({
        from: {
          name: smtpConfig.senderName || appName,
          address: smtpConfig.senderEmail || smtpConfig.user
        },
        to: normalizedEmail,
        subject: `Redefinição de senha — ${appName}`,
        html: renderPasswordRecoveryEmail({
          appName,
          token: tokenSenha,
          supportWhatsappNumber
        })
      });
      emailSent = true;
    }
  } catch (error: any) {
    logger.error(
      { errorCode: error?.code || "SMTP_SEND_FAILED" },
      "[PasswordRecovery] falha ao enviar e-mail pelo SMTP global"
    );
  }

  const whatsappSent = await sendRecoveryWhatsApp(user, tokenSenha);
  if (emailSent || whatsappSent) return true;

  await User.update(
    { passwordResetTokenHash: null, passwordResetExpiresAt: null },
    { where: { id: user.id, passwordResetTokenHash: tokenHash } }
  );
  logger.warn("[PasswordRecovery] nenhum canal global de entrega configurado ou disponível");
  return false;
};

export default SendMail;
