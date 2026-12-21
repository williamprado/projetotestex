import Whatsapp from "../../models/Whatsapp";
import AppError from "../../errors/AppError";
import { GetSmtpSettingByCompany } from "../../helpers/GetSmtpSettingByCompany";

export interface ResolvedSmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  senderEmail: string;
  senderName: string;
  source: "channel" | "company";
}

// Campos do canal usados na resolução (permite testar valores ainda não salvos).
export type SmtpChannelLike = Pick<
  Whatsapp,
  | "companyId"
  | "name"
  | "emailAddress"
  | "emailDisplayName"
  | "emailUseCompanySmtp"
  | "emailSmtpHost"
  | "emailSmtpPort"
  | "emailSmtpSecure"
  | "emailSmtpUser"
  | "emailSmtpPassword"
>;

const hasOwnSmtp = (channel: SmtpChannelLike): boolean =>
  Boolean(
    channel.emailSmtpHost &&
      channel.emailSmtpUser &&
      channel.emailSmtpPassword &&
      channel.emailSmtpPort
  );

// Ordem: SMTP próprio do canal quando completo e o canal não pede o da
// empresa; senão SMTP da empresa (tela Sistema > SMTP, com fallbacks do
// superadmin). Um canal marcado "SMTP próprio" mas sem dados não pode travar
// o atendimento: cai no SMTP da empresa e só falha se não houver nenhum.
const ResolveSmtpConfigService = async (
  channel: SmtpChannelLike
): Promise<ResolvedSmtpConfig> => {
  const ownComplete = hasOwnSmtp(channel);

  if (!channel.emailUseCompanySmtp && ownComplete) {
    return {
      host: channel.emailSmtpHost,
      port: Number(channel.emailSmtpPort),
      secure: Boolean(channel.emailSmtpSecure),
      user: channel.emailSmtpUser,
      password: channel.emailSmtpPassword,
      senderEmail: channel.emailAddress || channel.emailSmtpUser,
      senderName: channel.emailDisplayName || channel.name,
      source: "channel"
    };
  }

  const smtpSetting = await GetSmtpSettingByCompany(Number(channel.companyId));
  if (smtpSetting) {
    return {
      host: smtpSetting.host,
      port: Number(smtpSetting.port),
      secure: Boolean(smtpSetting.secure),
      user: smtpSetting.user,
      password: smtpSetting.password,
      senderEmail: channel.emailAddress || smtpSetting.senderEmail,
      senderName: channel.emailDisplayName || smtpSetting.senderName || channel.name,
      source: "company"
    };
  }

  if (!channel.emailUseCompanySmtp && !ownComplete) {
    throw new AppError(
      "SMTP do canal de e-mail incompleto (host, porta, usuário e senha) e a empresa não tem SMTP configurado em Sistema > SMTP (E-mail).",
      400
    );
  }

  throw new AppError(
    "SMTP da empresa não configurado. Preencha Sistema > SMTP (E-mail) ou informe o SMTP próprio do canal.",
    400
  );
};

export default ResolveSmtpConfigService;
