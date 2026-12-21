// Interpreta links "clique para conversar" do WhatsApp no navegador, sem
// ida ao servidor: wa.me/NUMERO?text=..., api.whatsapp.com/send?phone=...,
// web.whatsapp.com/send?phone=..., whatsapp://send?phone=... e o número puro.
// Espelha backend/src/helpers/parseWhatsappLink.ts.

const SHORT_BUSINESS_PATH = /^\/(message|qr)\//i;

export const normalizeWhatsappNumber = (raw) => {
  let digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length >= 11 && digits.startsWith("0")) digits = digits.replace(/^0+/, "");
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith("55")) {
    digits = `55${digits}`;
  }
  return digits;
};

export const looksLikeWhatsappLink = (value) => {
  const text = String(value || "").trim().toLowerCase();
  return (
    text.includes("wa.me/") ||
    text.includes("whatsapp.com/send") ||
    text.startsWith("whatsapp://")
  );
};

export const parseWhatsappLink = (input) => {
  const raw = String(input || "").trim();
  if (!raw) throw new Error("Cole o link do WhatsApp.");

  if (/^\+?[\d\s().-]{8,20}$/.test(raw)) {
    const number = normalizeWhatsappNumber(raw);
    if (number.length < 10) throw new Error("Número incompleto. Informe DDI + DDD + número.");
    return { number, text: "", raw };
  }

  let candidate = raw;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) candidate = `https://${candidate}`;

  let url;
  try {
    url = new URL(candidate);
  } catch (err) {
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

  const number = normalizeWhatsappNumber(phone);
  if (!number || number.length < 10) {
    throw new Error("O link não contém um número válido (parâmetro phone ou caminho wa.me/NUMERO).");
  }

  const text = String(url.searchParams.get("text") || "").replace(/\r/g, "").trim();
  return { number, text, raw };
};

// Rascunho para o composer do ticket: o modal grava antes de navegar e o
// MessageInput lê ao abrir a conversa (uma vez só).
const PREFILL_PREFIX = "ticket-prefill:";

export const setTicketPrefill = (ticketId, text) => {
  try {
    if (!ticketId || !text) return;
    sessionStorage.setItem(`${PREFILL_PREFIX}${ticketId}`, String(text));
  } catch (err) {
    // sessionStorage indisponível (modo privado, etc.): segue sem rascunho
  }
};

export const takeTicketPrefill = (ticketId) => {
  try {
    if (!ticketId) return "";
    const key = `${PREFILL_PREFIX}${ticketId}`;
    const value = sessionStorage.getItem(key) || "";
    if (value) sessionStorage.removeItem(key);
    return value;
  } catch (err) {
    return "";
  }
};
