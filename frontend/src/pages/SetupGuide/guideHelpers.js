export const GUIDE_ACTIONS = [
  ["", "Sem atalho"], ["/contacts", "Contatos"], ["/contacts/import", "Importar contatos"], ["/contatos", "Contatos (rota alternativa)"], ["/leads", "Leads"], ["/kanban", "CRM Kanban"],
  ["/connections", "Canais"], ["/queues", "Filas"], ["/agentes", "Agentes de IA"],
  ["/flowbuilders", "Construtor de fluxo"], ["/appointments", "Agenda"], ["/campanhas", "Campanhas"], ["/campaigns", "Campanhas (rota alternativa)"],
  ["/atendimentos", "Conversas"], ["/painel", "Dashboard"], ["/settings", "Configurações"]
];
export const safeGuideAction = path => GUIDE_ACTIONS.some(([value]) => value === path) && path ? path : null;
export const orderedGuideItems = items => [...(items || [])].sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0) || Number(a.id) - Number(b.id));
export const guideProgress = (items, completedIds, totals) => {
  const ids = new Set((completedIds || []).map(Number));
  const total = Number.isFinite(totals?.count) ? Math.max(0, totals.count) : (items || []).length;
  const completed = Number.isFinite(totals?.completedCount) ? totals.completedCount : (items || []).filter(item => ids.has(Number(item.id))).length;
  const done = Math.max(0, Math.min(total, completed));
  return { total, done, percent: total ? Math.round(done * 100 / total) : 0 };
};
export const guideVideo = value => {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    let id;
    if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)) {
      id = url.searchParams.get("v") || url.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/)?.[1];
    } else if (host === "youtu.be") id = url.pathname.slice(1);
    if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) return { url: `https://www.youtube.com/watch?v=${id}`, youtube: true };
    // Avoid iframe navigation to arbitrary domains: other HTTPS URLs are
    // handled only by the native video element.
    return { url: url.href, youtube: false };
  } catch (_) { return null; }
};

export const guideThumbnail = (item, fallback) => {
  const httpsImage = value => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password && url.hostname.includes(".") &&
        !/^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(url.hostname) &&
        !/\.(local|localhost)$/i.test(url.hostname) ? url.href : null;
    } catch (_) { return null; }
  };
  const image = httpsImage(item?.thumbnailUrl);
  if (image) return image;
  const video = guideVideo(item?.videoUrl);
  // The legacy thumbnail resolver receives only an already validated,
  // canonical YouTube URL; arbitrary hosts cannot trigger its loose regex.
  return video?.youtube && typeof fallback === "function" ? httpsImage(fallback(video.url)) : null;
};
