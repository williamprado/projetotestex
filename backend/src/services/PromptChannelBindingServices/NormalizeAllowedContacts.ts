import AppError from "../../errors/AppError";

// Only an explicit empty array disables filtering. Invalid input must not
// accidentally replace a restrictive list with an unrestricted one.
export const normalizeAllowedContacts = (items: unknown): string[] => {
  if (!Array.isArray(items) || items.length > 100) throw new AppError("Lista de contatos autorizados inválida.", 400);
  const normalized = items.map(item => {
    if (typeof item !== "string") throw new AppError("Contato autorizado inválido.", 400);
    const text = item.trim().replace(/^@+/, "").toLowerCase();
    const value = /^[\d\s()+.-]+$/.test(text) ? text.replace(/\D/g, "") : text;
    if (!value) throw new AppError("Contato autorizado inválido.", 400);
    return value;
  });
  return Array.from(new Set(normalized));
};
