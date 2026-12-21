export const pagePath = (page) =>
  (({
    sales: "/vendas/",
    vsl: "/vsl/",
    capture: "/cadastro/",
    article: "/suporte/pt-br/artigos/",
    category: "/suporte/pt-br?categoria=",
  }[page.kind] || "/") + page.slug);
export const clone = (v) => JSON.parse(JSON.stringify(v));
export const defaults = (kind) => ({
  kind,
  slug: "",
  title: "",
  content: {
    title: "",
    subtitle: "",
    body: "",
    categoryId: "",
    tutorialId: "",
    tags: "",
    author: "",
    icon: { name: kind === "article" ? "book" : "chat", size: 32 },
    seo: { title: "", description: "", image: "", noindex: false },
    cta: { label: "", action: "form", url: "", phone: "" },
    video: { type: "youtube", url: "", cover: "", captions: "", delay: 0 },
    tracking: { meta: "", ga4: "", ads: "", adsLabel: "", gtm: "" },
    form: {
      enabled: kind === "capture",
      title: "Fale com nossa equipe",
      description: "",
      button: "Enviar cadastro",
      privacy: "",
      marketing: "",
      success: "Cadastro recebido. Nossa equipe entrará em contato.",
      redirect: "",
      destination: { webhookId: "", ownerUserId: "", newOpportunity: false },
      fields: [
        { key: "name", type: "name", label: "Nome", required: true, mapping: "name" },
        {
          key: "phone",
          type: "phone",
          label: "Telefone com DDD",
          required: true,
          mapping: "phone",
        },
        { key: "email", type: "email", label: "E-mail", required: false, mapping: "email" },
      ],
    },
    sections: [],
  },
});
export const safeHref = (v) =>
  typeof v === "string" &&
  (/^https:\/\//.test(v) || /^\/(?!\/)/.test(v) || /^#[a-z0-9-]+$/i.test(v))
    ? v
    : "";
export const textOnColor = (hex) => {
  const rgb = [1, 3, 5]
    .map((i) => parseInt((hex || "#065183").slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 0.179 ? "#000000" : "#ffffff";
};
