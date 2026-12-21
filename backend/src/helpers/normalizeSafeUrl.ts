// Normaliza uma URL informada pelo usuário para guardar como link de
// referência: aceita só http/https, completa o esquema quando faltar e
// rejeita qualquer outra coisa (javascript:, data:, file:...). Não faz
// requisição nenhuma; é validação de formato e de esquema.

const MAX_URL_LENGTH = 2048;

export const normalizeSafeUrl = (raw: unknown): string | null => {
  const text = String(raw || "").trim();
  if (!text || text.length > MAX_URL_LENGTH) return null;
  if (/[\s<>"'`]/.test(text)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (!parsed.hostname || !parsed.hostname.includes(".")) return null;
  if (parsed.username || parsed.password) return null;
  return parsed.toString();
};

export default normalizeSafeUrl;
