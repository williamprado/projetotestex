import { URL } from "url";
import dns from "dns/promises";
import AppError from "../errors/AppError";

/**
 * Hosts/domínios bloqueados para prevenir SSRF
 * Inclui: localhost, IPs privados (RFC 1918), link-local, metadata cloud, loopback IPv6
 */
const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata",
  "metadata.google.internal",
  "169.254.169.254",     // AWS/GCP/Azure metadata
  "fd00::",              // IPv6 ULA
  "fe80::",              // IPv6 link-local
]);

const BLOCKED_IP_PREFIXES = [
  "127.",                // Loopback IPv4
  "10.",                 // RFC 1918 Class A
  "192.168.",            // RFC 1918 Class C
  "172.16.", "172.17.", "172.18.", "172.19.", "172.20.", "172.21.", "172.22.", "172.23.",
  "172.24.", "172.25.", "172.26.", "172.27.", "172.28.", "172.29.", "172.30.", "172.31.", // RFC 1918 Class B
  "169.254.",            // Link-local
  "0.",                  // Current network
  "::1",                 // Loopback IPv6
  "fe80:",               // Link-local IPv6
  "fd00:",               // ULA IPv6
  "fc00:",               // ULA IPv6
];

/**
 * Verifica se um hostname é um IP bloqueado
 */
function isBlockedIp(ip: string): boolean {
  const lowerIp = ip.toLowerCase();
  return BLOCKED_IP_PREFIXES.some(prefix => lowerIp.startsWith(prefix.toLowerCase()));
}

/**
 * Verifica se um hostname está na blocklist
 */
function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, "");
  return BLOCKED_HOSTNAMES.has(lower);
}

/**
 * Valida URL no momento da criação do webhook
 * - Apenas HTTPS
 * - Sem credenciais na URL
 * - Hostname não bloqueado (resolução DNS imediata)
 */
export async function validateWebhookUrl(urlString: string): Promise<void> {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new AppError("URL inválida.", 400);
  }

  if (parsed.protocol !== "https:") {
    throw new AppError("Apenas URLs HTTPS são permitidas.", 400);
  }

  if (parsed.username || parsed.password) {
    throw new AppError("URL não pode conter credenciais.", 400);
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");

  // Blocklist de hostnames conhecidos
  if (isBlockedHostname(hostname)) {
    throw new AppError("Host não permitido.", 403);
  }

  // Resolver DNS e verificar IPs bloqueados
  try {
    const addresses = await dns.resolve4(hostname);
    for (const ip of addresses) {
      if (isBlockedIp(ip)) {
        throw new AppError("Endereço IP não permitido.", 403);
      }
    }
    // Also check IPv6
    try {
      const addresses6 = await dns.resolve6(hostname);
      for (const ip of addresses6) {
        if (isBlockedIp(ip)) {
          throw new AppError("Endereço IP não permitido.", 403);
        }
      }
    } catch {
      // IPv6 not available, ignore
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("Não foi possível resolver o host.", 400);
  }
}

/**
 * Revalida URL no momento do dispatch (TOCTOU protection)
 * Resolve DNS novamente e verifica IPs antes de fazer a requisição
 */
export async function revalidateUrlBeforeDispatch(urlString: string): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new AppError("URL inválida no dispatch.", 400);
  }

  if (parsed.protocol !== "https:") {
    throw new AppError("Apenas HTTPS permitido no dispatch.", 400);
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");

  if (isBlockedHostname(hostname)) {
    throw new AppError("Host bloqueado no dispatch.", 403);
  }

  // Resolver DNS novamente (TOCTOU protection)
  try {
    const addresses = await dns.resolve4(hostname);
    for (const ip of addresses) {
      if (isBlockedIp(ip)) {
        throw new AppError("IP resolvido bloqueado no dispatch.", 403);
      }
    }
    try {
      const addresses6 = await dns.resolve6(hostname);
      for (const ip of addresses6) {
        if (isBlockedIp(ip)) {
          throw new AppError("IPv6 resolvido bloqueado no dispatch.", 403);
        }
      }
    } catch {
      // ignore
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("Falha ao re-resolver host no dispatch.", 400);
  }

  return urlString;
}

export { BLOCKED_IP_PREFIXES, BLOCKED_HOSTNAMES };