export const defaultPricing = {
  enabled: false,
  title: "Escolha o plano para sua operação",
  subtitle: "Compare os recursos e escolha como começar.",
  planIds: [],
  featuredPlanId: null,
  buttonLabel: "Escolher plano",
  layout: "grid",
  animation: "none",
  sectionBackground: "",
  cards: {}
};

export const planPeriod = recurrence => ({ MENSAL: "mês", TRIMESTRAL: "trimestre", SEMESTRAL: "semestre", ANUAL: "ano" }[String(recurrence || "").toUpperCase()] || "período contratado");
export const planPrice = amount => {
  const value = Number(amount);
  return amount !== null && amount !== "" && Number.isFinite(value) && value >= 0
    ? value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "Consulte as condições";
};
export const selectedPublicPlans = (plans, ids = []) => ids.map(id => plans.find(plan => String(plan.id) === String(id))).filter(Boolean);
export const planSignupUrl = id => `/cadastro?planId=${encodeURIComponent(id)}`;
export const planBillingLabel = plan => {
  const intro = planFirstMonthAmount(plan);
  return intro === null ? `${planPrice(plan.amount)} / ${planPeriod(plan.recurrence)}`
    : `${planPrice(intro)} no primeiro mês; depois ${planPrice(plan.amount)} / mês`;
};
export const resolvePublicPlan = (plans, requestedId) => requestedId
  ? plans.find(plan => String(plan.id) === String(requestedId)) || null
  : plans[0] || null;

export const planColor = (value, fallback) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
export const planTextColor = value => {
  const hex = planColor(value, "#ffffff");
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
  return rgb.reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0) > 0.182 ? "#050505" : "#ffffff";
};
export const planCard = (pricing, id) => {
  const value = pricing?.cards?.[String(id)] || {};
  return {
    description: typeof value.description === "string" ? value.description.slice(0, 500) : "",
    badge: typeof value.badge === "string" ? value.badge.slice(0, 60) : "",
    extraFeatures: Array.isArray(value.extraFeatures) ? value.extraFeatures.filter(x => typeof x === "string").slice(0, 15).map(x => x.slice(0, 160)).filter(x => x.trim()) : [],
    backgroundColor: planColor(value.backgroundColor, "#ffffff"),
    borderColor: planColor(value.borderColor, ""),
    buttonColor: planColor(value.buttonColor, "#047857"),
    buttonLabel: typeof value.buttonLabel === "string" ? value.buttonLabel.slice(0, 80) : ""
  };
};
export const planFirstMonthAmount = plan => {
  const first = Number(plan.firstMonthAmount), regular = Number(plan.amount);
  return String(plan.recurrence || "").toUpperCase() === "MENSAL" && Number.isFinite(first) && Number.isFinite(regular) && first > 0 && first < regular ? first : null;
};
