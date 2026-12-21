// Interpreta links "clique para conversar" do WhatsApp e devolve número e
// mensagem pré-definida. Formatos aceitos:
//   https://wa.me/5511999998888?text=Ol%C3%A1
//   https://api.whatsapp.com/send?phone=5511999998888&text=Ol%C3%A1
//   https://web.whatsapp.com/send?phone=...&text=...
//   whatsapp://send?phone=...&text=...
//   wa.me/5511999998888 (sem protocolo)
//   5511999998888 (só o número, tolerado)
//
// Links curtos de negócios (wa.me/message/XXXX, wa.me/qr/XXXX) não carregam
// o número: o WhatsApp resolve o código no servidor deles. Nesses casos
// devolvemos erro explicando.

export interface ParsedWhatsappLink {
  number: string;
  text: string;
  raw: string;
}

const SHORT_BUSINESS_PATH = /^\/(message|qr)\//i;

const normalizeNumber = (raw: string): string => {
  let digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length >= 11 && digits.startsWith("0")) digits = digits.replace(/^0+/, "");
  // Brasil sem DDI: DDD + 8/9 dígitos.
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith("55")) {
    digits = `55${digits}`;
  }
  return digits;
};

const decodeText = (value: string | null): string => {
  if (!value) return "";
  try {
    // URLSearchParams já converte "+" em espaço e decodifica %XX.
    return String(value).replace(/\r/g, "").trim();
  } catch {
    return "";
  }
};

export const parseWhatsappLink = (input: string): ParsedWhatsappLink => {
  const raw = String(input || "").trim();
  if (!raw) throw new Error("Cole o link do WhatsApp.");

  // Só número: aceita direto.
  if (/^\+?[\d\s().-]{8,20}$/.test(raw)) {
    const number = normalizeNumber(raw);
    if (number.length < 10) throw new Error("Número incompleto. Informe DDI + DDD + número.");
    return { number, text: "", raw };
  }

  let candidate = raw;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  // whatsapp://send?phone=... não é URL http, mas o parser aceita esquema custom.
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error("Link inválido. Use um link wa.me ou api.whatsapp.com.");
  }

  const host = url.hostname.toLowerCase();
  const isWhatsappHost =
    host === "wa.me" ||
    host === "www.wa.me" ||
    host.endsWith("whatsapp.com") ||
    url.protocol === "whatsapp:";
  if (!isWhatsappHost) {
    throw new Error("Este link não é do WhatsApp (esperado wa.me ou api.whatsapp.com).");
  }

  if (SHORT_BUSINESS_PATH.test(url.pathname)) {
    throw new Error(
      "Link curto de negócios (wa.me/message/...) não traz o número. Abra o link no navegador, copie o número exibido e cole aqui."
    );
  }

  let phone = url.searchParams.get("phone") || "";
  if (!phone && host.endsWith("wa.me")) {
    phone = decodeURIComponent(url.pathname.replace(/^\/+/, "").split("/")[0] || "");
  }
  if (!phone && url.protocol === "whatsapp:") {
    phone = url.searchParams.get("phone") || "";
  }

  const number = normalizeNumber(phone);
  if (!number || number.length < 10) {
    throw new Error("O link não contém um número válido (parâmetro phone ou caminho wa.me/NUMERO).");
  }

  const text = decodeText(url.searchParams.get("text"));
  return { number, text, raw };
};

export default parseWhatsappLink;
