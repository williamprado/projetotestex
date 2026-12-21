export const legacySectionLabels = {
  "para-quem": "Para quem é (segmentos)",
  funcionalidades: "Funcionalidades",
  "como-funciona": "Como funciona (passos)",
  beneficios: "Por que escolher (benefícios)",
  depoimentos: "Exemplos de uso e depoimentos",
  sobre: "Sobre a plataforma",
  faq: "Perguntas Frequentes",
  planos: "Planos do sistema",
  contato: "CTA final"
};
export const normalizedLegacyOrder = order => {
  const known = Object.keys(legacySectionLabels);
  const selected = Array.isArray(order) ? [...new Set(order.filter(id => known.includes(id)))] : [];
  return [...selected, ...known.filter(id => !selected.includes(id))];
};
export const moveLegacySection = (order, from, to) => {
  const next = normalizedLegacyOrder(order);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= next.length || to >= next.length) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
};
