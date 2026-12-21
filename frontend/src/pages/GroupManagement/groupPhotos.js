// Instance-owned cache: never share photo results across authenticated users.
export function createGroupPhotoLoader(request, now = () => Date.now()) {
  const cache = new Map();
  const queue = [];
  let active = 0;
  const drain = () => {
    while (active < 2 && queue.length) {
      const task = queue.shift();
      active++;
      Promise.resolve().then(task.run).then(task.resolve, task.reject).finally(() => { active--; drain(); });
    }
  };
  const load = (scope, group, version = 0) => {
    const key = `${scope}:${group.whatsappId}:${group.id}:${version}`;
    const found = cache.get(key);
    if (found && (found.pending || found.until > now())) return found.promise;
    if (cache.size >= 500) {
      for (const [oldKey, entry] of cache) {
        if (!entry.pending) { cache.delete(oldKey); break; }
      }
    }
    if (cache.size >= 500 && !cache.has(key)) return Promise.resolve(null);
    const entry = { pending: true, until: 0 };
    entry.promise = new Promise((resolve, reject) => {
      queue.push({ run: () => request(group), resolve, reject });
      drain();
    }).then(url => {
      entry.pending = false;
      entry.until = now() + (url ? 600000 : 60000);
      return url || null;
    }, () => {
      entry.pending = false;
      entry.until = now() + 60000;
      return null;
    });
    cache.set(key, entry);
    return entry.promise;
  };
  load.seed = (scope, group, version, url) => {
    const key = `${scope}:${group.whatsappId}:${group.id}:${version}`;
    if (cache.size >= 500) cache.delete(cache.keys().next().value);
    cache.set(key, { pending: false, until: now() + (url ? 600000 : 60000), promise: Promise.resolve(url || null) });
  };
  return load;
}
