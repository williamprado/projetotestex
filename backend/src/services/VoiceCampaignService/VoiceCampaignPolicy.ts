const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const isInsideVoiceWindow = (now: Date, timezone: string, start: string, end: string): boolean => {
  const startMatch = TIME.exec(start); const endMatch = TIME.exec(end);
  if (!startMatch || !endMatch) return false;
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const hour = Number(parts.find(part => part.type === "hour")?.value); const minute = Number(parts.find(part => part.type === "minute")?.value);
  const current = hour * 60 + minute; const from = Number(startMatch[1]) * 60 + Number(startMatch[2]); const to = Number(endMatch[1]) * 60 + Number(endMatch[2]);
  return from <= to ? current >= from && current < to : current >= from || current < to;
};
export const retryDelayMs = (attempt: number): number => Math.min(30 * 60_000, 60_000 * 2 ** Math.max(0, attempt - 1));
export const isRetryEligible = (code: string): boolean => ["busy", "no_answer", "provider_timeout", "provider_unavailable"].includes(code);
