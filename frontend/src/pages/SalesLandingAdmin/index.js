import React, { useCallback, useEffect, useState } from "react";
import {
  Box,
  Typography,
  Paper,
  Button,
  TextField,
  IconButton,
  Tooltip,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  FormControlLabel,
  Switch,
  CircularProgress,
  Dialog,
  AppBar,
  Toolbar,
  Slide,
  MenuItem
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import ExpandMoreIcon from "@material-ui/icons/ExpandMore";
import AddIcon from "@material-ui/icons/Add";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import VisibilityIcon from "@material-ui/icons/Visibility";
import CloseIcon from "@material-ui/icons/Close";
import SaveIcon from "@material-ui/icons/Save";
import { toast } from "react-toastify";

import LandingImageEditor from "./LandingImageEditor";
import { safeLandingLink, testimonialDisclosure } from "../SalesLanding/landingMedia";
import useSettings from "../../hooks/useSettings";
import toastError from "../../errors/toastError";
import SalesLanding from "../SalesLanding";
import defaultContent, { mergeContent } from "../SalesLanding/defaultContent";
import { IconPicker } from "../../components/PublicSite/SiteIcon";
import PricingEditor from "../../components/PublicSite/PricingEditor";
import OrderableLegacySections from "../../components/PublicSite/OrderableLegacySections";

const useStyles = makeStyles(theme => ({
  root: {
    padding: theme.spacing(3),
    minHeight: "100vh",
    backgroundColor: "#f5f7fb",
    display: "flex",
    flexDirection: "column",
    gap: theme.spacing(2),
    minWidth: 0,
    [theme.breakpoints.down("xs")]: { padding: theme.spacing(2) }
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing(2)
  },
  sectionPaper: {
    borderRadius: 12,
    overflow: "hidden"
  },
  fieldGroup: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    width: "100%"
  },
  itemRow: {
    display: "flex",
    gap: 8,
    alignItems: "flex-start",
    padding: 12,
    borderRadius: 10,
    border: "1px solid #e2e8f0",
    marginBottom: 8,
    [theme.breakpoints.down("xs")]: { flexWrap: "wrap" }
  }
}));

const Transition = React.forwardRef(function Transition(props, ref) {
  return <Slide direction="up" ref={ref} {...props} />;
});

