import dns from "dns/promises";
import http from "http";
import https from "https";
import { isSafeWebhookUrl } from "./isSafeWebhookUrl";
import AppError from "../errors/AppError";

export const publicAddress = (value: string): boolean => {
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(value) || !isSafeWebhookUrl(`https://${value}`)) return false;
  const [a, b] = value.split(".").map(Number);
  return a < 224 && a !== 0 && !(a === 192 && [0, 2].includes(b)) &&
    !(a === 198 && [18, 19, 51].includes(b)) && !(a === 203 && b === 0);
};

// IPv4-only transport: IPv6 and mapped addresses are never connected to.
export async function fetchPublicKnowledge(
  raw: string,
  maxBytes = 2 * 1024 * 1024,
  timeoutMs = 15000,
  requireHttps = false,
  allowedContentTypes?: string[],
  allowedRedirectOrigin?: string,
  allowMissingResource = false,
  allowRedirect?: (target: URL) => boolean
): Promise<Buffer> {
  const deadline = Date.now() + Math.max(250, Math.min(Number(timeoutMs) || 15000, 15000));
  const read = async (input: string, redirects: number): Promise<Buffer> => {
    const url = new URL(input);
    if (!isSafeWebhookUrl(input) || url.username || url.password || input.length > 2048 ||
      (url.port && url.port !== (url.protocol === "https:" ? "443" : "80")))
      throw new AppError("Origem de conhecimento não permitida.", 400);
    let dnsTimer: ReturnType<typeof setTimeout>;
    const addresses = await Promise.race([
      dns.lookup(url.hostname, { family: 4, all: true }),
      new Promise<never>((_, reject) => { dnsTimer = setTimeout(() => reject(new Error("KNOWLEDGE_TIMEOUT")), Math.max(1, deadline - Date.now())); })
    ]).finally(() => clearTimeout(dnsTimer));
    if (!addresses.length || addresses.some(row => !publicAddress(row.address)))
      throw new AppError("Origem de conhecimento resolve para rede reservada.", 400);
    return new Promise<Buffer>((resolve, reject) => {
      const request = (url.protocol === "https:" ? https : http).request(url, {
        family: 4,
        // Pin the validated IP. No second DNS resolution, proxy or implicit redirect.
        lookup: ((_host: string, _options: any, done: any) => done(null, addresses[0].address, 4)) as any,
        headers: { "User-Agent": "WA-Knowledge/1.0", "Accept-Encoding": "identity" }
      }, response => {
        if ([301, 302, 303, 307, 308].includes(response.statusCode || 0)) {
          response.destroy();
          if (redirects >= 3 || !response.headers.location) return reject(new Error("KNOWLEDGE_REDIRECT"));
          try {
            const target = new URL(response.headers.location, url);
            if (requireHttps && target.protocol !== "https:") return reject(new Error("KNOWLEDGE_HTTPS_REDIRECT_REQUIRED"));
            if (allowedRedirectOrigin && target.origin !== allowedRedirectOrigin) return reject(new Error("KNOWLEDGE_REDIRECT_ORIGIN"));
            if (allowRedirect && !allowRedirect(target)) return reject(new Error("KNOWLEDGE_REDIRECT_SCOPE"));
            read(target.toString(), redirects + 1).then(resolve, reject);
          }
          catch { reject(new Error("KNOWLEDGE_REDIRECT")); }
          return;
        }
        if (allowMissingResource && [404, 410].includes(response.statusCode || 0)) {
          response.resume();
          resolve(Buffer.alloc(0));
          return;
        }
        if ((response.statusCode || 0) < 200 || (response.statusCode || 0) >= 300) {
          response.destroy(); reject(new Error("KNOWLEDGE_HTTP_ERROR")); return;
        }
        if (allowedContentTypes?.length) {
          const contentType = String(response.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
          if (!allowedContentTypes.includes(contentType)) {
            response.destroy(); reject(new Error("KNOWLEDGE_CONTENT_TYPE")); return;
          }
        }
        let bytes = 0; const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > maxBytes) request.destroy(new Error("KNOWLEDGE_TOO_LARGE"));
          else chunks.push(chunk);
        });
        response.on("end", () => resolve(Buffer.concat(chunks)));
        response.on("error", reject);
        response.on("aborted", () => reject(new Error("KNOWLEDGE_ABORTED")));
      });
      const timer = setTimeout(() => request.destroy(new Error("KNOWLEDGE_TIMEOUT")), Math.max(1, deadline - Date.now()));
      request.on("close", () => clearTimeout(timer));
      request.on("error", reject);
      request.end();
    });
  };
  return read(raw, 0);
}
