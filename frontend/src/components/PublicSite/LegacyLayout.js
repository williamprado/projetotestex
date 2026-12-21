import React from "react";
import { normalizedLegacyOrder } from "./legacySectionOrder";
export const sectionKeys = {
  "para-quem": "audiences",
  funcionalidades: "features",
  "como-funciona": "steps",
  beneficios: "why",
  depoimentos: "testimonials",
  sobre: "about",
  faq: "faq",
  planos: "pricing",
  contato: "finalCta",
};
export const visibleLegacySections = (content) =>
  Object.keys(sectionKeys).filter((id) => {
    const section = content[sectionKeys[id]];
    if (id === "planos") return section?.enabled === true && !content.layout?.hidden?.includes(id);
    if (content.layout?.hidden?.includes(id)) return false;
    if (Array.isArray(section?.items)) return section.items.length > 0;
    return Boolean(section?.description || section?.title || section?.tagline || id === "contato");
  });
export default function LegacyLayout({ content, children, ...props }) {
  const items = React.Children.toArray(children),
    visible = visibleLegacySections(content),
    order = normalizedLegacyOrder(content.layout?.order);
  const sections = items
    .filter((c) => c.type === "section" && visible.includes(c.props.id))
    .sort((a, b) => {
      const ai = order.indexOf(a.props.id),
        bi = order.indexOf(b.props.id);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
    });
  return (
    <div {...props}>
      {items.filter((c) => c.type !== "section" && c.type !== "footer")}
      {sections}
      {items.filter((c) => c.type === "footer")}
    </div>
  );
}
