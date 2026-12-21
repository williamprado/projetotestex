import dns from "dns/promises";
import https from "https";
import crypto from "crypto";
import { isSafeWebhookUrl } from "../../helpers/isSafeWebhookUrl";
import { decrypt } from "../../helpers/crypto";
import AppError from "../../errors/AppError";
import { sql } from "./SiteStore";

export const publicAddress = (value: string): boolean => {
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(value) || !isSafeWebhookUrl(`https://${value}`)) return false;
  const [a, b] = value.split(".").map(Number);
  return (
    a < 224 &&
    a !== 0 &&
    !(a === 192 && [0, 2].includes(b)) &&
    !(a === 198 && [18, 19, 51].includes(b)) &&
    !(a === 203 && b === 0)
  );
};
export const resolveDestination = async (raw: string): Promise<{ url: URL; address: string }> => {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AppError("URL externa inválida.", 400);
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443") ||
    !isSafeWebhookUrl(raw)
  )
    throw new AppError("Destino externo não permitido.", 400);
  const addresses = await dns.lookup(url.hostname, { family: 4, all: true });
  if (!addresses.length || addresses.some(a => !publicAddress(a.address)))
    throw new AppError("Destino resolve para endereço reservado.", 400);
  return { url, address: addresses[0].address };
};
export const sendExternal = async (config: any, payload: any): Promise<number> => {
  const { url, address } = await resolveDestination(config.url);
  const body = JSON.stringify(payload),
    signature = crypto.createHmac("sha256", decrypt(config.secret)).update(body).digest("hex");
  return new Promise((resolve, reject) => {
    const request = https.request(
      url,
      {
        method: "POST",
        family: 4,
        timeout: 8000,
        lookup: ((_host: string, _options: any, done: any) => done(null, address, 4)) as any,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
          "X-Site-Signature": `sha256=${signature}`,
          "X-Site-Event-Id": payload.event_id
        }
      },
      response => {
        // Consume boundedly, never follow redirects, never log response bodies.
        let bytes = 0;
        response.on("data", chunk => {
          bytes += chunk.length;
          if (bytes > 65536) response.destroy();
        });
        response.resume();
        const code = Number(response.statusCode || 0);
        if (code >= 200 && code < 300) resolve(code);
        else reject(new Error(`HTTP_${code}`));
      }
    );
    request.on("timeout", () => request.destroy(new Error("TIMEOUT")));
    request.on("error", reject);
    request.end(body);
  });
};
export const processExternal = async (id: string): Promise<void> => {
  const [sub] = await sql(
    "UPDATE public_submissions SET external_status='sending',external_next_at=now()+interval '2 minutes' WHERE id=:id AND status='processed' AND external_status IN ('pending','sending') AND external_next_at<=now() RETURNING *",
    { id }
  );
  if (!sub) return;
  try {
    const payload = {
      version: 1,
      event_id: sub.id,
      submission_id: sub.id,
      page_id: sub.document_id,
      occurred_at: sub.created_at,
      origin: sub.payload.page,
      contact: sub.payload.mapped,
      custom_fields: sub.payload.values,
      utms: sub.payload.attribution,
      consent: sub.payload.consent,
      lead_id: sub.lead_id,
      opportunity_id: sub.opportunity_id
    };
    const code = await sendExternal(sub.destination.external, payload);
    await sql(
      "UPDATE public_submissions SET external_status='delivered',external_attempts=external_attempts+1,external_code=:code WHERE id=:id RETURNING id",
      { id, code: String(code) }
    );
  } catch {
    await sql(
      "UPDATE public_submissions SET external_attempts=external_attempts+1,external_status=CASE WHEN external_attempts>=7 THEN 'failed' ELSE 'pending' END,external_next_at=now()+LEAST(3600,power(2,external_attempts+1)*30)*interval '1 second',external_code='EXTERNAL_DELIVERY_FAILED' WHERE id=:id RETURNING id",
      { id }
    );
  }
};