const SalesLandingAdmin = () => {
  const classes = useStyles();
  const { getAll, update } = useSettings();
  const [content, setContent] = useState(defaultContent);
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [activeUploads, setActiveUploads] = useState(0);
  const imageBusy = useCallback(busy => setActiveUploads(count => Math.max(0, count + (busy ? 1 : -1))), []);
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const settings = await getAll();
        const list = Array.isArray(settings) ? settings : [];
        const contentSetting = list.find(s => s.key === "landingPageContent");
        const enabledSetting = list.find(s => s.key === "landingEnabled");
        if (contentSetting?.value) {
          try {
            setContent(mergeContent(JSON.parse(contentSetting.value)));
          } catch (_err) {
            setReadError("O conteúdo salvo está inválido. A gravação foi bloqueada para preservar a página existente.");
          }
        }
        setEnabled(enabledSetting?.value === "enabled");
      } catch (err) {
        setReadError("Não foi possível ler a página salva. Recarregue antes de editar.");
        toastError(err);
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // set("hero.title", value) / set("hero.stats.0.label", value)
  const set = useCallback((path, value) => {
    setContent(current => {
      const next = JSON.parse(JSON.stringify(current));
      const keys = path.split(".");
      let node = next;
      for (let i = 0; i < keys.length - 1; i += 1) {
        node = node[keys[i]] || (node[keys[i]] = {});
      }
      node[keys[keys.length - 1]] = value;
      return next;
    });
  }, []);

  const addItem = useCallback((path, template) => {
    setContent(current => {
      const next = JSON.parse(JSON.stringify(current));
      const keys = path.split(".");
      let node = next;
      for (const key of keys) node = node[key];
      node.push(template);
      return next;
    });
  }, []);

  const removeItem = useCallback((path, index) => {
    if (activeUploads) return;
    setContent(current => {
      const next = JSON.parse(JSON.stringify(current));
      const keys = path.split(".");
      let node = next;
      for (const key of keys) node = node[key];
      node.splice(index, 1);
      return next;
    });
  }, [activeUploads]);

  const handleSave = async () => {
    if (loading || readError || saving || activeUploads) return;
    setSaving(true);
    try {
      await update({ key: "landingPageContent", value: JSON.stringify(content) });
      await update({ key: "landingEnabled", value: enabled ? "enabled" : "disabled" });
      toast.success("Página de vendas salva!");
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const text = (label, path, value, props = {}) => (
    <TextField
      id={`landing-${path.replace(/\./g, "-")}`}
      key={path}
      label={label}
      variant="outlined"
      size="small"
      fullWidth
      value={value ?? ""}
      onChange={event => set(path, event.target.value)}
      {...props}
    />
  );

  const ctaEditor = (title, labelPath, hrefPath, tabPath, label, href, newTab) => <Box style={{ display: "grid", gap: 8, width: "100%", border: "1px solid #e2e8f0", borderRadius: 10, padding: 12 }}>
    <Typography variant="subtitle2">{title}</Typography>
    {text("Texto do botão", labelPath, label)}
    {text("URL de destino (HTTPS ou rota interna)", hrefPath, href, { helperText: "Vazio mantém o destino anterior. Âncoras internas existentes continuam válidas." })}
    <FormControlLabel control={<Switch checked={newTab === true} onChange={e => set(tabPath, e.target.checked)} inputProps={{ "aria-label": `Abrir ${title} em nova aba` }} />} label="Abrir em nova aba" />
    <Box display="flex" flexWrap="wrap" style={{ gap: 8 }}>
      <Button component="a" href={safeLandingLink(href) || undefined} target="_blank" rel="noopener noreferrer" disabled={!safeLandingLink(href)}>Testar link: {label || title}</Button>
      <Button onClick={() => { set(labelPath, "Conhecer a plataforma"); set(hrefPath, "https://chat.wapainel.com.br/login"); }}>Usar acesso à plataforma</Button>
      <Button onClick={() => { set(labelPath, "Falar com o Comercial"); set(hrefPath, "https://wa.me/5577920107149?text=Ol%C3%A1%21%20Gostaria%20de%20conhecer%20o%20WA%20Painel%20para%20minha%20empresa"); }}>Usar WhatsApp comercial</Button>
    </Box>
    {href && !safeLandingLink(href) && <Typography role="alert" color="error">Destino inválido. Use HTTPS ou rota interna.</Typography>}
  </Box>;

  if (readError) return <Box className={classes.root}><Typography color="error" role="alert">{readError}</Typography><Button onClick={() => window.location.reload()}>Tentar novamente</Button></Box>;
  if (loading) {
    return (
      <Box className={classes.root} display="flex" alignItems="center" justifyContent="center">
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box className={classes.root}>
      <Box className={classes.header}>
        <Box>
          <Typography variant="h5" style={{ fontWeight: 700 }}>
            Página de Vendas
          </Typography>
          <Typography variant="body2" color="textSecondary">
            Edite textos, cores e seções da landing page pública. Quando habilitada, ela aparece na raiz do site (/) e o login fica em /login.
          </Typography>
        </Box>
        <Box display="flex" alignItems="center" flexWrap="wrap" style={{ gap: 12, maxWidth: "100%" }}>
          <FormControlLabel control={<Switch checked={content.supportWidgetEnabled !== false} onChange={event => set("supportWidgetEnabled", event.target.checked)} color="primary" />} label="Ativar widget de suporte" />
          <FormControlLabel
            control={
              <Switch
                checked={enabled}
                onChange={event => setEnabled(event.target.checked)}
                color="primary"
              />
            }
            label={enabled ? "Página ativa" : "Página desativada"}
          />
          <Button
            variant="outlined"
            startIcon={<VisibilityIcon />}
            onClick={() => setPreviewOpen(true)}
          >
            Pré-visualizar
          </Button>
          <Button
            variant="contained"
            color="primary"
            startIcon={saving ? <CircularProgress size={16} /> : <SaveIcon />}
            onClick={handleSave}
            disabled={saving || activeUploads > 0}
          >
            Salvar
          </Button>
        </Box>
      </Box>

      {/* MARCA */}
      <Accordion className={classes.sectionPaper} defaultExpanded>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography style={{ fontWeight: 700 }}>Marca e cores</Typography>
        </AccordionSummary>
        <AccordionDetails className={classes.fieldGroup}>
          {text("Nome da marca", "brand.name", content.brand.name)}
          {text("URL do logo (opcional)", "brand.logoUrl", content.brand.logoUrl)}
          <Box display="flex" style={{ gap: 12 }}>
            {text("Cor primária (verde)", "brand.primaryColor", content.brand.primaryColor, { type: "color", style: { width: 200 } })}
            {text("Cor secundária (azul)", "brand.secondaryColor", content.brand.secondaryColor, { type: "color", style: { width: 200 } })}
          </Box>
          <Box display="flex" style={{ gap: 12 }}>
            {text("Botão Entrar", "navbar.loginLabel", content.navbar.loginLabel)}
          </Box>
          {ctaEditor("CTA do cabeçalho", "navbar.ctaLabel", "navbar.ctaHref", "navbar.ctaNewTab", content.navbar.ctaLabel, content.navbar.ctaHref, content.navbar.ctaNewTab)}
        </AccordionDetails>
      </Accordion>

      {/* HERO */}
      <Accordion className={classes.sectionPaper}>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography style={{ fontWeight: 700 }}>Topo (Hero)</Typography>
        </AccordionSummary>
        <AccordionDetails className={classes.fieldGroup}>
          {text("Título", "hero.title", content.hero.title)}
          {text("Palavra destacada do título", "hero.highlight", content.hero.highlight)}
          {text("Subtítulo", "hero.subtitle", content.hero.subtitle, { multiline: true, minRows: 2 })}
          {ctaEditor("CTA principal", "hero.primaryCta.label", "hero.primaryCta.href", "hero.primaryCta.newTab", content.hero.primaryCta?.label, content.hero.primaryCta?.href, content.hero.primaryCta?.newTab)}
          {ctaEditor("CTA secundário", "hero.secondaryCta.label", "hero.secondaryCta.href", "hero.secondaryCta.newTab", content.hero.secondaryCta?.label, content.hero.secondaryCta?.href, content.hero.secondaryCta?.newTab)}
          <Typography variant="subtitle2">Captura real do produto no hero</Typography>
          <LandingImageEditor onBusy={imageBusy} value={content.hero.imageUrl} alt={content.hero.imageAlt} onImage={value => set("hero.imageUrl", value)} onAlt={value => set("hero.imageAlt", value)} />
          <Typography variant="subtitle2">Selos (badges)</Typography>
          {(content.hero.badges || []).map((badge, index) => (
            <Box key={index} display="flex" style={{ gap: 8 }}>
              {text(`Selo ${index + 1}`, `hero.badges.${index}`, badge)}
              <IconButton size="small" onClick={() => removeItem("hero.badges", index)}>
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Box>
          ))}
          <Button size="small" startIcon={<AddIcon />} onClick={() => addItem("hero.badges", "Novo selo")}>
            Adicionar selo
          </Button>
          <Typography variant="subtitle2">Números (estatísticas)</Typography>
          {(content.hero.stats || []).map((stat, index) => (
            <Box key={index} className={classes.itemRow}>
              {text("Valor", `hero.stats.${index}.value`, stat.value, { style: { maxWidth: 120 } })}
              {text("Legenda", `hero.stats.${index}.label`, stat.label)}
              <IconButton size="small" onClick={() => removeItem("hero.stats", index)}>
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Box>
          ))}
          <Button
            size="small"
            startIcon={<AddIcon />}
            onClick={() => addItem("hero.stats", { value: "0", label: "Nova métrica" })}
          >
            Adicionar número
          </Button>
        </AccordionDetails>
      </Accordion>

      <OrderableLegacySections order={content.layout?.order} onChange={order => set("layout.order", order)} disabled={saving || activeUploads > 0}>
      {/* AUDIÊNCIAS */}
      <Accordion data-section-id="para-quem" className={classes.sectionPaper}>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography style={{ fontWeight: 700 }}>Para quem é (segmentos)</Typography>
        </AccordionSummary>
        <AccordionDetails className={classes.fieldGroup}>
          {text("Título da seção", "audiences.title", content.audiences.title)}
          {(content.audiences.items || []).map((audience, index) => (
            <Box key={index} className={classes.itemRow}>
              <IconPicker value={audience.icon} onChange={value => set(`audiences.items.${index}.icon`, value)} />
              {text("Segmento", `audiences.items.${index}.name`, audience.name)}
              {text("Detalhe", `audiences.items.${index}.detail`, audience.detail)}
              <IconButton size="small" onClick={() => removeItem("audiences.items", index)}>
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Box>
          ))}
          <Button
            size="small"
            startIcon={<AddIcon />}
            onClick={() => addItem("audiences.items", { icon: "🏢", name: "Novo segmento", detail: "" })}
          >
            Adicionar segmento
          </Button>
        </AccordionDetails>
      </Accordion>

      {/* FUNCIONALIDADES */}
      <Accordion data-section-id="funcionalidades" className={classes.sectionPaper}>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography style={{ fontWeight: 700 }}>Funcionalidades</Typography>
        </AccordionSummary>
        <AccordionDetails className={classes.fieldGroup}>
          {text("Título", "features.title", content.features.title)}
          {text("Palavra destacada", "features.highlight", content.features.highlight)}
          {text("Subtítulo", "features.subtitle", content.features.subtitle)}
          {(content.features.items || []).map((feature, index) => (
            <Box key={index} className={classes.itemRow} style={{ flexDirection: "column" }}>
              <Box display="flex" style={{ gap: 8, width: "100%" }}>
                <IconPicker value={feature.icon} onChange={value => set(`features.items.${index}.icon`, value)} />
                {text("Título", `features.items.${index}.title`, feature.title)}
                <IconButton size="small" onClick={() => removeItem("features.items", index)}>
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </Box>
              {text("Descrição", `features.items.${index}.description`, feature.description, { multiline: true, minRows: 2 })}
            </Box>
          ))}
          <Button
            size="small"
            startIcon={<AddIcon />}
            onClick={() =>
              addItem("features.items", { icon: "⚙️", title: "Nova funcionalidade", description: "" })
            }
          >
            Adicionar funcionalidade
          </Button>
        </AccordionDetails>
      </Accordion>

      {/* PASSOS */}
      <Accordion data-section-id="como-funciona" className={classes.sectionPaper}>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography style={{ fontWeight: 700 }}>Como funciona (passos)</Typography>
        </AccordionSummary>
        <AccordionDetails className={classes.fieldGroup}>
          {text("Título", "steps.title", content.steps.title)}
          {text("Subtítulo", "steps.subtitle", content.steps.subtitle)}
          {(content.steps.items || []).map((step, index) => (
            <Box key={index} className={classes.itemRow}>
              {text("Título", `steps.items.${index}.title`, step.title)}
              {text("Descrição", `steps.items.${index}.description`, step.description)}
              <IconButton size="small" onClick={() => removeItem("steps.items", index)}>
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Box>
          ))}
          <Button
            size="small"
            startIcon={<AddIcon />}
            onClick={() => addItem("steps.items", { title: "Novo passo", description: "" })}
          >
            Adicionar passo
          </Button>
        </AccordionDetails>
      </Accordion>

      {/* POR QUE ESCOLHER */}
      <Accordion data-section-id="beneficios" className={classes.sectionPaper}>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography style={{ fontWeight: 700 }}>Por que escolher (benefícios)</Typography>
        </AccordionSummary>
        <AccordionDetails className={classes.fieldGroup}>
          {text("Título", "why.title", content.why.title)}
          {text("Subtítulo", "why.subtitle", content.why.subtitle)}
          {(content.why.items || []).map((item, index) => (
            <Box key={index} display="flex" style={{ gap: 8 }}>
              {text(`Benefício ${index + 1}`, `why.items.${index}`, item)}
              <IconButton size="small" onClick={() => removeItem("why.items", index)}>
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Box>
          ))}
          <Button
            size="small"
            startIcon={<AddIcon />}
            onClick={() => addItem("why.items", "Novo benefício")}
          >
            Adicionar benefício
          </Button>
        </AccordionDetails>
      </Accordion>

      {/* DEPOIMENTOS */}
      <Accordion data-section-id="depoimentos" className={classes.sectionPaper}>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography style={{ fontWeight: 700 }}>Exemplos de uso e depoimentos</Typography>
        </AccordionSummary>
        <AccordionDetails className={classes.fieldGroup}>
          {text("Rótulo nos links públicos", "testimonials.navigationLabel", content.testimonials.navigationLabel || "Exemplos de uso")}
          {text("Título", "testimonials.title", content.testimonials.title)}
          {text("Palavra destacada", "testimonials.highlight", content.testimonials.highlight)}
          {text("Subtítulo", "testimonials.subtitle", content.testimonials.subtitle)}
          {text("Aviso abaixo do subtítulo", "testimonials.disclaimerText", typeof content.testimonials.disclaimerText === "string" ? content.testimonials.disclaimerText : testimonialDisclosure(content.testimonials), { multiline: true, minRows: 2, inputProps: { maxLength: 500 }, helperText: "Texto independente do subtítulo e dos rótulos. Deixe vazio para não exibir o aviso. Ao usar exemplos fictícios, mantenha essa informação clara no conteúdo da seção." })}
          <TextField id="testimonial-badge-mode" select label="Rótulo dos cartões" variant="outlined" size="small" value={content.testimonials.badgeMode || "illustrative"} onChange={event => set("testimonials.badgeMode", event.target.value)}>
            <MenuItem value="illustrative">Rótulo ilustrativo (padrão)</MenuItem>
            <MenuItem value="tag">Usar a Tag de cada cartão</MenuItem>
            <MenuItem value="hidden">Não exibir rótulo</MenuItem>
          </TextField>
          {(content.testimonials.badgeMode || "illustrative") === "illustrative" && text("Texto do rótulo ilustrativo", "testimonials.badgeLabel", content.testimonials.badgeLabel ?? "Cenário ilustrativo")}
          <Typography variant="caption" color="textSecondary">O rótulo dos cartões não altera o aviso configurado acima.</Typography>
          {(content.testimonials.items || []).map((testimonial, index) => (
            <Box key={index} className={classes.itemRow} style={{ flexDirection: "column" }}>
              <Box display="flex" style={{ gap: 8, width: "100%" }}>
                {text("Nome", `testimonials.items.${index}.name`, testimonial.name)}
                {text("Cargo", `testimonials.items.${index}.role`, testimonial.role)}
                {text("Tag", `testimonials.items.${index}.tag`, testimonial.tag, { style: { maxWidth: 180 } })}
                <IconButton size="small" onClick={() => removeItem("testimonials.items", index)}>
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </Box>
              {text("Depoimento", `testimonials.items.${index}.text`, testimonial.text, { multiline: true, minRows: 2 })}
              <LandingImageEditor onBusy={imageBusy} avatar value={testimonial.imageUrl} alt={testimonial.imageAlt} onImage={value => set(`testimonials.items.${index}.imageUrl`, value)} onAlt={value => set(`testimonials.items.${index}.imageAlt`, value)} />
            </Box>
          ))}
          <Button
            size="small"
            startIcon={<AddIcon />}
            onClick={() =>
              addItem("testimonials.items", { name: "Nome", role: "Cargo", tag: "Tag", text: "" })
            }
          >
            Adicionar depoimento
          </Button>
        </AccordionDetails>
      </Accordion>

      {/* SOBRE */}
      <Accordion data-section-id="sobre" className={classes.sectionPaper}>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography style={{ fontWeight: 700 }}>Sobre a plataforma</Typography>
        </AccordionSummary>
        <AccordionDetails className={classes.fieldGroup}>
          {text("Frase de impacto", "about.tagline", content.about.tagline)}
          {text("Subtítulo", "about.subtitle", content.about.subtitle)}
          {text("Título do bloco", "about.title", content.about.title)}
          {text("Descrição", "about.description", content.about.description, { multiline: true, minRows: 2 })}
          {(content.about.bullets || []).map((bullet, index) => (
            <Box key={index} display="flex" style={{ gap: 8 }}>
              {text(`Item ${index + 1}`, `about.bullets.${index}`, bullet)}
              <IconButton size="small" onClick={() => removeItem("about.bullets", index)}>
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Box>
          ))}
          <Button size="small" startIcon={<AddIcon />} onClick={() => addItem("about.bullets", "Novo item")}>
            Adicionar item
          </Button>
          {text("Título da missão", "about.missionTitle", content.about.missionTitle)}
          {text("Missão", "about.mission", content.about.mission, { multiline: true, minRows: 2 })}
        </AccordionDetails>
      </Accordion>

      {/* FAQ */}
      <Accordion data-section-id="faq" className={classes.sectionPaper}>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography style={{ fontWeight: 700 }}>Perguntas Frequentes</Typography>
        </AccordionSummary>
        <AccordionDetails className={classes.fieldGroup}>
          {text("Título", "faq.title", content.faq.title)}
          {text("Subtítulo", "faq.subtitle", content.faq.subtitle)}
          {(content.faq.items || []).map((item, index) => (
            <Box key={index} className={classes.itemRow} style={{ flexDirection: "column" }}>
              <Box display="flex" style={{ gap: 8, width: "100%" }}>
                {text("Pergunta", `faq.items.${index}.question`, item.question)}
                <IconButton size="small" onClick={() => removeItem("faq.items", index)}>
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </Box>
              {text("Resposta", `faq.items.${index}.answer`, item.answer, { multiline: true, minRows: 2 })}
            </Box>
          ))}
          <Button
            size="small"
            startIcon={<AddIcon />}
            onClick={() => addItem("faq.items", { question: "Nova pergunta?", answer: "" })}
          >
            Adicionar pergunta
          </Button>
        </AccordionDetails>
      </Accordion>

      <Accordion data-section-id="planos" className={classes.sectionPaper}>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography style={{ fontWeight: 700 }}>Planos do sistema</Typography></AccordionSummary>
        <AccordionDetails className={classes.fieldGroup}><PricingEditor value={content.pricing} onChange={value => set("pricing", value)} /></AccordionDetails>
      </Accordion>

      <Accordion data-section-id="contato" className={classes.sectionPaper}>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography style={{ fontWeight: 700 }}>CTA final</Typography></AccordionSummary>
        <AccordionDetails className={classes.fieldGroup}>
          {text("Título", "finalCta.title", content.finalCta?.title)}
          {text("Subtítulo", "finalCta.subtitle", content.finalCta?.subtitle)}
          {ctaEditor("CTA final", "finalCta.label", "finalCta.href", "finalCta.newTab", content.finalCta?.label, content.finalCta?.href, content.finalCta?.newTab)}
        </AccordionDetails>
      </Accordion>

      </OrderableLegacySections>

      {/* RODAPÉ */}
      <Accordion className={classes.sectionPaper}>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography style={{ fontWeight: 700 }}>Rodapé</Typography>
        </AccordionSummary>
        <AccordionDetails className={classes.fieldGroup}>
          {text("Descrição", "footer.description", content.footer.description)}
          {text("Copyright", "footer.copyright", content.footer.copyright)}
          {text("WhatsApp de contato (opcional)", "footer.whatsappNumber", content.footer.whatsappNumber)}
          {text("Instagram (URL, opcional)", "footer.instagramUrl", content.footer.instagramUrl)}
        </AccordionDetails>
      </Accordion>

      <Box display="flex" justifyContent="flex-end" style={{ gap: 12 }}>
        <Button variant="outlined" startIcon={<VisibilityIcon />} onClick={() => setPreviewOpen(true)}>
          Pré-visualizar
        </Button>
        <Button
          variant="contained"
          color="primary"
          startIcon={saving ? <CircularProgress size={16} /> : <SaveIcon />}
          onClick={handleSave}
          disabled={saving || activeUploads > 0}
        >
          Salvar página
        </Button>
      </Box>

      {/* PREVIEW FULLSCREEN */}
      <Dialog fullScreen open={previewOpen} onClose={() => setPreviewOpen(false)} TransitionComponent={Transition}>
        <AppBar position="sticky" color="default">
          <Toolbar variant="dense">
            <Typography style={{ flex: 1, fontWeight: 700 }}>
              Pré-visualização da página de vendas
            </Typography>
            <Tooltip title="Fechar">
              <IconButton edge="end" onClick={() => setPreviewOpen(false)}>
                <CloseIcon />
              </IconButton>
            </Tooltip>
          </Toolbar>
        </AppBar>
        <Box>
          <SalesLanding preview previewContent={content} />
        </Box>
      </Dialog>
    </Box>
  );
};

export default SalesLandingAdmin;
