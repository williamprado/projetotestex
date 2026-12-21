import React, { useEffect, useRef, useState } from "react";
import { Box, Button, Container, Typography } from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import CheckCircleOutline from "@material-ui/icons/CheckCircleOutline";
import { openApi } from "../../services/api";
import { defaultPricing, planCard, planColor, planFirstMonthAmount, planPeriod, planPrice, planSignupUrl, planTextColor, selectedPublicPlans } from "./publicPlans";
import "./public-plan-effects.css";

const useStyles = makeStyles(theme => ({
  root: { padding: "64px 0", background: "linear-gradient(145deg,#ecfdf5,#eff6ff)", color: "#0f172a" },
  heading: { textAlign: "center", fontSize: "clamp(1.7rem,4vw,2.3rem)", fontWeight: 800, marginBottom: 12 },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,260px),1fr))", gap: 24, marginTop: 32 },
  card: { position: "relative", borderRadius: 20, padding: 28, background: "#fff", border: "1px solid #cbd5e1", display: "flex", flexDirection: "column", minWidth: 0, overflowWrap: "anywhere" },
  featured: { border: "2px solid #047857", boxShadow: "0 12px 36px #04785714" },
  button: { marginTop: "auto", minHeight: 44, "&:hover": { boxShadow: "0 4px 12px #0003" }, "&:focus-visible": { outline: "3px solid #2563eb", outlineOffset: 3 } },
  feature: { display: "flex", gap: 8, alignItems: "center", marginBottom: 10, fontSize: 14 },
  price: { fontSize: "2rem", fontWeight: 800, marginTop: 16, [theme.breakpoints.down("xs")]: { fontSize: "1.8rem" } }
}));

export default function PublicPlanSection({ config, preview = false, plans: suppliedPlans }) {
  const classes = useStyles();
  const pricing = { ...defaultPricing, ...config };
  const [plans, setPlans] = useState([]);
  const [status, setStatus] = useState("loading");
  const [retry, setRetry] = useState(0);
  const section = useRef(null);
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (!pricing.enabled || pricing.animation !== "reveal") return undefined;
    if (typeof IntersectionObserver === "undefined") { setRevealed(true); return undefined; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setRevealed(true); observer.disconnect(); }
    }, { threshold: 0 });
    if (section.current) observer.observe(section.current);
    return () => observer.disconnect();
  }, [pricing.enabled, pricing.animation]);
  useEffect(() => {
    if (!pricing.enabled || suppliedPlans) return undefined;
    let active = true;
    setStatus("loading");
    openApi.get("/public-site/plans", { timeout: 12000 }).then(({ data }) => {
      if (active) { setPlans(Array.isArray(data) ? data : []); setStatus("ready"); }
    }).catch(() => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, [pricing.enabled, suppliedPlans, retry]);
  if (!pricing.enabled) return null;
  const visible = selectedPublicPlans(suppliedPlans || plans, pricing.planIds);
  const background = planColor(pricing.sectionBackground, "");
  const sectionText = background ? planTextColor(background) : "#0f172a";
  return <Box ref={section} className={`${classes.root} wa-public-plans`} style={{ ...(background ? { background } : {}), color: sectionText }}>
    <Container maxWidth="lg">
      <Typography component="h2" className={classes.heading}>{pricing.title}</Typography>
      <Typography align="center" style={{ color: sectionText }}>{pricing.subtitle}</Typography>
      {!suppliedPlans && status === "loading" && <Typography role="status" align="center" style={{ padding: 32 }}>Carregando planos…</Typography>}
      {!suppliedPlans && status === "error" && <Box textAlign="center" padding={3}><Typography role="alert">Não foi possível carregar os planos.</Typography><Button onClick={() => setRetry(value => value + 1)}>Tentar novamente</Button></Box>}
      {(suppliedPlans || status === "ready") && visible.length === 0 && <Typography align="center" style={{ padding: 32 }}>Nenhum plano disponível nesta página no momento.</Typography>}
      <div className={classes.grid} style={pricing.layout === "compact" ? { gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))", gap: 16 } : undefined}>{visible.map((plan, index) => {
        const features = [["users", "usuário(s)"], ["connections", "conexão(ões)"], ["queues", "fila(s)"]].filter(([field]) => Number.isFinite(Number(plan[field])) && plan[field] !== null).map(([field, label]) => `${plan[field]} ${label}`);
        [["useWhatsapp", "WhatsApp"], ["useInstagram", "Instagram"], ["useFacebook", "Facebook Messenger"], ["useKanban", "CRM Kanban"], ["useOpenAi", "Inteligência artificial"], ["useCampaigns", "Campanhas"], ["useSchedules", "Agendamentos"]].forEach(([field, label]) => { if (plan[field] === true) features.push(label); });
        const featured = String(plan.id) === String(pricing.featuredPlanId);
        const appearance = planCard(pricing, plan.id), text = planTextColor(appearance.backgroundColor);
        const badge = appearance.badge || (featured ? "PLANO EM DESTAQUE" : "");
        const buttonLabel = appearance.buttonLabel || pricing.buttonLabel;
        const firstMonth = planFirstMonthAmount(plan);
        const effect = pricing.animation === "float" ? "wa-plan-float" : pricing.animation === "reveal" && revealed ? "wa-plan-reveal" : "";
        return <article key={plan.id} className={`${classes.card} ${featured ? classes.featured : ""} wa-plan-card ${effect}`} style={{ backgroundColor: appearance.backgroundColor, color: text, borderColor: appearance.borderColor || (featured ? "#047857" : "#cbd5e1"), padding: pricing.layout === "compact" ? 20 : 28, animationDelay: `${index * 90}ms` }}>
          {badge && <Typography variant="caption" style={{ color: text, fontWeight: 700, marginBottom: 12 }}>{badge}</Typography>}
          <Typography component="h3" style={{ fontSize: 23, fontWeight: 800 }}>{plan.name}</Typography>
          {appearance.description && <Typography variant="body2" style={{ marginTop: 12, whiteSpace: "pre-line" }}>{appearance.description}</Typography>}
          <Typography className={classes.price}>{planPrice(firstMonth === null ? plan.amount : firstMonth)}</Typography>
          <Typography style={{ color: text, marginBottom: 20 }}>{firstMonth === null ? `por ${planPeriod(plan.recurrence)}` : `no primeiro mês; depois ${planPrice(plan.amount)} por mês`}</Typography>
          <Box marginBottom={3}>{[...features, ...appearance.extraFeatures].map((feature, i) => <div className={classes.feature} key={`${i}-${feature}`}><CheckCircleOutline style={{ color: text, fontSize: 19, flexShrink: 0 }} /><span>{feature}</span></div>)}</Box>
          <Button component="a" href={preview ? undefined : planSignupUrl(plan.id)} disabled={preview} className={classes.button} style={{ backgroundColor: appearance.buttonColor, color: planTextColor(appearance.buttonColor) }} aria-label={`${buttonLabel}: ${plan.name}`}>{buttonLabel}</Button>
        </article>;
      })}</div>
    </Container>
  </Box>;
}
