import AppError from "../../errors/AppError";

export const SNAPSHOT_SCHEMA_VERSION = 1;
const SNAPSHOT_MAX_BYTES = 128 * 1024;
export const SAFE_PROMPT_FIELDS = [
  "name", "description", "maxMessages", "maxTokens", "temperature", "voice",
  "voiceRegion", "provider", "model", "aiUsageMode", "templateKey",
  "knowledgeSourceMode", "config", "queueId"
] as const;
export const MANAGED_BINDING_TYPES = ["whatsapp", "whatsapp_official", "instagram", "facebook"];
const SECRET_KEY = /(api.?key|secret|password|credential|token|authorization|private.?key|voicekey)/i;
const BODY_KEY_PARTS = new Set(["content", "body", "text", "raw", "bytes", "buffer", "data", "base64", "document", "filedata", "payload"]);

function hasSensitiveBodyKey(key: string): boolean {
  const words = key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split(/[^a-z0-9]+/);
  return words.some(word => BODY_KEY_PARTS.has(word));
}

const plain = (value: any): any => value && typeof value.get === "function" ? value.get({ plain: true }) : value;

function sanitizeValue(value: any, depth = 0): any {
  if (depth > 8) return undefined;
  if (value === null || typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value === "string") return value.slice(0, 4000);
  if (Array.isArray(value)) return value.slice(0, 100).map(item => sanitizeValue(item, depth + 1)).filter(item => typeof item !== "undefined");
  if (!value || typeof value !== "object") return undefined;
  const result: Record<string, any> = {};
  Object.keys(value).slice(0, 100).forEach(key => {
    if (SECRET_KEY.test(key) || hasSensitiveBodyKey(key)) return;
    const safe = sanitizeValue(value[key], depth + 1);
    if (typeof safe !== "undefined") result[key] = safe;
  });
  return result;
}

function safeUrl(value: any): string | undefined {
  if (typeof value !== "string" || value.length > 2048) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch (_error) {
    return undefined;
  }
}

/** Pure whitelist sanitizer, exported for focused tests and stable serialization. */
export function sanitizePromptVersionSnapshot(input: any): any {
  if (!input || typeof input !== "object") return null;
  const source = plain(input.prompt || input);
  const prompt: Record<string, any> = {};
  SAFE_PROMPT_FIELDS.forEach(field => {
    const value = source[field];
    if (typeof value === "undefined") return;
    prompt[field] = sanitizeValue(value);
  });

  const toolsEnabled = Array.from(new Set((Array.isArray(input.toolsEnabled) ? input.toolsEnabled : [])
    .filter((tool: any) => typeof tool === "string" && tool.length <= 100))) as string[];
  const knowledgeReferences = (Array.isArray(input.knowledgeReferences) ? input.knowledgeReferences : [])
    .slice(0, 200).map((item: any) => {
      const ref: Record<string, any> = {};
      ["id", "sourceId", "type", "title", "name", "filename"].forEach(key => {
        const value = item?.[key];
        if ((typeof value === "string" || typeof value === "number") && !SECRET_KEY.test(key)) ref[key] = typeof value === "string" ? value.slice(0, 300) : value;
      });
      const url = safeUrl(item?.url);
      if (url) ref.url = url;
      return ref;
    });
  const bindings = (Array.isArray(input.bindings) ? input.bindings : []).slice(0, 50).map((item: any) => ({
    channelType: String(item?.channelType || "").slice(0, 50),
    whatsappId: Number.isSafeInteger(Number(item?.whatsappId)) && Number(item.whatsappId) > 0 ? Number(item.whatsappId) : null,
    isActive: Boolean(item?.isActive),
    events: Array.isArray(item?.events) ? item.events.filter((event: any) => typeof event === "string").slice(0, 30) : []
  }));
  const result = {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    prompt,
    toolsEnabled,
    knowledgeReferences,
    managedChannelTypes: Array.isArray(input.managedChannelTypes)
      ? Array.from(new Set(input.managedChannelTypes.filter((type: any) => MANAGED_BINDING_TYPES.includes(type))))
      : [],
    bindings
  };
  if (Buffer.byteLength(JSON.stringify(result), "utf8") > SNAPSHOT_MAX_BYTES) {
    throw new AppError("A configuração é muito grande para versionamento seguro.", 400);
  }
  return result;
}

/**
 * Reapplies only private knowledge references that still exist on this prompt.
 * Source bodies and upload paths are deliberately not reconstructed from a
 * version snapshot; an absent reference is reported as a partial restore.
 */
export function restoreAvailableKnowledgeReferences(snapshot: any, currentKnowledgeBase: any[]): {
  knowledgeBase: any[];
  requested: number;
  restored: number;
  omitted: number;
} | null {
  if (!Array.isArray(snapshot?.knowledgeReferences)) return null;

  const currentItems = Array.isArray(currentKnowledgeBase) ? currentKnowledgeBase : [];
  const referenceKey = (id: any, type: any) => `${String(id)}\u0000${String(type || "")}`;
  const byId = new Map<string, any>();
  currentItems.forEach(item => {
    if (item?.id === null || typeof item?.id === "undefined") return;
    byId.set(referenceKey(item.id, item.type || item.sourceType), item);
  });

  const invalidReferenceCount = snapshot.knowledgeReferences.filter((reference: any) =>
    reference?.id === null || typeof reference?.id === "undefined"
  ).length;
  const uniqueReferences: any[] = Array.from(new Map<string, any>(snapshot.knowledgeReferences
    .filter((reference: any) => reference?.id !== null && typeof reference?.id !== "undefined")
    .map((reference: any) => [referenceKey(reference.id, reference.type), reference])).values());
  const knowledgeBase = uniqueReferences
    .map((reference: any) => byId.get(referenceKey(reference.id, reference.type)))
    .filter((item): item is any => Boolean(item));
  const omitted = invalidReferenceCount + uniqueReferences.length - knowledgeBase.length;

  return {
    knowledgeBase,
    requested: uniqueReferences.length + invalidReferenceCount,
    restored: knowledgeBase.length,
    omitted
  };
}
