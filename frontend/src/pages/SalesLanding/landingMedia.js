export const safeLandingLink = value => {
  const link = String(value || "").trim();
  if (/^\/(?![\/\\])[^\\\s]*$/.test(link) || /^#[a-z][a-z0-9-]*$/i.test(link)) return link;
  try { const url = new URL(link); return url.protocol === "https:" && !url.username && !url.password ? url.href : ""; } catch { return ""; }
};
export const ctaProps = (value, fallback) => ({
  href: safeLandingLink(value?.href) || fallback,
  target: value?.newTab === true ? "_blank" : undefined,
  rel: value?.newTab === true ? "noopener noreferrer" : undefined
});
export const exampleLabel = content => content.testimonials?.navigationLabel || "Exemplos de uso";
export const testimonialDisclosure = config => typeof config?.disclaimerText === "string"
  ? config.disclaimerText.trim()
  : "Cenários ilustrativos com personagens fictícios. Não são depoimentos de clientes ou garantias de resultado.";
export const testimonialBadge = (config, item) => {
  if (config?.badgeMode === "hidden") return "";
  if (config?.badgeMode === "tag") return item.tag || "";
  return item.kind === "example" ? (config?.badgeLabel || "Cenário ilustrativo") : item.tag || "";
};

export const safeBrandColor = (value, fallback) => /^#[0-9a-f]{6}$/i.test(String(value)) ? value : /^#[0-9a-f]{3}$/i.test(String(value)) ? "#" + value.slice(1).split("").map(c => c + c).join("") : fallback;
const rgb = color => { const hex = safeBrandColor(color, "#0f172a"); return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); };
const luminance = channels => channels.map(n => n / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4).reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
export const textOnBrand = color => luminance(rgb(color)) > 0.1826 ? "#050505" : "#ffffff";
// Keep the configured hue, deriving a readable foreground on pale surfaces.
export const readableBrand = color => {
  let channels = rgb(color);
  while (luminance(channels) > 0.16) channels = channels.map(n => Math.floor(n * 0.9));
  return "#" + channels.map(n => n.toString(16).padStart(2, "0")).join("");
};
