import React, { useEffect, useState } from "react";
import { Box, Button, Checkbox, FormControlLabel, MenuItem, Switch, TextField, Typography } from "@material-ui/core";
import api from "../../services/api";
import { defaultPricing, planColor, planPeriod, planPrice } from "./publicPlans";

let editorSequence = 0;

export default function PricingEditor({ value, onChange }) {
  const [prefix] = useState(() => `pricing-${++editorSequence}`);
  const pricing = { ...defaultPricing, ...value };
  const [plans, setPlans] = useState([]);
  const [status, setStatus] = useState("loading");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setStatus("loading");
    api.get("/site-admin/plans", { timeout: 12000 }).then(({ data }) => {
      if (active) { setPlans(Array.isArray(data) ? data : []); setStatus("ready"); }
    }).catch(() => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, [retry]);
  const change = (field, next) => onChange({ ...pricing, [field]: next });
  const ids = pricing.planIds || [];
  const selected = plans.filter(plan => ids.some(id => String(id) === String(plan.id)));
  const changeCard = (id, field, next) => onChange({ ...pricing, cards: { ...pricing.cards, [id]: { ...pricing.cards?.[id], [field]: next } } });
  return <Box style={{ display: "grid", gap: 12, width: "100%" }}>
    <FormControlLabel label="Exibir planos nesta página" control={<Switch checked={pricing.enabled === true} onChange={event => change("enabled", event.target.checked)} color="primary" />} />
    <TextField id={`${prefix}-title`} label="Título da seção" variant="outlined" size="small" value={pricing.title} onChange={e => change("title", e.target.value)} inputProps={{ maxLength: 180 }} />
    <TextField id={`${prefix}-subtitle`} label="Subtítulo" variant="outlined" size="small" value={pricing.subtitle} onChange={e => change("subtitle", e.target.value)} inputProps={{ maxLength: 500 }} />
    <TextField id={`${prefix}-button`} label="Texto do botão de seleção" variant="outlined" size="small" value={pricing.buttonLabel} onChange={e => change("buttonLabel", e.target.value)} inputProps={{ maxLength: 80 }} />
    <TextField id={`${prefix}-layout`} select label="Layout dos planos" variant="outlined" size="small" value={pricing.layout || "grid"} onChange={e => change("layout", e.target.value)}>
      <MenuItem value="grid">Cartões amplos</MenuItem><MenuItem value="compact">Cartões compactos</MenuItem>
    </TextField>
    <TextField id={`${prefix}-animation`} select label="Efeito dos cartões" variant="outlined" size="small" value={pricing.animation || "none"} onChange={e => change("animation", e.target.value)}>
      <MenuItem value="none">Sem animação</MenuItem><MenuItem value="float">Flutuação suave</MenuItem><MenuItem value="reveal">Entrada ao visualizar</MenuItem>
    </TextField>
    <Box display="flex" alignItems="center" style={{ gap: 12 }}><TextField id={`${prefix}-background`} type="color" label="Fundo da seção" variant="outlined" size="small" value={planColor(pricing.sectionBackground, "#ecfdf5")} onChange={e => change("sectionBackground", e.target.value)} InputLabelProps={{ shrink: true }} /><Button size="small" onClick={() => change("sectionBackground", "")}>Restaurar fundo padrão</Button></Box>
    <Typography variant="body2">Selecione planos públicos cadastrados em Sistema → Planos. Preços, recursos e limites acompanham o cadastro do plano; o cliente criará a conta com o plano escolhido.</Typography>
    {status === "loading" && <Typography role="status">Carregando catálogo de planos…</Typography>}
    {status === "error" && <Box><Typography role="alert" color="error">Não foi possível carregar o catálogo. Suas escolhas foram preservadas.</Typography><Button onClick={() => setRetry(n => n + 1)}>Tentar novamente</Button></Box>}
    {status === "ready" && !plans.length && <Typography>Nenhum plano público. Marque os planos desejados como públicos no cadastro de planos.</Typography>}
    {plans.map(plan => <FormControlLabel key={plan.id} label={`${plan.name} · ${planPrice(plan.amount)} / ${planPeriod(plan.recurrence)}`} control={<Checkbox checked={ids.some(id => String(id) === String(plan.id))} color="primary" onChange={e => {
      const next = e.target.checked ? [...ids, plan.id] : ids.filter(id => String(id) !== String(plan.id));
      onChange({ ...pricing, planIds: next, featuredPlanId: next.some(id => String(id) === String(pricing.featuredPlanId)) ? pricing.featuredPlanId : null });
    }} />} />)}
    {status === "ready" && ids.some(id => !plans.some(plan => String(plan.id) === String(id))) && <Box><Typography role="status" color="textSecondary">Um plano selecionado foi removido ou deixou de ser público. Ele não aparecerá na página.</Typography><Button onClick={() => {
      const available = ids.filter(id => plans.some(plan => String(plan.id) === String(id)));
      onChange({ ...pricing, planIds: available, featuredPlanId: available.some(id => String(id) === String(pricing.featuredPlanId)) ? pricing.featuredPlanId : null });
    }}>Remover planos indisponíveis</Button></Box>}
    <TextField id={`${prefix}-featured`} select variant="outlined" size="small" label="Plano em destaque" value={selected.some(plan => String(plan.id) === String(pricing.featuredPlanId)) ? pricing.featuredPlanId : ""} onChange={e => change("featuredPlanId", e.target.value || null)}>
      <MenuItem value="">Sem destaque</MenuItem>{selected.map(plan => <MenuItem key={plan.id} value={plan.id}>{plan.name}</MenuItem>)}
    </TextField>
    <Typography variant="body2">Personalize a apresentação de cada plano abaixo. As informações adicionais descrevem o serviço e não alteram recursos, limites ou valores de cobrança. Descontos são configurados em Sistema → Planos.</Typography>
    {selected.map(plan => {
      const card = pricing.cards?.[plan.id] || {};
      return <Box key={plan.id} style={{ display: "grid", gap: 12, border: "1px solid #dce4ef", padding: 16, borderRadius: 12 }}>
        <Typography component="h3" variant="subtitle1" style={{ fontWeight: 700 }}>{plan.name} · Personalização</Typography>
        <TextField id={`${prefix}-${plan.id}-description`} label="Descrição do plano" variant="outlined" size="small" multiline minRows={2} value={card.description || ""} inputProps={{ maxLength: 500 }} onChange={e => changeCard(plan.id, "description", e.target.value)} />
        <TextField id={`${prefix}-${plan.id}-features`} label="Informações adicionais (uma por linha, até 15)" variant="outlined" size="small" multiline minRows={3} value={(card.extraFeatures || []).join("\n")} helperText="Até 160 caracteres por linha. Preencha apenas serviços e condições realmente incluídos." onChange={e => changeCard(plan.id, "extraFeatures", e.target.value.split("\n").slice(0, 15).map(line => line.slice(0, 160)))} />
        <TextField id={`${prefix}-${plan.id}-badge`} label="Selo do plano (opcional)" variant="outlined" size="small" value={card.badge || ""} inputProps={{ maxLength: 60 }} onChange={e => changeCard(plan.id, "badge", e.target.value)} />
        <TextField id={`${prefix}-${plan.id}-button`} label="Texto do botão deste plano (opcional)" variant="outlined" size="small" value={card.buttonLabel || ""} inputProps={{ maxLength: 80 }} onChange={e => changeCard(plan.id, "buttonLabel", e.target.value)} />
        <Box display="flex" flexWrap="wrap" style={{ gap: 12 }}>
          {[["backgroundColor", "Fundo do cartão", "#ffffff"], ["borderColor", "Borda do cartão", "#cbd5e1"], ["buttonColor", "Cor do botão", "#047857"]].map(([field, label, fallback]) => <TextField key={field} id={`${prefix}-${plan.id}-${field}`} type="color" label={label} variant="outlined" size="small" value={planColor(card[field], fallback)} InputLabelProps={{ shrink: true }} onChange={e => changeCard(plan.id, field, e.target.value)} />)}
        </Box>
        <Button size="small" onClick={() => {
          const cards = { ...pricing.cards }; delete cards[plan.id]; onChange({ ...pricing, cards });
        }}>Restaurar aparência deste plano</Button>
      </Box>;
    })}
  </Box>;
}
