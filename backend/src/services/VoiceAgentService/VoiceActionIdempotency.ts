import { createHash, randomUUID } from "crypto";

const stableJson = (value: any): string => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).filter(key => key !== "idempotencyKey").sort()
      .map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
};

/** Bind an idempotency record to its full effective action and tenant context. */
const canonicalJson = (value: any): string => {
  if (Array.isArray(value)) return `[${value.map(item => canonicalJson(item ?? null)).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).filter(key => value[key] !== undefined).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
};

export const voiceActionFingerprint = (agentId: number, call: { id: number; userId?: number | null; contactId?: number | null; ticketId?: number | null }, toolName: string, args: Record<string, unknown>): string => {
  const { idempotencyKey: _key, ...effectiveArgs } = args;
  return createHash("sha256").update(canonicalJson({ agentId, callId: call.id, userId: call.userId ?? null, contactId: call.contactId ?? null, ticketId: call.ticketId ?? null, toolName, args: effectiveArgs })).digest("hex");
};

/** Derive retry-stable mutation keys on the server; reads get unique trace keys. */
const resolveVoiceActionIdempotencyKey = (
  callId: string,
  toolName: string,
  suppliedKey: string,
  readOnly = false,
  args: Record<string, unknown> = {}
): string | null => {
  // Reads must never replay an old result, even if a model reuses its key.
  const key = readOnly ? `read-${randomUUID()}` : (suppliedKey ||
    `auto-${createHash("sha256").update(stableJson(args)).digest("hex")}`);
  if (!key) return null;
  const combined = `${callId}:${toolName}:${key}`;
  return combined.length <= 180 ? createHash("sha256").update(combined).digest("hex") : null;
};

export default resolveVoiceActionIdempotencyKey;
