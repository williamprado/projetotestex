import Setting from "../../models/Setting";
import logger from "../../utils/logger";
import { GetSmtpSettingByCompany } from "../../helpers/GetSmtpSettingByCompany";
import { createTransporter } from "../SmtpServices/smtpService";
import { replaceVariables } from "../../helpers/SendMailWithSettings";

// E-mail de confirmação do cadastro público. Sai sempre pelo SMTP do
// superadmin (empresa 1: página SMTP ou Whitelabel). Se o superadmin tiver
// escrito um texto em "Mensagens de boas-vindas", ele é usado com as
// variáveis {nome}, {email}, {empresa}, {plano}, {diasTeste},
// {dataVencimento}, {link}, {sistema}; senão vai o template padrão abaixo.

export interface SignupConfirmationData {
  nome: string;
  email: string;
  empresa: string;
  telefone?: string;
  plano: string;
  senha?: string;
  diasTeste: number;
  dataVencimento: string;
  link: string;
  sistema: string;
  customText?: string;
  supportWhatsappNumber?: string;
}

export interface SignupEmailResult {
  sent: boolean;
  error?: string;
  source?: string;
}

const escapeHtml = (value: unknown): string =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const buildSignupConfirmationHtml = (data: SignupConfirmationData): string => {
  const sistema = escapeHtml(data.sistema);
  const nome = escapeHtml(data.nome);
  const link = data.link ? escapeHtml(data.link) : "";
  const supportNumber = String(data.supportWhatsappNumber || "").replace(/\D/g, "");
  const supportLink = supportNumber.length >= 8 && supportNumber.length <= 15
    ? `<p style="margin:18px 0 0;">Precisa de ajuda? <a href="https://wa.me/${supportNumber}" rel="noopener noreferrer" style="color:#0b6b52;">Fale com nosso suporte pelo WhatsApp</a>.</p>`
    : "";
  return `<!DOCTYPE html>
<html lang="pt-BR">
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f1f5f9;padding:32px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 8px 24px rgba(15,23,42,0.08);">
        <tr><td style="background:#0b6b52;padding:28px 32px;color:#ffffff;">
          <div style="font-size:13px;letter-spacing:1px;text-transform:uppercase;opacity:0.85;">${sistema}</div>
          <div style="font-size:24px;font-weight:700;margin-top:6px;">Sua conta foi criada 🎉</div>
        </td></tr>
        <tr><td style="padding:28px 32px;font-size:15px;line-height:1.6;">
          <p style="margin:0 0 14px;">Olá, <strong>${nome}</strong>!</p>
          <p style="margin:0 0 14px;">Seu cadastro no <strong>${sistema}</strong> foi confirmado. Você tem <strong>${data.diasTeste} dias de teste gratuito</strong>, válidos até <strong>${escapeHtml(data.dataVencimento)}</strong>. Nesse período você não paga nada.</p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin:18px 0;">
            <tr><td style="padding:16px 18px;font-size:14px;line-height:1.7;">
              <div><span style="color:#64748b;">Empresa:</span> <strong>${escapeHtml(data.empresa)}</strong></div>
              <div><span style="color:#64748b;">E-mail de acesso:</span> <strong>${escapeHtml(data.email)}</strong></div>
              <div><span style="color:#64748b;">Plano:</span> <strong>${escapeHtml(data.plano)}</strong></div>
              <div><span style="color:#64748b;">Teste válido até:</span> <strong>${escapeHtml(data.dataVencimento)}</strong></div>
              <div><span style="color:#64748b;">Senha:</span> a que você definiu no cadastro</div>
            </td></tr>
          </table>
          ${link ? `<p style="text-align:center;margin:22px 0;"><a href="${link}" style="display:inline-block;background:#0b6b52;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 28px;border-radius:10px;">Acessar o ${sistema}</a></p>
          <p style="margin:0 0 14px;font-size:13px;color:#64748b;text-align:center;">Ou copie e cole no navegador: ${link}</p>` : ""}
          <p style="margin:18px 0 0;">Próximos passos: conecte seu WhatsApp, cadastre sua equipe e comece a atender.</p>${supportLink}
        </td></tr>
        <tr><td style="padding:16px 32px;background:#f8fafc;font-size:12px;color:#94a3b8;text-align:center;">
          Você recebeu este e-mail porque uma conta foi criada com este endereço no ${sistema}. Se não foi você, ignore esta mensagem.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
};

export const getAppNameSetting = async (): Promise<string> => {
  try {
    const setting = await Setting.findOne({ where: { companyId: 1, key: "appName" } });
    return setting?.value || "Sistema";
  } catch {
    return "Sistema";
  }
};

export const sendSignupConfirmationEmail = async (data: SignupConfirmationData): Promise<SignupEmailResult> => {
  const smtp = await GetSmtpSettingByCompany(1);
  if (!smtp) {
    logger.warn("[Signup] SMTP global do Super Admin não configurado; confirmação não enviada");
    return { sent: false, error: "SMTP do superadmin não configurado" };
  }

  const supportSetting = await Setting.findOne({ where: { companyId: 1, key: "supportWhatsappNumber" } }).catch(() => null);
  const supportWhatsappNumber = String(supportSetting?.value || "").replace(/\D/g, "");
  const variables: Record<string, string> = {
    nome: data.nome,
    email: data.email,
    empresa: data.empresa,
    telefone: data.telefone || "",
    plano: data.plano,
    senha: data.senha || "",
    diasTeste: String(data.diasTeste),
    dataVencimento: data.dataVencimento,
    link: data.link,
    sistema: data.sistema,
    suporte: supportWhatsappNumber
  };

  const html = data.customText
    ? `<div style="font-family:Arial,sans-serif;line-height:1.6">${escapeHtml(replaceVariables(data.customText, variables)).replace(/\r?\n/g, "<br>")}</div>${supportWhatsappNumber.length >= 8 ? `<p>Precisa de ajuda? <a href="https://wa.me/${supportWhatsappNumber}" rel="noopener noreferrer">Fale com nosso suporte pelo WhatsApp</a>.</p>` : ""}`
    : buildSignupConfirmationHtml({ ...data, supportWhatsappNumber });

  try {
    const transporter = await createTransporter(1);
    const from = smtp.senderName && smtp.senderName !== smtp.senderEmail
      ? `"${smtp.senderName}" <${smtp.senderEmail}>`
      : `"${data.sistema}" <${smtp.senderEmail}>`;
    const info = await transporter.sendMail({
      from,
      to: data.email,
      subject: `Bem-vindo ao ${data.sistema}: sua conta está pronta (${data.diasTeste} dias de teste)`,
      html
    });
    logger.info(`[Signup] e-mail de confirmação enviado via ${smtp.source || "smtp"} (${info.messageId})`);
    return { sent: true, source: smtp.source };
  } catch (err: any) {
    logger.error(
      { errorCode: err?.code || "SMTP_SEND_FAILED" },
      "[Signup] falha ao enviar e-mail de confirmação pelo SMTP global"
    );
    return { sent: false, error: "Falha ao enviar e-mail de confirmação", source: smtp.source };
  }
};

export default sendSignupConfirmationEmail;
