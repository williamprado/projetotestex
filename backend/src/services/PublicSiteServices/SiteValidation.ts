import AppError from "../../errors/AppError";
import { normalizeSafeUrl } from "../../helpers/normalizeSafeUrl";

export const ICONS = [
  "chat",
  "phone",
  "robot",
  "chart",
  "users",
  "calendar",
  "book",
  "video",
  "check",
  "briefcase",
  "home",
  "settings",
  "shield",
  "star",
  "help",
  "megaphone",
  "workflow",
  "mail",
  "thumbUp",
  "thumbDown"
];
const legacyIcons: Record<string, string> = {
  "🏥": "briefcase",
  "⚖️": "shield",
  "📊": "chart",
  "🏠": "home",
  "🚀": "workflow",
  "🛠️": "settings",
  "🧩": "workflow",
  "📈": "chart",
  "📣": "megaphone",
  "🤖": "robot",
  "🗂️": "briefcase",
  "📞": "phone",
  "💬": "chat",
  "✅": "check"
};
export const text = (value: unknown, max = 2000): string =>
  String(value ?? "")
    .trim()
    .slice(0, max);
export const fail = (message: string): never => {
  throw new AppError(message, 400);
};
export const object = (value: any): Record<string, any> =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};
export const slug = (value: unknown): string => {
  const s = text(value, 120);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)) fail("Slug: use letras minúsculas, números e hífens.");
  return s;
};
export const safeLink = (value: unknown, optional = true): string => {
  const s = text(value, 2048);
  if (!s && optional) return "";
  if (s.startsWith("//")) fail("Informe o protocolo HTTPS explicitamente.");
  if (/^\/(?!\/)[a-zA-Z0-9/_?=&%#.-]*$/.test(s) || /^#[a-z][a-z0-9-]*$/i.test(s)) return s;
  const url = normalizeSafeUrl(s);
  if (!url || !url.startsWith("https://"))
    fail("Informe um link HTTPS válido ou um caminho interno.");
  return url;
};
export const color = (value: any, fallback = "#065183"): string =>
  /^#[0-9a-f]{6}$/i.test(String(value)) ? value : fallback;
export const contrastText = (hex: string): string => {
  const rgb = [1, 3, 5]
    .map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 0.179 ? "#111111" : "#ffffff";
};
export const normalizeIcon = (raw: any): any => {
  if (typeof raw === "string")
    return {
      name: ICONS.includes(raw) ? raw : legacyIcons[raw] || "help",
      review: !ICONS.includes(raw) && !legacyIcons[raw],
      color: "",
      size: 32,
      style: "outline"
    };
  const v = object(raw);
  return {
    name: ICONS.includes(v.name) ? v.name : "help",
    asset: safeLink(v.asset),
    color: v.color ? color(v.color) : "",
    size: Math.min(64, Math.max(16, Number(v.size) || 32)),
    style: ["outline", "solid"].includes(v.style) ? v.style : "outline"
  };
};
export const migrateIcons = (value: any): any => {
  if (Array.isArray(value)) return value.map(migrateIcons);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, k === "icon" ? normalizeIcon(v) : migrateIcons(v)])
  );
};
export const pricing = (raw: any): any => {
  const value = object(raw);
  const ids = Array.isArray(value.planIds) ? value.planIds : [];
  if (ids.length > 12 || ids.some(id => !["string", "number"].includes(typeof id) || !Number.isSafeInteger(Number(id)) || Number(id) <= 0))
    fail("Selecione até 12 planos válidos do catálogo.");
  const planIds = [...new Set(ids.map(Number))];
  if (value.enabled === true && !planIds.length) fail("Selecione ao menos um plano para exibir a seção.");
  const featured = ["string", "number"].includes(typeof value.featuredPlanId) ? Number(value.featuredPlanId) : 0;
  const cards = Object.fromEntries(planIds.filter(id => Object.prototype.hasOwnProperty.call(object(value.cards), String(id))).map(id => {
    const card = object(value.cards[id]);
    return [String(id), {
      description: text(card.description, 500),
      extraFeatures: (Array.isArray(card.extraFeatures) ? card.extraFeatures : []).filter(item => typeof item === "string").slice(0, 15).map(item => text(item, 160)).filter(Boolean),
      badge: text(card.badge, 60),
      backgroundColor: color(card.backgroundColor, "#ffffff"),
      borderColor: color(card.borderColor, ""),
      buttonColor: color(card.buttonColor, "#047857"),
      buttonLabel: text(card.buttonLabel, 80)
    }];
  }));
  return {
    enabled: value.enabled === true,
    title: text(value.title || "Planos para sua operação", 200),
    subtitle: text(value.subtitle, 2000),
    planIds,
    featuredPlanId: planIds.includes(featured) ? featured : null,
    buttonLabel: text(value.buttonLabel || "Escolher plano", 100),
    layout: value.layout === "compact" ? "compact" : "grid",
    animation: ["float", "reveal"].includes(value.animation) ? value.animation : "none",
    sectionBackground: color(value.sectionBackground, ""),
    cards
  };
};
export const pageDesign = (raw: any): any => {
  const value = object(raw);
  return {
    layout: value.layout === "center" ? "center" : "split",
    eyebrow: text(value.eyebrow, 120),
    heroImage: safeLink(value.heroImage),
    heroImageAlt: text(value.heroImageAlt, 300),
    badges: (Array.isArray(value.badges) ? value.badges : []).slice(0, 6).map(item => text(item, 100)).filter(Boolean),
    stats: (Array.isArray(value.stats) ? value.stats : []).slice(0, 4).map(item => ({ value: text(item?.value, 40), label: text(item?.label, 120) })),
    sectionColumns: [1, 2, 3].includes(Number(value.sectionColumns)) ? Number(value.sectionColumns) : 2
  };
};
export const legacyContent = (raw: any): any => {
  const allowed = [
    "brand",
    "navbar",
    "hero",
    "audiences",
    "features",
    "steps",
    "why",
    "testimonials",
    "about",
    "faq",
    "footer",
    "finalCta",
    "layout",
    "supportWidgetEnabled",
    "pricing"
  ];
  const v = migrateIcons(
    Object.fromEntries(Object.entries(object(raw)).filter(([k]) => allowed.includes(k)))
  );
  const clean = (value: any): any => {
    if (Array.isArray(value)) return value.map(clean);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([k]) =>
            !["__proto__", "constructor", "prototype"].includes(k) &&
            !/token|secret|password|api.?key|credential/i.test(k)
        )
        .map(([k, x]) => [k, /href|url$/i.test(k) ? safeLink(x) : clean(x)])
    );
  };
  const data = clean(v);
  if (data.layout) {
    const known = ["para-quem", "funcionalidades", "como-funciona", "beneficios", "depoimentos", "sobre", "faq", "planos", "contato"];
    const layout = object(data.layout);
    data.layout = {
      order: [...new Set((Array.isArray(layout.order) ? layout.order : []).filter(id => known.includes(id)))],
      hidden: [...new Set((Array.isArray(layout.hidden) ? layout.hidden : []).filter(id => known.includes(id)))]
    };
  }
  if (data.pricing) data.pricing = pricing(data.pricing);
  data.supportWidgetEnabled = data.supportWidgetEnabled !== false;
  if (data.hero)
    data.hero = {
      cardTitle: "Atendimento automático",
      cardDescription: "Exemplo ilustrativo de atendimento com IA.",
      cardLead: "Qualificação de leads com IA",
      cardOpportunity: "Oportunidades no CRM",
      ...data.hero
    };
  data.finalCta = {
    title: "Conheça as possibilidades para sua operação",
    subtitle: "Fale com nossa equipe e conheça as condições disponíveis.",
    label: data.navbar?.ctaLabel || "Conhecer a plataforma",
    href: data.hero?.primaryCta?.href || "/cadastro",
    ...data.finalCta
  };
  // Each destination is independent; absent fields keep the legacy frontend fallbacks.
  if (data.navbar) data.navbar.ctaNewTab = data.navbar.ctaNewTab === true;
  for (const cta of [data.hero?.primaryCta, data.hero?.secondaryCta, data.finalCta]) {
    if (cta) cta.newTab = cta.newTab === true;
  }
  if (data.hero) data.hero.imageAlt = text(data.hero.imageAlt, 300);
  if (data.testimonials) {
    data.testimonials.navigationLabel = text(data.testimonials.navigationLabel, 80) || "Exemplos de uso";
    data.testimonials.badgeMode = ["tag", "hidden"].includes(data.testimonials.badgeMode) ? data.testimonials.badgeMode : "illustrative";
    data.testimonials.badgeLabel = text(data.testimonials.badgeLabel, 80) || "Cenário ilustrativo";
    if (Object.prototype.hasOwnProperty.call(data.testimonials, "disclaimerText"))
      data.testimonials.disclaimerText = text(data.testimonials.disclaimerText, 500);
  }
  if (data.testimonials?.items)
    data.testimonials.items = data.testimonials.items.map((s: any) => ({
      ...s,
      imageAlt: text(s.imageAlt, 300),
      source: safeLink(s.source),
      authorization: text(s.authorization, 300),
      period: text(s.period, 120),
      kind: s.kind === "real" && text(s.authorization, 300) && safeLink(s.source) ? "real" : "example"
    }));
  return data;
};
export const identity = (raw: any): any => {
  const v = object(raw);
  return {
    name: text(v.name, 120),
    logoUrl: safeLink(v.logoUrl),
    faviconUrl: safeLink(v.faviconUrl),
    primaryColor: color(v.primaryColor),
    secondaryColor: color(v.secondaryColor, "#2563eb"),
    font: ["system", "serif"].includes(v.font) ? v.font : "system",
    phone: text(v.phone, 30).replace(/\D/g, ""),
    email: text(v.email, 200),
    loginUrl: safeLink(v.loginUrl || "/login"),
    privacyUrl: safeLink(v.privacyUrl),
    termsUrl: safeLink(v.termsUrl),
    social: (Array.isArray(v.social) ? v.social : [])
      .slice(0, 10)
      .map((x: any) => ({ label: text(x.label, 60), url: safeLink(x.url, false) })),
    embedDomains: (Array.isArray(v.embedDomains) ? v.embedDomains : [])
      .slice(0, 10)
      .map((x: any) => {
        const domain = text(x, 253).toLowerCase();
        if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(domain)) fail("Domínio do player inválido.");
        return domain;
      })
  };
};
export const tracking = (raw: any): any => {
  const v = object(raw),
    out: any = {};
  const patterns = {
    meta: /^\d{5,25}$/,
    ga4: /^G-[A-Z0-9]{4,20}$/,
    ads: /^AW-\d{5,20}$/,
    adsLabel: /^[a-zA-Z0-9_-]{1,100}$/,
    gtm: /^GTM-[A-Z0-9]{4,15}$/
  };
  Object.entries(patterns).forEach(([key, re]) => {
    const s = text(v[key], 100);
    if (s && !re.test(s)) fail(`Identificador de rastreamento inválido: ${key}`);
    out[key] = s;
  });
  if (out.gtm && (out.meta || out.ga4 || out.ads))
    fail("Use GTM ou tags diretas, evitando instalação duplicada.");
  if (out.adsLabel && !out.ads) fail("Informe também o ID do Google Ads.");
  return out;
};
export const video = (raw: any, domains: string[] = []): any => {
  const v = object(raw),
    type = ["youtube", "direct", "embed"].includes(v.type) ? v.type : "youtube";
  if (!v.url)
    return { type, url: "", cover: safeLink(v.cover), delay: 0, captions: safeLink(v.captions) };
  const url = safeLink(v.url, false);
  if (!url.startsWith("https://")) fail("Vídeo requer HTTPS.");
  const u = new URL(url);
  if (type === "youtube") {
    const id =
      u.hostname === "youtu.be"
        ? u.pathname.slice(1)
        : ["youtube.com", "www.youtube.com", "www.youtube-nocookie.com"].includes(u.hostname)
        ? u.searchParams.get("v") || u.pathname.split("/").pop()
        : "";
    if (!/^[a-zA-Z0-9_-]{11}$/.test(id || "")) fail("URL do YouTube inválida.");
    return {
      type,
      url: `https://www.youtube-nocookie.com/embed/${id}`,
      cover: safeLink(v.cover),
      delay: Math.min(7200, Math.max(0, Number(v.delay) || 0)),
      captions: ""
    };
  }
  if (type === "embed" && !domains.includes(u.hostname))
    fail("Player não autorizado. O Super Admin deve liberar o domínio da origem isolada.");
  return {
    type,
    url,
    cover: safeLink(v.cover),
    delay: type === "direct" ? Math.min(7200, Math.max(0, Number(v.delay) || 0)) : 0,
    captions: safeLink(v.captions)
  };
};
export const form = (raw: any): any => {
  const v = object(raw);
  const used = new Set<string>();
  const mapped = new Set<string>();
  const fields = (Array.isArray(v.fields) ? v.fields : []).slice(0, 20).map((item: any) => {
    const key = text(item.key, 60);
    if (
      !/^[a-z][a-z0-9_]*$/.test(key) ||
      used.has(key) ||
      [
        "tenant",
        "companyid",
        "pipelineid",
        "userid",
        "__proto__",
        "constructor",
        "prototype"
      ].includes(key.toLowerCase())
    )
      fail("Identificador de campo inválido ou repetido.");
    used.add(key);
    const type = ["name", "phone", "email", "company", "select", "text", "checkbox"].includes(
      item.type
    )
      ? item.type
      : "text";
    const mapping =
      ["name", "phone", "email", "companyName", "notes"].includes(item.mapping) ||
      /^custom:[1-9]\d*$/.test(String(item.mapping || ""))
        ? item.mapping
        : "";
    if (mapping && mapped.has(mapping)) fail("Mapeamento do CRM repetido.");
    if (mapping) mapped.add(mapping);
    if (["name", "phone", "email"].includes(mapping) && mapping !== type)
      fail("Nome, telefone e e-mail precisam do tipo correspondente para validar no servidor.");
    const options = text(item.options, 1000)
      .split("\n")
      .map(s => s.trim())
      .filter(Boolean)
      .slice(0, 30);
    if (type === "select" && !options.length) fail("Informe as opções do campo de seleção.");
    return {
      key,
      type,
      label: text(item.label, 120),
      help: text(item.help, 300),
      required: item.required === true,
      mapping,
      options: options.join("\n")
    };
  });
  if (
    v.enabled &&
    (!fields.some((f: any) => f.mapping === "name" && f.required) ||
      !fields.some((f: any) => ["phone", "email"].includes(f.mapping) && f.required))
  )
    fail("Formulário requer nome e telefone ou e-mail obrigatórios e mapeados.");
  if (v.enabled && !text(v.privacy, 1000))
    fail("Informe o aviso de privacidade exibido no aceite obrigatório.");
  const external = object(v.destination?.external);
  return {
    enabled: v.enabled === true,
    title: text(v.title, 150),
    description: text(v.description),
    button: text(v.button || "Enviar", 80),
    privacy: text(v.privacy, 1000),
    marketing: text(v.marketing, 500),
    success: text(v.success || "Cadastro recebido.", 500),
    redirect: safeLink(v.redirect),
    fields,
    destination: {
      webhookId: Number(v.destination?.webhookId) || null,
      ownerUserId: Number(v.destination?.ownerUserId) || null,
      newOpportunity: v.destination?.newOpportunity === true,
      external: {
        enabled: external.enabled === true,
        url: external.enabled ? safeLink(external.url, false) : "",
        secret: text(external.secret, 512)
      }
    }
  };
};
export const content = (kind: string, raw: any, domains: string[] = []): any => {
  const v = object(raw);
  if (Buffer.byteLength(JSON.stringify(v)) > 512000) fail("Conteúdo excede 500 KB.");
  const canonical = safeLink(v.seo?.canonical);
  if (canonical && !canonical.startsWith("/"))
    fail("Canonical deve ser um caminho interno desta marca.");
  const seo = {
    title: text(v.seo?.title, 200),
    description: text(v.seo?.description, 320),
    image: safeLink(v.seo?.image),
    canonical,
    noindex: v.seo?.noindex === true
  };
  const base = {
    title: text(v.title, 200),
    subtitle: text(v.subtitle, 2000),
    seo,
    icon: normalizeIcon(v.icon),
    locale: "pt-br",
    supportWidgetEnabled: v.supportWidgetEnabled !== false
  };
  if (kind === "category")
    return { ...base, order: Math.min(999, Math.max(0, Number(v.order) || 0)) };
  if (kind === "article")
    return {
      ...base,
      body: text(v.body, 60000),
      categoryId: text(v.categoryId, 36),
      tags: text(v.tags, 1000),
      author: text(v.author, 120),
      tutorialId: Number(v.tutorialId) || null,
      video: video(v.video, domains),
      image: safeLink(v.image)
    };
  const cta = object(v.cta);
  return {
    ...base,
    brand: v.brand ? identity(v.brand) : null,
    menuHidden: v.menuHidden === true,
    design: pageDesign(v.design),
    pricing: pricing(v.pricing),
    cta: {
      label: text(cta.label, 100),
      action: ["url", "whatsapp", "form", "demo", "signup"].includes(cta.action)
        ? cta.action
        : "url",
      url: safeLink(cta.url),
      phone: text(cta.phone, 30).replace(/\D/g, "")
    },
    video: video(v.video, domains),
    form: form(v.form),
    tracking: tracking(v.tracking),
    sections: (Array.isArray(v.sections) ? v.sections : [])
      .slice(0, 30)
      .map((s: any, i: number) => ({
        id: slug(s.id || `secao-${i + 1}`),
        title: text(s.title, 200),
        subtitle: text(s.subtitle, 2000),
        body: text(s.body, 10000),
        visible: s.visible !== false,
        icon: normalizeIcon(s.icon),
        type: ["text", "faq", "example", "case", "plan", "gallery"].includes(s.type)
          ? s.type
          : "text",
        image: safeLink(s.image),
        imageAlt: text(s.imageAlt, 300),
        tone: ["green", "blue"].includes(s.tone) ? s.tone : "plain",
        source: safeLink(s.source),
        authorization: text(s.authorization, 300),
        period: text(s.period, 120),
        person: text(s.person, 120),
        planId: Number(s.planId) || null
      })),
    legacy: kind === "sales" && v.legacy ? legacyContent(v.legacy) : undefined
  };
};
export const validateSubmission = (config: any, raw: any): Record<string, any> => {
  if (!config?.enabled) fail("Formulário indisponível.");
  const values = object(raw),
    result: any = {},
    errors: any = {};
  config.fields.forEach((f: any) => {
    let v: any = f.type === "checkbox" ? values[f.key] === true : text(values[f.key], 2000);
    if (f.required && !v) errors[f.key] = "Campo obrigatório.";
    if (v && f.type === "name" && (v.length < 2 || v.length > 200))
      errors[f.key] = "Nome deve ter entre 2 e 200 caracteres.";
    if (v && f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
      errors[f.key] = "E-mail inválido.";
    if (v && f.type === "phone") {
      v = v.replace(/\D/g, "").replace(/^0+/, "");
      if (v.length === 10 || v.length === 11) v = `55${v}`;
      if (!/^\d{8,15}$/.test(v)) errors[f.key] = "Telefone inválido; inclua DDD.";
    }
    if (v && f.type === "select" && !f.options.split("\n").includes(v))
      errors[f.key] = "Opção inválida.";
    result[f.key] = v;
  });
  if (Object.keys(errors).length) {
    const e: any = new AppError("Confira os campos indicados.", 422);
    e.fields = errors;
    throw e;
  }
  return result;
};
