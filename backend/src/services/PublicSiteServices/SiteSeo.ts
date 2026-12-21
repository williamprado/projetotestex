import { sql, siteForRequest } from "./SiteStore";
import { pagePath } from "./SiteUrls";
import AppError from "../../errors/AppError";
import Setting from "../../models/Setting";
export const escapeHtml = (raw: any): string =>
  String(raw ?? "").replace(
    /[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
export const siteOrigin = (site: any): string =>
  site.domain
    ? `https://${site.domain}`
    : String(process.env.FRONTEND_URL || "").replace(/\/$/, "");
export const sitemap = async (req: any): Promise<string> => {
  const site = await siteForRequest(req),
    origin = siteOrigin(site);
  const docs = await sql(
    "SELECT kind,slug,updated_at,published_content FROM public_documents WHERE company_id=:companyId AND status='published' AND kind<>'category' AND COALESCE(published_content->'seo'->>'noindex','false')<>'true'",
    { companyId: site.company_id }
  );
  const paths = docs
    .filter(d => d.kind !== "article" || site.help.enabled)
    .map(
      d =>
        `${origin}${
          d.published_content?.seo?.canonical ||
          (d.kind === "sales" && d.slug === "principal" ? "/" : pagePath(d))
        }`
    );
  if (site.help.enabled) paths.push(`${origin}/suporte/pt-br`);
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths
    .map(url => `<url><loc>${escapeHtml(url)}</loc></url>`)
    .join("")}</urlset>`;
};
export const seoHtml = async (req: any): Promise<string> => {
  const site = await siteForRequest(req),
    origin = siteOrigin(site);
  const pathname = String(req.query.path || "/").split("?")[0];
  const match =
    pathname.match(/^\/(vendas|vsl|cadastro)\/([a-z0-9-]+)$/) ||
    pathname.match(/^\/suporte\/pt-br\/artigos\/([a-z0-9-]+)$/);
  let kind = "",
    slug = "";
  if (pathname === "/") {
    kind = "sales";
    slug = "principal";
  } else if (match) {
    kind =
      match.length === 3
        ? { vendas: "sales", vsl: "vsl", cadastro: "capture" }[match[1]]
        : "article";
    slug = match[match.length - 1];
  }
  let [doc] = kind
    ? await sql(
        "SELECT * FROM public_documents WHERE company_id=:companyId AND kind=:kind AND slug=:slug AND status='published'",
        { companyId: site.company_id, kind, slug }
      )
    : [];
  if (!doc && pathname === "/") {
    const [root] = await sql(
      "SELECT published_at FROM public_documents WHERE company_id=:companyId AND kind='sales' AND slug='principal'",
      { companyId: site.company_id }
    );
    if (root?.published_at) throw new AppError("Página não publicada.", 404);
    const settings = await Setting.findAll({
      where: { companyId: site.company_id, key: ["landingEnabled", "landingPageContent"] }
    });
    if (settings.find(s => s.key === "landingEnabled")?.value === "enabled") {
      try {
        const legacy = JSON.parse(
          settings.find(s => s.key === "landingPageContent")?.value || "{}"
        );
        doc = {
          published_content: {
            title: legacy.hero?.title || site.identity.name,
            subtitle: legacy.hero?.subtitle || "",
            sections: Object.values(legacy)
              .filter((s: any) => s.title && s.subtitle)
              .map((s: any, i) => ({
                id: `secao-${i}`,
                title: s.title,
                body: s.subtitle,
                visible: true
              }))
          }
        };
      } catch {
        /* invalid legacy is never overwritten */
      }
    }
  }
  if (
    (!doc && pathname !== "/suporte/pt-br") ||
    (kind === "article" && !site.help.enabled) ||
    (pathname === "/suporte/pt-br" && !site.help.enabled)
  )
    throw new AppError("Página não publicada.", 404);
  const c = doc?.published_content || {},
    seo = c.seo || {},
    title = seo.title || c.title || site.help.title || site.identity.name;
  const description = seo.description || c.subtitle || site.help.subtitle || "";
  const canonical = `${origin}${
    seo.canonical || (kind === "sales" && slug === "principal" ? "/" : pathname)
  }`;
  let body =
    kind === "article"
      ? `<p>${escapeHtml(c.subtitle)}</p><div style="white-space:pre-wrap">${escapeHtml(
          c.body
        )}</div>`
      : (c.sections || [])
          .filter((s: any) => s.visible !== false && s.body)
          .map(
            (s: any) =>
              `<section id="${escapeHtml(s.id)}"><h2>${escapeHtml(
                s.title
              )}</h2><p style="white-space:pre-wrap">${escapeHtml(s.body)}</p></section>`
          )
          .join("");
  if (pathname === "/suporte/pt-br") {
    const docs = await sql(
      "SELECT kind,slug,published_content FROM public_documents WHERE company_id=:companyId AND status='published' AND kind IN ('category','article')",
      { companyId: site.company_id }
    );
    body = docs
      .map(
        d =>
          `<p><a href="${escapeHtml(origin + pagePath(d))}">${escapeHtml(
            d.published_content.title
          )}</a> ${escapeHtml(d.published_content.subtitle)}</p>`
      )
      .join("");
  }
  const schema =
    kind === "article"
      ? {
          "@context": "https://schema.org",
          "@type": "Article",
          headline: c.title,
          dateModified: doc.published_at,
          url: canonical,
          ...(c.author ? { author: { "@type": "Person", name: c.author } } : {})
        }
      : { "@context": "https://schema.org", "@type": "WebPage", name: title, url: canonical };
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(
    title
  )}</title><meta name="description" content="${escapeHtml(
    description
  )}"><meta name="robots" content="${
    seo.noindex ? "noindex,nofollow" : "index,follow"
  }"><link rel="canonical" href="${escapeHtml(
    canonical
  )}"><meta property="og:title" content="${escapeHtml(
    title
  )}"><meta property="og:description" content="${escapeHtml(
    description
  )}"><meta property="og:url" content="${escapeHtml(canonical)}">${
    seo.image ? `<meta property="og:image" content="${escapeHtml(seo.image)}">` : ""
  }<script type="application/ld+json">${JSON.stringify(schema).replace(
    /</g,
    "\\u003c"
  )}</script></head><body><header>${escapeHtml(site.identity.name)}</header><main><h1>${escapeHtml(
    c.title || title
  )}</h1><p>${escapeHtml(description)}</p>${body}</main><footer><a href="${escapeHtml(
    origin
  )}/suporte/pt-br">Central de Ajuda</a></footer></body></html>`;
};
