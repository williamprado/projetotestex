import AppError from "../../errors/AppError";
import Whatsapp from "../../models/Whatsapp";
import GroupDirectory from "../../models/GroupDirectory";
import { getWbot } from "../../libs/wbot";
import { ProviderFactory } from "../whatsapp/providers/ProviderFactory";
import { groupProviderType } from "../whatsapp/providers/GroupProviderType";

type Entry = { url: string | null; expires: number; refreshed: number; generation: number; pending?: Promise<string | null>; refreshing?: boolean };
const cache = new Map<string, Entry>();
const queue: Array<() => void> = [];
let active = 0;
const keyFor = (companyId: number, whatsappId: number, jid: string) => `${companyId}:${whatsappId}:${jid}`;

export const safeGroupPhotoUrl = (value: unknown): string | null => {
  if (typeof value !== "string" || value.length > 4096) return null;
  try {
    const url = new URL(value);
    const domains = ["whatsapp.net", "fbcdn.net", "whatsapp.com"];
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !domains.some(domain => url.hostname === domain || url.hostname.endsWith(`.${domain}`))) return null;
    return url.href;
  } catch { return null; }
};
const limited = (work: () => Promise<string | null>): Promise<string | null> => {
  if (active >= 2 && queue.length >= 64) return Promise.resolve(null);
  return new Promise(resolve => {
    const start = () => {
      active++;
      work().then(resolve, () => resolve(null)).finally(() => { active--; queue.shift()?.(); });
    };
    if (active < 2) start(); else queue.push(start);
  });
};
export const invalidateGroupAvatar = (companyId: number, whatsappId: number, jid: string) => {
  const entry = cache.get(keyFor(companyId, whatsappId, jid));
  if (entry) { entry.expires = 0; entry.refreshed = 0; entry.generation++; entry.pending = undefined; entry.refreshing = false; }
};

export const getGroupAvatar = async (companyId: number, whatsappId: unknown, jid: string, refresh = false): Promise<string | null> => {
  const id = Number(whatsappId);
  if (!Number.isSafeInteger(id) || id <= 0 || !/^\d+(?:-\d+)?@g\.us$/.test(jid)) throw new AppError("Grupo ou conexão inválidos.", 400);
  // Authorization always precedes cache lookup, including manual refresh.
  const [wa, group] = await Promise.all([
    Whatsapp.findOne({ where: { companyId, id } }),
    GroupDirectory.findOne({ where: { companyId, whatsappId: id, groupJid: jid, isActive: true } })
  ]);
  if (!wa || !group || wa.allowGroup === false) throw new AppError("Grupo não encontrado nesta conexão.", 404);
  const type = groupProviderType(wa);
  if (!type) throw new AppError("Conexão sem suporte a grupos.", 422);
  const key = keyFor(companyId, id, jid);
  let entry = cache.get(key);
  if (!entry) {
    if (cache.size >= 500) cache.delete(cache.keys().next().value as string);
    entry = { url: null, expires: 0, refreshed: 0, generation: 0 };
    cache.set(key, entry);
  }
  if (entry.pending) {
    if (!refresh || entry.refreshing) return entry.pending;
    await entry.pending;
    // Concurrent refresh clicks waiting on the same initial lookup share the
    // first subsequent refresh, rather than creating competing source calls.
    if (entry.pending) return entry.pending;
  }
  if (entry.expires > Date.now() && (!refresh || entry.refreshed > Date.now() - 15000)) return entry.url;
  if (wa.status !== "CONNECTED") return null;
  if (refresh) entry.refreshed = Date.now();
  const generation = entry.generation;
  const current = entry;
  current.refreshing = refresh;
  const pending = limited(async () => {
    const provider = ProviderFactory.createProvider(wa, ["wacalls", "whatsmeow"].includes(type) ? null : getWbot(id), companyId);
    return safeGroupPhotoUrl(await provider.getGroupPictureUrl(jid));
  }).then(url => {
    if (current.generation === generation) {
      current.url = url; current.expires = Date.now() + (url ? 600000 : 60000);
    }
    return url;
  }).finally(() => { if (current.pending === pending) { current.pending = undefined; current.refreshing = false; } });
  current.pending = pending;
  return pending;
};
