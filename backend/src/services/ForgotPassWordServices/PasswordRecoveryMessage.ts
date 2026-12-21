const escapeHtml = (value: unknown): string => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export const DEFAULT_RECOVERY_WHATSAPP_TEXT =
  "Olá {nome}. Seu código de recuperação do {sistema} é: {codigo}. Ele expira em 15 minutos. Se você não solicitou, ignore esta mensagem.";

export const renderPasswordRecoveryEmail = (params: {
  appName: string;
  token: string;
  supportWhatsappNumber?: string;
  customText?: string;
}): string => {
  const safeName = escapeHtml(params.appName || "Sistema");
  const safeText = escapeHtml(params.customText || "Você solicitou a recuperação da sua senha. Use o código abaixo para continuar.")
    .replace(/\r?\n/g, "<br>");
  const supportNumber = String(params.supportWhatsappNumber || "").replace(/\D/g, "");
  const supportLink = supportNumber.length >= 8 && supportNumber.length <= 15
    ? `<p style="margin-top:24px">Precisa de ajuda? <a href="https://wa.me/${supportNumber}" rel="noopener noreferrer">Fale com o suporte pelo WhatsApp</a>.</p>`
    : "";

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#f1f5f9;font-family:Arial,sans-serif;color:#172033"><main style="max-width:560px;margin:32px auto;background:#fff;border-radius:12px;overflow:hidden">
<header style="padding:24px;background:#0b6b52;color:#fff;font-size:22px;font-weight:bold">${safeName}</header>
<section style="padding:28px;line-height:1.6"><h1 style="font-size:22px">Redefinição de senha</h1><p>${safeText}</p>
<p style="padding:20px;background:#071f4f;color:#fff;text-align:center;font-size:24px;font-weight:bold;overflow-wrap:anywhere">${escapeHtml(params.token)}</p>
<p>Este código expira em 15 minutos. Se você não solicitou a recuperação, ignore esta mensagem.</p>${supportLink}</section>
</main></body></html>`;
};

export const replaceMessageVariables = (template: string, variables: Record<string, string>): string =>
  template.replace(/\{([a-zA-Z]+)\}/g, (_match, key: string) => variables[key] || "");
