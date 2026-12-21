import { phoneNumberMatches } from "../../helpers/phoneNumberMatch";

// Decide se o agente deste vínculo atende este contato.
//
// A lista é do gestor e mistura formatos: "5531999998888", "@joao.silva",
// "17841400000000". A comparação aceita todos: telefone com tolerância ao
// nono dígito e ao DDI (mesma regra do Copiloto); @usuario e id de conta em
// texto exato, sem diferenciar caixa. Nome de exibição não é identidade
// confiável. Lista vazia libera todo mundo para manter o comportamento antigo.

export interface ContactIdentity {
  // Telefone ou "zernio:<plataforma>:<id>" para canais do hub.
  number?: string | null;
  // @usuario da plataforma (Instagram, Facebook), sem o @.
  username?: string | null;
  // Nome de exibição não é usado para autorização.
  name?: string | null;
}

// Telefone digitado com espaço, parêntese ou hífen ("55 31 9999-8888") vira
// só dígitos; o resto perde o @ e a caixa.
const limpar = (value?: string | null): string => {
  const bruto = String(value || "").trim().replace(/^@+/, "");
  if (/^[\d\s()+.-]+$/.test(bruto)) return bruto.replace(/\D/g, "");
  return bruto.toLowerCase();
};

export const isContactAllowedForBinding = (
  allowedContacts: string[] | null | undefined,
  identity?: ContactIdentity | null
): boolean => {
  // Null/empty is the legacy unrestricted configuration. A populated but
  // malformed list must never silently become unrestricted.
  if (allowedContacts == null) return true;
  if (!Array.isArray(allowedContacts)) return false;
  if (allowedContacts.length === 0) return true;
  const lista = allowedContacts
    .map(limpar)
    .filter(Boolean);
  if (!lista.length || !identity) return false;

  const numero = String(identity.number || "").trim();
  const hubId = numero.startsWith("zernio:")
    ? numero.split(":").slice(2).join(":").toLowerCase()
    : "";
  const usuario = limpar(identity.username);

  return lista.some(item => {
    const somenteDigitos = /^\d+$/.test(item);
    if (somenteDigitos) {
      // Telefone (WhatsApp) ou id numérico da conta (hub).
      if (hubId && hubId === item) return true;
      if (!hubId && phoneNumberMatches(item, numero)) return true;
      return false;
    }
    if (usuario && usuario === item) return true;
    if (hubId && hubId === item) return true;
    return false;
  });
};

export default isContactAllowedForBinding;
