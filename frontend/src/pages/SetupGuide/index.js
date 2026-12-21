import React, { lazy, Suspense, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useHistory } from "react-router-dom";
import { Accordion, AccordionSummary, AccordionDetails, Box, Button, Checkbox, Chip, CircularProgress, FormControlLabel, InputAdornment, LinearProgress, TextField, Typography } from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import Alert from "@material-ui/lab/Alert";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import SchoolIcon from "@material-ui/icons/School";
import ExpandMoreIcon from "@material-ui/icons/ExpandMore";
import CheckCircleOutlineIcon from "@material-ui/icons/CheckCircleOutline";
import PlayCircleOutlineIcon from "@material-ui/icons/PlayCircleOutline";
import SearchIcon from "@material-ui/icons/Search";
import ArrowForwardIcon from "@material-ui/icons/ArrowForward";
import { AuthContext } from "../../context/Auth/AuthContext";
import api from "../../services/api";
import { getSetupGuide, getVideoThumbnailFallback, saveTutorialProgress } from "../../services/tutorialVideoService";
import VideoModal from "../../components/VideoModal";
import { guideProgress, guideThumbnail, guideVideo, orderedGuideItems, safeGuideAction } from "./guideHelpers";

const CompanyEcosystemModal = lazy(() => import("../../components/CompanyEcosystemModal"));
const useStyles = makeStyles(theme => ({
  root: { height: "100%", minHeight: 0, overflowY: "auto", background: "#f5f8fc", padding: 28, color: "#16324f", [theme.breakpoints.down("sm")]: { padding: 16 } },
  heading: { display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 28 },
  layout: { display: "grid", gridTemplateColumns: "245px minmax(0,1fr)", gap: 28, maxWidth: 1250, margin: "0 auto", [theme.breakpoints.down("sm")]: { gridTemplateColumns: "minmax(0,1fr)", gap: 20 } },
  nav: { alignSelf: "start", display: "grid", gap: 8, padding: 12, background: "#fff", border: "1px solid #e0e8f1", borderRadius: 16 },
  navButton: { border: 0, background: "transparent", textAlign: "left", display: "flex", alignItems: "center", gap: 12, padding: "16px 12px", borderRadius: 10, color: "#52677f", font: "inherit", cursor: "pointer", "&[aria-current=page]": { color: "#087d6c", background: "#e6f5ef", fontWeight: 700 }, "&:focus-visible": { outline: "3px solid #2563eb", outlineOffset: 2 } },
  main: { minWidth: 0 },
  panel: { border: "1px solid #dfe8f1", background: "#fff", borderRadius: 18, padding: 28, [theme.breakpoints.down("xs")]: { padding: 18 } },
  intro: { background: "linear-gradient(130deg,#edf9f3,#edf4ff)", border: "1px solid #d5e9e1", borderRadius: 18, padding: 28, marginTop: 24 },
  eyebrow: { color: "#087d6c", fontSize: 12, letterSpacing: 1.3, fontWeight: 700, marginBottom: 8 },
  steps: { display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 16, margin: "28px 0", [theme.breakpoints.down("xs")]: { gridTemplateColumns: "minmax(0,1fr)" } },
  step: { padding: 18, border: "1px solid #dfe8f1", borderRadius: 12, background: "#fff" },
  progress: { height: 7, borderRadius: 8, marginTop: 12, background: "#e4edf3", "& .MuiLinearProgress-bar": { background: "#0a9976" } },
  accordion: { border: "1px solid #dfe8f1", borderRadius: "12px !important", boxShadow: "none", margin: "12px 0 !important", "&:before": { display: "none" } },
  summary: { gap: 12, width: "100%", display: "flex", alignItems: "flex-start" },
  detail: { display: "block", padding: "0 24px 20px", "& p": { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } },
  actions: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12, marginTop: 20 },
  previewButton: { padding: 0, width: 160, maxWidth: "100%", minWidth: 0, flexShrink: 0, height: 90, borderRadius: 10, overflow: "hidden", background: "#e8f0f8", border: "1px solid #cddcea", "&:focus-visible": { outline: "3px solid #2563eb", outlineOffset: 3 } },
  previewFrame: { position: "relative", width: "100%", height: 88, display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(135deg,#dcece8,#dce7fa)" },
  previewImage: { display: "block", width: "100%", height: "100%", objectFit: "cover" },
  previewOverlay: { position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "#fff", textShadow: "0 1px 3px #16324f", background: "rgba(14,35,62,.45)", fontSize: 11, gap: 3 },
  categories: { display: "flex", flexWrap: "wrap", gap: 8, margin: "16px 0 20px" },
  muted: { color: "#52677f", lineHeight: 1.7 },
  search: { marginTop: 24, background: "#fff" }
}));

export default function SetupGuide() {
  const classes = useStyles();
  const history = useHistory();
  const { user } = useContext(AuthContext);
  const identity = `${user?.companyId}:${user?.id}`;
  const identityRef = useRef(identity); identityRef.current = identity;
  const requestRef = useRef(0);
  const statusRequestRef = useRef(0), busyRef = useRef(false), pendingRef = useRef(new Set());
  const [view, setView] = useState("ai"), [guide, setGuide] = useState(null), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const [status, setStatus] = useState(null), [statusError, setStatusError] = useState(false), [aiOpen, setAiOpen] = useState(false);
  const [category, setCategory] = useState("all"), [search, setSearch] = useState(""), [pending, setPending] = useState({}), [progressError, setProgressError] = useState("");
  const [preview, setPreview] = useState(null);
  const [failedImages, setFailedImages] = useState({});
  const canConfigure = user?.super === true || ["admin", "super"].includes(user?.profile);
  const load = useCallback(async (pageNumber = 1) => {
    if (pendingRef.current.size) return;
    const request = ++requestRef.current;
    busyRef.current = true;
    if (pageNumber === 1) setLoading(true); else setLoadingMore(true);
    setError("");
    try {
      const { data } = await getSetupGuide({ pageNumber });
      if (request === requestRef.current && identityRef.current === identity) setGuide(previous => {
        if (pageNumber === 1 || previous?.identity !== identity) return { ...data, identity, pageNumber };
        return { ...data, identity, pageNumber,
          tutorialVideos: [...new Map([...(previous.tutorialVideos || []), ...(data.tutorialVideos || [])].map(item => [Number(item.id), item])).values()],
          completedIds: [...new Set([...(previous.completedIds || []), ...(data.completedIds || [])].map(Number))]
        };
      });
    } catch (_) { if (request === requestRef.current) setError("Não foi possível carregar o guia. Tente novamente."); }
    finally { if (request === requestRef.current) { setLoading(false); setLoadingMore(false); busyRef.current = false; } }
  }, [identity]);
  const loadStatus = useCallback(async () => {
    const request = ++statusRequestRef.current;
    try { const { data } = await api.get("/company-profile/status"); if (identityRef.current === identity && request === statusRequestRef.current) { setStatus(data); setStatusError(false); } }
    catch (_) { if (identityRef.current === identity && request === statusRequestRef.current) setStatusError(true); }
  }, [identity]);
  useEffect(() => {
    pendingRef.current.clear(); busyRef.current = false;
    setGuide(null); setStatus(null); setAiOpen(false); setPending({}); setPreview(null); setProgressError(""); setFailedImages({});
    load(); loadStatus();
    return () => { requestRef.current++; statusRequestRef.current++; };
  }, [load, loadStatus]);
  const currentGuide = guide?.identity === identity ? guide : null;
  const items = orderedGuideItems(currentGuide?.tutorialVideos);
  const completedIds = currentGuide?.completedIds || [];
  const progress = guideProgress(items, completedIds, currentGuide);
  const categories = orderedGuideItems(currentGuide?.categories);
  const selectedCategory = categories.find(item => Number(item.id) === Number(category));
  const filtered = items.filter(item => (category === "all" || (category === "none" ? !item.categoryId : Number(item.categoryId) === Number(category))) && `${item.title} ${item.description || ""} ${item.contentText || ""}`.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
  const mark = async (item, completed) => {
    if (pendingRef.current.has(item.id) || busyRef.current) return;
    const origin = identity;
    const epoch = requestRef.current;
    pendingRef.current.add(item.id);
    setPending(previous => ({ ...previous, [item.id]: true })); setProgressError("");
    try {
      await saveTutorialProgress(item.id, completed);
      if (identityRef.current !== origin || requestRef.current !== epoch) return;
      setGuide(previous => {
        if (previous?.identity !== origin) return previous;
        const wasCompleted = (previous.completedIds || []).some(id => Number(id) === Number(item.id));
        return { ...previous,
          completedCount: Math.max(0, Math.min(previous.count || 0, Number(previous.completedCount || 0) + (completed === wasCompleted ? 0 : completed ? 1 : -1))),
          completedIds: completed ? [...new Set([...(previous.completedIds || []), Number(item.id)].map(Number))] : (previous.completedIds || []).filter(id => Number(id) !== Number(item.id))
        };
      });
    } catch (_) { if (identityRef.current === origin && requestRef.current === epoch) setProgressError("Não foi possível salvar sua conclusão. Tente marcar o conteúdo novamente."); }
    finally { if (identityRef.current === origin && requestRef.current === epoch) { pendingRef.current.delete(item.id); setPending(previous => ({ ...previous, [item.id]: false })); } }
  };
  const play = item => { const video = guideVideo(item.videoUrl); if (video) setPreview({ ...item, video }); };

  return <div className={classes.root}>
    <header className={classes.heading}>
      <div><Typography className={classes.eyebrow}>PRIMEIROS PASSOS</Typography><Typography variant="h5" component="h1" style={{ fontWeight: 700 }}>Guia de configuração</Typography></div>
      {currentGuide?.canManage && <Button variant="outlined" onClick={() => history.push("/tutorial-videos")}>Gerenciar conteúdos</Button>}
    </header>
    <div className={classes.layout}>
      <nav className={classes.nav} aria-label="Módulos do guia">
        <Typography variant="overline" style={{ padding: "4px 12px" }}>SUA OPERAÇÃO, PASSO A PASSO</Typography>
        <button type="button" className={classes.navButton} aria-current={view === "ai" ? "page" : undefined} onClick={() => setView("ai")}><AutoAwesomeIcon fontSize="small" /><span>Monte sua operação com IA</span></button>
        <button type="button" className={classes.navButton} aria-current={view === "tutorials" ? "page" : undefined} onClick={() => setView("tutorials")}><SchoolIcon fontSize="small" /><span>Tutoriais por módulo</span></button>
      </nav>
      <main className={classes.main}>
        {view === "ai" ? <>
          <section className={classes.panel}>
            <Typography variant="h5" component="h2" style={{ fontWeight: 700 }}>Olá{user?.name ? `, ${user.name.split(" ")[0]}` : ""}! Vamos preparar sua operação?</Typography>
            <Typography className={classes.muted} style={{ marginTop: 12 }}>Descreva sua empresa. A IA ajuda a montar etiquetas, funil comercial e agente de atendimento, usando a configuração de inteligência artificial disponível no sistema.</Typography>
            <Box display="flex" justifyContent="space-between" mt={3}><Typography variant="body2">Configuração assistida</Typography><Typography variant="body2">{status?.onboardingStatus === "done" ? "Concluída" : status ? "Pronta para começar" : statusError ? "Situação indisponível" : "Verificando…"}</Typography></Box>
            <LinearProgress className={classes.progress} variant="determinate" value={status?.onboardingStatus === "done" ? 100 : 0} aria-label="Progresso da configuração assistida" />
            <div className={classes.steps}>{[["1", "Conte sobre sua empresa", "Ramo, produtos, público e a forma de atender."], ["2", "Revise a proposta da IA", "Confira as etapas, etiquetas e instruções sugeridas."], ["3", "Aprove e comece", "Você decide o que será criado antes de aplicar."]].map(([number, title, text]) => <div className={classes.step} key={number}><Chip size="small" label={number} /><Typography style={{ fontWeight: 700, marginTop: 12 }}>{title}</Typography><Typography variant="body2" className={classes.muted}>{text}</Typography></div>)}</div>
            {!canConfigure && <Alert severity="info">Peça ao administrador da sua empresa para configurar a operação com IA. Você pode acompanhar os tutoriais abaixo.</Alert>}
            {statusError && <Alert severity="warning" action={<Button color="inherit" size="small" onClick={loadStatus}>Tentar novamente</Button>}>Não foi possível consultar a configuração atual.</Alert>}
            <div className={classes.actions}><Button variant="contained" color="primary" startIcon={<AutoAwesomeIcon />} onClick={() => setAiOpen(true)} disabled={!canConfigure}>{status?.onboardingStatus === "done" ? "Revisar minha operação com IA" : "Montar minha operação com IA"}</Button><Button onClick={() => setView("tutorials")}>Explorar tutoriais</Button></div>
          </section>
          <section className={classes.intro}><Typography variant="h6" component="h2" style={{ fontWeight: 700 }}>Aprenda no seu ritmo</Typography><Typography className={classes.muted}>Conteúdos organizados por módulo, com vídeos e orientações da equipe. Seu progresso fica salvo para você continuar de onde parou.</Typography><Button endIcon={<ArrowForwardIcon />} style={{ marginTop: 12 }} onClick={() => setView("tutorials")}>Ver tutoriais por módulo</Button></section>
        </> : <section>
          <Typography variant="h5" component="h2" style={{ fontWeight: 700 }}>Sua lista de configuração</Typography><Typography className={classes.muted}>Aprenda os recursos e marque cada orientação que concluir.</Typography>
          <Box display="flex" justifyContent="space-between" mt={3}><Typography variant="body2">{progress.done} de {progress.total} conteúdos concluídos</Typography><Typography variant="body2">{progress.percent}%</Typography></Box><LinearProgress className={classes.progress} variant="determinate" value={progress.percent} aria-label="Progresso dos tutoriais" />
          <TextField className={classes.search} fullWidth variant="outlined" size="small" label="Buscar nos conteúdos carregados" value={search} onChange={event => setSearch(event.target.value)} InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }} />
          <div className={classes.categories} aria-label="Filtrar categorias"><Chip clickable label="Todos os módulos" color={category === "all" ? "primary" : "default"} onClick={() => setCategory("all")} />{categories.map(item => <Chip key={item.id} clickable label={item.name} color={String(category) === String(item.id) ? "primary" : "default"} onClick={() => setCategory(item.id)} />)}{items.some(item => !item.categoryId) && <Chip clickable label="Primeiros passos" color={category === "none" ? "primary" : "default"} onClick={() => setCategory("none")} />}</div>
          {selectedCategory?.description && <Typography className={classes.muted} style={{ marginBottom: 16 }}>{selectedCategory.description}</Typography>}
          {loading ? <Box display="flex" alignItems="center" p={3}><CircularProgress size={24} /><Typography style={{ marginLeft: 12 }}>Carregando orientações…</Typography></Box> : error ? <Alert severity="error" action={<Button color="inherit" onClick={() => load()}>Tentar novamente</Button>}>{error}</Alert> : !filtered.length ? <div className={classes.panel}><Typography variant="h6">{items.length ? "Nenhum conteúdo nesta busca" : "Os tutoriais estão sendo preparados"}</Typography><Typography className={classes.muted}>{items.length ? "Escolha outro módulo ou altere o termo pesquisado." : "A equipe pode cadastrar os primeiros conteúdos no painel do Super Admin. Enquanto isso, comece pela configuração com IA."}</Typography></div> : filtered.map(item => {
            const completed = completedIds.some(id => Number(id) === Number(item.id));
            const target = safeGuideAction(item.actionPath);
            const thumbnail = guideThumbnail(item, getVideoThumbnailFallback);
            return <Accordion key={item.id} className={classes.accordion}><AccordionSummary expandIcon={<ExpandMoreIcon />} aria-controls={`guide-content-${item.id}`} id={`guide-title-${item.id}`}><div className={classes.summary}><CheckCircleOutlineIcon style={{ color: completed ? "#078360" : "#94a3b8", marginTop: 3 }} /><div><Typography style={{ fontWeight: 600, color: "#1c4e91" }}>{item.title}</Typography><Typography variant="body2" className={classes.muted}>{item.description}</Typography><Typography variant="caption">{completed ? "Concluído" : "A concluir"}</Typography></div></div></AccordionSummary><AccordionDetails className={classes.detail}><Typography className={classes.muted}>{item.contentText}</Typography><div className={classes.actions}>{guideVideo(item.videoUrl) && <Button className={classes.previewButton} aria-label={`Assistir ao tutorial: ${item.title}`} onClick={() => play(item)}><span className={classes.previewFrame}>{thumbnail && !failedImages[thumbnail] && <img src={thumbnail} alt="" width="160" height="90" loading="lazy" className={classes.previewImage} onError={() => setFailedImages(previous => ({ ...previous, [thumbnail]: true }))} />}<span className={classes.previewOverlay}><PlayCircleOutlineIcon style={{ fontSize: 32 }} aria-hidden="true" /><span>Assistir ao tutorial</span></span></span></Button>}{target && <Button color="primary" endIcon={<ArrowForwardIcon />} onClick={() => history.push(target)}>Acessar módulo</Button>}<FormControlLabel control={<Checkbox checked={completed} color="primary" disabled={loadingMore || Boolean(pending[item.id])} onChange={event => mark(item, event.target.checked)} />} label={pending[item.id] ? "Salvando…" : "Marcar como concluído"} /></div></AccordionDetails></Accordion>;
          })}
          {progressError && <Alert severity="error">{progressError}</Alert>}
          {currentGuide?.hasMore && <Box display="flex" flexDirection="column" alignItems="center" py={3}><Typography variant="caption">{items.length} de {currentGuide.count} conteúdos carregados</Typography><Button disabled={loadingMore || Object.values(pending).some(Boolean)} onClick={() => load((currentGuide.pageNumber || 1) + 1)}>{loadingMore ? "Carregando…" : "Carregar mais tutoriais"}</Button></Box>}
        </section>}
      </main>
    </div>
    {aiOpen && <Suspense fallback={<Box role="status" p={2}>Abrindo configuração assistida…</Box>}><CompanyEcosystemModal open onClose={() => { setAiOpen(false); loadStatus(); }} /></Suspense>}
    {preview && <VideoModal open onClose={() => setPreview(null)} title={preview.title} description={preview.description} videoUrl={preview.video.url} isYoutube={preview.video.youtube} />}
  </div>;
}
