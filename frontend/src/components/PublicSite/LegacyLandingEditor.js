import React from "react";
import {
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Box,
  Typography,
  TextField,
  IconButton,
  Button,
  FormControlLabel,
  Checkbox,
} from "@material-ui/core";
import ExpandMore from "@material-ui/icons/ExpandMore";
import ArrowUpward from "@material-ui/icons/ArrowUpward";
import ArrowDownward from "@material-ui/icons/ArrowDownward";
import Delete from "@material-ui/icons/DeleteOutline";
import { IconPicker } from "./SiteIcon";
import { clone } from "./siteUtils";
import { sectionKeys } from "./LegacyLayout";
const labels = {
  brand: "Marca",
  navbar: "Navegação",
  hero: "Topo e cartão do hero",
  audiences: "Segmentos",
  features: "Funcionalidades e faixa de recursos",
  steps: "Como funciona",
  why: "Benefícios",
  testimonials: "Depoimentos e exemplos",
  about: "Sobre",
  faq: "Perguntas frequentes",
  footer: "Rodapé",
  finalCta: "Bloco final",
  layout: "Ordem e visibilidade",
  title: "Título",
  subtitle: "Subtítulo",
  description: "Descrição",
  label: "Rótulo",
  href: "Destino",
  icon: "Ícone",
  text: "Texto",
  name: "Nome",
  role: "Cargo",
  source: "Fonte",
  authorization: "Autorização",
  period: "Período",
  primaryCta: "CTA principal",
  secondaryCta: "CTA secundário",
  tags: "Faixa de recursos",
  links: "Links e âncoras",
  ctaLabel: "Rótulo do botão",
  items: "Itens",
  stats: "Capacidades ou métricas comprovadas",
  value: "Valor",
  highlight: "Texto destacado",
  question: "Pergunta",
  answer: "Resposta",
  cardTitle: "Título do cartão",
  cardDescription: "Descrição do cartão",
  cardLead: "Texto de qualificação",
  cardOpportunity: "Texto de oportunidade",
  loginLabel: "Rótulo de acesso",
  footerText: "Texto final",
  footerLinkLabel: "Rótulo de contato",
  footerLinkHref: "Destino de contato",
};
export default function LegacyLandingEditor({ value, onChange }) {
  const set = (keys, v) => {
    const n = clone(value);
    let node = n;
    keys.slice(0, -1).forEach((k) => {
      node = node[k];
    });
    node[keys[keys.length - 1]] = v;
    onChange(n);
  };
  const render = (v, keys) => {
    const key = keys[keys.length - 1],
      label = labels[key] || key;
    if (key === "icon") return <IconPicker value={v} onChange={(x) => set(keys, x)} />;
    if (Array.isArray(v))
      return (
        <Box>
          <Typography variant="subtitle2">{label}</Typography>
          {v.map((item, i) => (
            <Box
              key={i}
              style={{ padding: 16, border: "1px solid #dce4ef", borderRadius: 8, marginTop: 8 }}
            >
              <Box display="flex">
                <Typography>Item {i + 1}</Typography>
                <IconButton
                  aria-label="Subir item"
                  disabled={!i}
                  onClick={() => {
                    const n = clone(v);
                    [n[i], n[i - 1]] = [n[i - 1], n[i]];
                    set(keys, n);
                  }}
                >
                  <ArrowUpward />
                </IconButton>
                <IconButton
                  aria-label="Descer item"
                  disabled={i === v.length - 1}
                  onClick={() => {
                    const n = clone(v);
                    [n[i], n[i + 1]] = [n[i + 1], n[i]];
                    set(keys, n);
                  }}
                >
                  <ArrowDownward />
                </IconButton>
                <IconButton
                  aria-label="Excluir item"
                  onClick={() =>
                    set(
                      keys,
                      v.filter((_, j) => i !== j)
                    )
                  }
                >
                  <Delete />
                </IconButton>
              </Box>
              {render(item, [...keys, i])}
            </Box>
          ))}
          <Button
            onClick={() => {
              const template =
                typeof v[0] === "object"
                  ? Object.fromEntries(
                      Object.keys(v[0]).map((k) => [k, k === "icon" ? { name: "help" } : ""])
                    )
                  : "";
              set(keys, [...v, template]);
            }}
          >
            Adicionar item
          </Button>
        </Box>
      );
    if (v && typeof v === "object")
      return (
        <Box style={{ display: "grid", gap: 16 }}>
          {Object.entries(v).map(([k, item]) => (
            <React.Fragment key={k}>{render(item, [...keys, k])}</React.Fragment>
          ))}
        </Box>
      );
    return (
      <TextField
        fullWidth
        variant="outlined"
        size="small"
        label={label}
        value={v ?? ""}
        multiline={!/url|href|color|name|label|highlight/i.test(String(key))}
        rows={/description|subtitle|text|answer/i.test(String(key)) ? 3 : 1}
        onChange={(e) => set(keys, e.target.value)}
      />
    );
  };
  const order = value.layout?.order || Object.keys(sectionKeys),
    hidden = value.layout?.hidden || [];
  const layout = (next) => onChange({ ...clone(value), layout: { order, hidden, ...next } });
  return (
    <Box>
      <Typography variant="h6">Conteúdo original preservado</Typography>
      <Typography variant="caption">
        Edite aqui para salvar na versão desta página. Revise métricas e depoimentos antigos antes
        de publicar.
      </Typography>
      <Accordion>
        <AccordionSummary expandIcon={<ExpandMore />}>
          <Typography>Ordenação e visibilidade de seções</Typography>
        </AccordionSummary>
        <AccordionDetails style={{ display: "block" }}>
          {order.map((id, i) => (
            <Box key={id} display="flex" alignItems="center">
              <FormControlLabel
                control={
                  <Checkbox
                    checked={!hidden.includes(id)}
                    onChange={(e) =>
                      layout({
                        hidden: e.target.checked ? hidden.filter((x) => x !== id) : [...hidden, id],
                      })
                    }
                  />
                }
                label={labels[sectionKeys[id]] || id}
              />
              <IconButton
                aria-label="Subir seção"
                disabled={!i}
                onClick={() => {
                  const next = [...order];
                  [next[i], next[i - 1]] = [next[i - 1], next[i]];
                  layout({ order: next });
                }}
              >
                <ArrowUpward />
              </IconButton>
              <IconButton
                aria-label="Descer seção"
                disabled={i === order.length - 1}
                onClick={() => {
                  const next = [...order];
                  [next[i], next[i + 1]] = [next[i + 1], next[i]];
                  layout({ order: next });
                }}
              >
                <ArrowDownward />
              </IconButton>
            </Box>
          ))}
        </AccordionDetails>
      </Accordion>
      {Object.entries(value)
        .filter(([key]) => key !== "layout")
        .map(([key, v]) => (
          <Accordion key={key}>
            <AccordionSummary expandIcon={<ExpandMore />}>
              <Typography>{labels[key] || key}</Typography>
            </AccordionSummary>
            <AccordionDetails style={{ display: "block" }}>{render(v, [key])}</AccordionDetails>
          </Accordion>
        ))}
    </Box>
  );
}
