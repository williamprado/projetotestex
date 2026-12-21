import React, { useCallback, useEffect, useRef, useState } from "react";
import { Box, Button, CircularProgress, FormControlLabel, MenuItem, Paper, Switch, TextField, Typography } from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import AddIcon from "@material-ui/icons/Add";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import EditIcon from "@material-ui/icons/Edit";
import SaveIcon from "@material-ui/icons/Save";
import RefreshIcon from "@material-ui/icons/Refresh";
import SearchIcon from "@material-ui/icons/Search";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { toast } from "react-toastify";

const useStyles = makeStyles(theme => ({
  root: { padding: theme.spacing(2.5), maxWidth: 1100, margin: "0 auto", width: "100%" },
  card: { padding: theme.spacing(2), marginBottom: theme.spacing(1.5), border: "1px solid #e2e8f0", borderRadius: 10 },
  source: { display: "flex", alignItems: "center", gap: theme.spacing(1), flexWrap: "wrap" },
  form: { display: "grid", gridTemplateColumns: "minmax(150px, 1fr) minmax(220px, 2fr)", gap: theme.spacing(1.5), [theme.breakpoints.down("xs")]: { gridTemplateColumns: "1fr" } },
  evaluationForm: { display: "grid", gridTemplateColumns: "minmax(180px, 1fr) minmax(240px, 2fr)", gap: 8, marginTop: 12, [theme.breakpoints.down("xs")]: { gridTemplateColumns: "1fr" } },
  actions: { display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }
}));

const emptySource = { type: "text", title: "", content: "", url: "", metadata: { crawlEnabled: false, maxPages: 5 }, active: true };

export default function CompanyKnowledgeSources() {
  const classes = useStyles();
  const [sources, setSources] = useState([]);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [indexStatus, setIndexStatus] = useState({});
  const [reindexing, setReindexing] = useState(null);
  const [backfilling, setBackfilling] = useState(false);
  const [sheetImportOpen, setSheetImportOpen] = useState(false);
  const [sheetReference, setSheetReference] = useState("");
  const [sheetTab, setSheetTab] = useState("");
  const [importingSheet, setImportingSheet] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState(null);
  const [searchError, setSearchError] = useState("");
  const [searching, setSearching] = useState(false);
  const [evaluationCases, setEvaluationCases] = useState([]);
  const [evaluationTitle, setEvaluationTitle] = useState("");
  const [evaluationQuestion, setEvaluationQuestion] = useState("");
  const [expectedSourceIds, setExpectedSourceIds] = useState([]);
  const [evaluationEditingId, setEvaluationEditingId] = useState(null);
  const [evaluationSaving, setEvaluationSaving] = useState(false);
  const [evaluationRunning, setEvaluationRunning] = useState(false);
  const [evaluationResults, setEvaluationResults] = useState(null);
  const pdfInput = useRef(null);
  const csvInput = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/company-knowledge");
      setSources(Array.isArray(data) ? data : data.sources || []);
      const status = await api.get("/company-knowledge/index-status").catch(() => ({ data: [] }));
      setIndexStatus(Object.fromEntries((status.data || []).map(item => [item.sourceId, item])));
    } catch (error) { toastError(error); }
    finally { setLoading(false); }
  }, []);

  const loadEvaluationCases = useCallback(async () => {
    try {
      const { data } = await api.get("/company-knowledge/evaluations");
      setEvaluationCases(Array.isArray(data) ? data : []);
    } catch (error) { toastError(error); }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadEvaluationCases(); }, [loadEvaluationCases]);

  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const { data } = await api.get("/company-knowledge/index-status");
        setIndexStatus(Object.fromEntries((data || []).map(item => [item.sourceId, item])));
      } catch (_) { /* The source list remains usable if a status refresh fails. */ }
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  const setField = key => event => setForm(current => ({ ...current, [key]: event.target.value }));
  const save = async event => {
    event.preventDefault();
    if (!form || !form.title.trim() || (form.type === "link" ? !form.url.trim() : !String(form.content || "").trim())) return;
    if (form.type === "link" && !/^https:\/\//i.test(form.url.trim())) {
      toast.error("Use uma URL HTTPS pública."); return;
    }
    setSaving(true);
    try {
      if (form.id) await api.put(`/company-knowledge/${form.id}`, form);
      else await api.post("/company-knowledge", form);
      toast.success("Fonte salva."); setForm(null); await load();
    } catch (error) { toastError(error); }
    finally { setSaving(false); }
  };
  const remove = async source => {
    if (!window.confirm(`Excluir a fonte “${source.title}”?`)) return;
    try { await api.delete(`/company-knowledge/${source.id}`); setSources(current => current.filter(item => item.id !== source.id)); toast.success("Fonte removida."); }
    catch (error) { toastError(error); }
  };
  const uploadPdf = async event => {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) { toast.error("O PDF deve ter no máximo 15 MB."); return; }
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) { toast.error("Selecione um arquivo PDF."); return; }
    const data = new FormData(); data.append("file", file);
    setSaving(true);
    try { await api.post("/company-knowledge/upload", data); toast.success("PDF processado e adicionado à base geral."); await load(); }
    catch (error) { toastError(error); }
    finally { setSaving(false); }
  };
  const uploadCsv = async event => {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) { toast.error("O arquivo deve ter no máximo 15 MB."); return; }
    if (!/\.(csv|xlsx)$/i.test(file.name)) { toast.error("Envie uma tabela CSV UTF-8 ou XLSX sem macros."); return; }
    const data = new FormData(); data.append("file", file);
    setSaving(true);
    try { await api.post("/company-knowledge/table-upload", data); toast.success("Tabela adicionada à base geral."); await load(); }
    catch (error) { toastError(error); }
    finally { setSaving(false); }
  };
  const importGoogleSheet = async event => {
    event.preventDefault();
    if (!sheetReference.trim() || !sheetTab.trim()) return;
    setImportingSheet(true);
    try {
      const { data } = await api.post("/company-knowledge/google-sheets/import", {
        spreadsheet: sheetReference.trim(), sheetName: sheetTab.trim()
      });
      toast.success(`Planilha importada: ${data.rowCount} linhas e ${data.columnCount} colunas. A indexação foi enfileirada.`);
      setSheetImportOpen(false); setSheetReference(""); setSheetTab("");
      await load();
    } catch (error) { toastError(error); }
    finally { setImportingSheet(false); }
  };
  const reindex = async source => {
    setReindexing(source.id);
    try {
      await api.post(`/company-knowledge/${source.id}/reindex`);
      toast.success("Reindexação adicionada à fila. O status será atualizado automaticamente.");
      const status = await api.get("/company-knowledge/index-status");
      setIndexStatus(Object.fromEntries((status.data || []).map(item => [item.sourceId, item])));
    } catch (error) { toastError(error); }
    finally { setReindexing(null); }
  };
  const backfill = async () => {
    const eligible = Object.values(indexStatus).filter(item => item.active && !item.indexed && ["not_indexed", "ready"].includes(item.indexStatus)).length;
    if (!eligible || !window.confirm(`Indexar fontes antigas em lotes de até 10? A indexação usa embeddings e pode consumir créditos conforme a configuração da empresa. Fontes já atualizadas serão ignoradas. Existem ${eligible} fonte(s) pendente(s).`)) return;
    setBackfilling(true);
    try {
      const { data } = await api.post("/company-knowledge/backfill");
      if (data.queueUnavailable) toast.error(`Fila indisponível. ${data.queued} fonte(s) foram adicionadas antes da falha; tente novamente depois.`);
      else if (data.queued) toast.success(`${data.queued} fonte(s) adicionadas à fila.${data.hasMore ? " Há mais fontes; repita a ação após este lote." : ""}`);
      else toast.info("Nenhuma fonte antiga disponível para indexar.");
      await load();
    } catch (error) { toastError(error); }
    finally { setBackfilling(false); }
  };
  const previewSearch = async event => {
    event.preventDefault();
    const query = searchQuery.trim();
    if (!query || query.length > 1000) return;
    setSearching(true);
    setSearchResults(null);
    setSearchError("");
    try {
      const { data } = await api.post("/company-knowledge/search-preview", { query });
      setSearchResults(Array.isArray(data) ? data : []);
    } catch (error) { setSearchError("Não foi possível concluir a busca. Verifique a conexão e tente novamente."); toastError(error); }
    finally { setSearching(false); }
  };
  const saveEvaluationCase = async event => {
    event.preventDefault();
    const title = evaluationTitle.trim();
    const question = evaluationQuestion.trim();
    if (!title || !question || !expectedSourceIds.length) return;
    setEvaluationSaving(true);
    try {
      const payload = { title, question, expectedSourceIds };
      if (evaluationEditingId) await api.put(`/company-knowledge/evaluations/${evaluationEditingId}`, payload);
      else await api.post("/company-knowledge/evaluations", payload);
      setEvaluationTitle(""); setEvaluationQuestion(""); setExpectedSourceIds([]); setEvaluationEditingId(null);
      setEvaluationResults(null);
      await loadEvaluationCases();
      toast.success(evaluationEditingId ? "Caso de avaliação atualizado." : "Caso de avaliação salvo.");
    } catch (error) { toastError(error); }
    finally { setEvaluationSaving(false); }
  };
  const editEvaluationCase = item => {
    setEvaluationEditingId(item.id);
    setEvaluationTitle(item.title);
    setEvaluationQuestion(item.question);
    setExpectedSourceIds((item.expectedSourceIds || []).map(Number));
  };
  const cancelEvaluationEdit = () => {
    setEvaluationEditingId(null); setEvaluationTitle(""); setEvaluationQuestion(""); setExpectedSourceIds([]);
  };
  const removeEvaluationCase = async item => {
    if (!window.confirm(`Excluir o caso “${item.title}”?`)) return;
    try {
      await api.delete(`/company-knowledge/evaluations/${item.id}`);
      setEvaluationCases(current => current.filter(entry => entry.id !== item.id));
      setEvaluationResults(null);
    } catch (error) { toastError(error); }
  };
  const runEvaluation = async () => {
    if (!evaluationCases.length || !window.confirm(`Executar ${evaluationCases.length} caso(s) de avaliação? Cada pergunta pode consumir créditos de embedding. As consultas serão executadas sequencialmente e não enviarão mensagens a clientes.`)) return;
    setEvaluationRunning(true);
    setEvaluationResults(null);
    try {
      const { data } = await api.post("/company-knowledge/evaluations/run");
      setEvaluationResults(data);
    } catch (error) { toastError(error); }
    finally { setEvaluationRunning(false); }
  };
  const unindexedCount = Object.values(indexStatus).filter(item => item.active && !item.indexed && ["not_indexed", "ready"].includes(item.indexStatus)).length;

  return <Box className={classes.root}>
    <Typography variant="h5" style={{ fontWeight: 700 }}>Base de conhecimento geral</Typography>
    <Typography variant="body2" color="textSecondary" paragraph>Fontes compartilhadas pelos agentes desta empresa. A busca semântica usa trechos relevantes para cada pergunta. Indexar usa embeddings OpenAI e pode consumir crédito conforme a configuração da empresa. URLs são buscadas somente quando você solicita indexação; o rastreamento de páginas é opcional e limitado ao site informado.</Typography>
    <Paper className={classes.card} elevation={0}>
      <Typography variant="subtitle1" style={{ fontWeight: 700 }}>Testar busca semântica</Typography>
      <Typography variant="caption" color="textSecondary" component="p">Digite uma pergunta parecida com a de um cliente para ver quais trechos seriam recuperados. A busca gera embedding e pode consumir crédito conforme a configuração da empresa.</Typography>
      <form onSubmit={previewSearch} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-start" }}>
        <TextField fullWidth size="small" variant="outlined" label="Pergunta de teste" value={searchQuery} onChange={event => setSearchQuery(event.target.value)} inputProps={{ maxLength: 1000 }} style={{ flex: "1 1 260px" }} />
        <Button type="submit" variant="contained" color="primary" disabled={searching || !searchQuery.trim()} startIcon={searching ? <CircularProgress size={14} /> : <SearchIcon />}>Buscar</Button>
      </form>
      {searchError && <Typography role="alert" variant="body2" color="error" style={{ marginTop: 8 }}>{searchError}</Typography>}
      {searchResults !== null && (searchResults.length ? <Box mt={1}>
        {searchResults.map((item, index) => <Paper key={`${item.sourceId}-${index}`} variant="outlined" style={{ padding: 10, marginTop: 8 }}>
          <Box display="flex" justifyContent="space-between" gridGap={8}><Typography variant="subtitle2">{item.title || `Fonte ${item.sourceId}`}</Typography><Typography variant="caption">Similaridade: {Number(item.similarity).toFixed(3)}</Typography></Box>
          {item.url && <Typography variant="caption" color="textSecondary" display="block">{item.url}</Typography>}
          <Typography variant="body2" style={{ whiteSpace: "pre-wrap", marginTop: 6 }}>{item.content}</Typography>
        </Paper>)}
      </Box> : <Typography variant="body2" color="textSecondary" style={{ marginTop: 10 }}>Nenhum trecho foi recuperado. Confira se há fontes ativas indexadas para esta empresa.</Typography>)}
    </Paper>
    <Paper className={classes.card} elevation={0}>
      <Box display="flex" alignItems="center" justifyContent="space-between" gridGap={8}>
        <Box><Typography variant="subtitle1" style={{ fontWeight: 700 }}>Avaliar relevância da busca</Typography><Typography variant="caption" color="textSecondary">Crie até 8 perguntas de teste e marque as fontes que deveriam aparecer. Não use conversas ou dados pessoais de clientes.</Typography></Box>
        <Button size="small" variant="contained" color="primary" disabled={!evaluationCases.length || evaluationRunning} startIcon={evaluationRunning ? <CircularProgress size={14} /> : <SearchIcon />} onClick={runEvaluation}>Executar avaliação</Button>
      </Box>
      <form onSubmit={saveEvaluationCase} className={classes.evaluationForm}>
        <TextField size="small" variant="outlined" label="Nome do caso" value={evaluationTitle} onChange={event => setEvaluationTitle(event.target.value)} inputProps={{ maxLength: 255 }} />
        <TextField size="small" variant="outlined" label="Pergunta fictícia/de teste" value={evaluationQuestion} onChange={event => setEvaluationQuestion(event.target.value)} inputProps={{ maxLength: 1000 }} />
        <TextField select size="small" variant="outlined" label="Fontes que deveriam ser recuperadas" value={expectedSourceIds} onChange={event => { const value = event.target.value; setExpectedSourceIds(Array.isArray(value) ? value : String(value).split(",").filter(Boolean).map(Number)); }} SelectProps={{ multiple: true, renderValue: selected => selected.map(id => sources.find(source => Number(source.id) === Number(id))?.title || `Fonte ${id}`).join(", ") }}>
          {sources.filter(source => source.active).map(source => <MenuItem key={source.id} value={Number(source.id)}>{source.title}</MenuItem>)}
        </TextField>
        <Box display="flex" gridGap={8}>
          <Button type="submit" size="small" variant="outlined" color="primary" disabled={evaluationSaving || (!evaluationEditingId && evaluationCases.length >= 8) || !sources.some(source => source.active)}>{evaluationEditingId ? "Salvar edição" : `Adicionar caso (${evaluationCases.length}/8)`}</Button>
          {evaluationEditingId && <Button size="small" onClick={cancelEvaluationEdit} disabled={evaluationSaving}>Cancelar</Button>}
        </Box>
      </form>
      {evaluationCases.map(item => <Paper key={item.id} variant="outlined" style={{ padding: 10, marginTop: 8 }}>
        <Box display="flex" justifyContent="space-between" alignItems="flex-start" gridGap={8}>
          <Box><Typography variant="subtitle2">{item.title}</Typography><Typography variant="body2">{item.question}</Typography><Typography variant="caption" color="textSecondary">Esperado: {(item.expectedSourceIds || []).map(id => sources.find(source => Number(source.id) === Number(id))?.title || `Fonte ${id}`).join(", ")}</Typography></Box>
          <Box display="flex" gridGap={4}><Button size="small" onClick={() => editEvaluationCase(item)}>Editar</Button><Button size="small" color="secondary" onClick={() => removeEvaluationCase(item)}>Excluir</Button></Box>
        </Box>
      </Paper>)}
      {evaluationResults && <Box mt={2}>
        <Typography variant="subtitle2">Resultado • {evaluationResults.evaluated} caso(s) • Top {evaluationResults.topK}</Typography>
        {!evaluationResults.completed && <Typography role="alert" variant="body2" color="error">{evaluationResults.warning}</Typography>}
        <Typography variant="body2">Precision@5: {evaluationResults.metrics.precisionAt5.toFixed(3)} · Recall@5: {evaluationResults.metrics.recallAt5.toFixed(3)} · MRR: {evaluationResults.metrics.meanReciprocalRank.toFixed(3)} · nDCG@5: {evaluationResults.metrics.ndcgAt5.toFixed(3)}</Typography>
        {evaluationResults.results.map(result => <Paper key={result.caseId} variant="outlined" style={{ padding: 10, marginTop: 8 }}>
          <Typography variant="subtitle2">{result.title}</Typography><Typography variant="body2">{result.question}</Typography>
          <Typography variant="caption" color="textSecondary">P@5 {result.precisionAt5.toFixed(2)} · R@5 {result.recallAt5.toFixed(2)} · RR {result.reciprocalRank.toFixed(2)} · nDCG {result.ndcgAt5.toFixed(2)}</Typography>
          <Typography variant="caption" display="block">Recuperadas: {result.retrievedSources.map(source => `${source.title} (${source.similarity.toFixed(3)})`).join("; ") || "nenhuma"}</Typography>
        </Paper>)}
      </Box>}
    </Paper>
    <Paper className={classes.card} elevation={0}>
      <Box display="flex" alignItems="center" justifyContent="space-between" mb={1}>
        <Typography variant="subtitle1" style={{ fontWeight: 700 }}>Fontes ({sources.length})</Typography>
        {!form && <Box display="flex" gridGap={8}>
          {unindexedCount > 0 && <Button size="small" disabled={saving || backfilling} startIcon={backfilling ? <CircularProgress size={14} /> : <RefreshIcon />} onClick={backfill}>Indexar antigas ({unindexedCount})</Button>}
          <Button size="small" disabled={saving} onClick={() => csvInput.current && csvInput.current.click()}>Importar tabela</Button>
          <Button size="small" disabled={saving || importingSheet} onClick={() => setSheetImportOpen(value => !value)}>Importar Google Sheets</Button>
          <input ref={csvInput} type="file" accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={uploadCsv} />
          <Button size="small" disabled={saving} onClick={() => pdfInput.current && pdfInput.current.click()}>Enviar PDF</Button>
          <input ref={pdfInput} type="file" accept="application/pdf,.pdf" hidden onChange={uploadPdf} />
          <Button size="small" color="primary" variant="contained" startIcon={<AddIcon />} onClick={() => setForm({ ...emptySource })}>Adicionar fonte</Button>
        </Box>}
      </Box>
      {sheetImportOpen && !form && <Paper variant="outlined" style={{ padding: 12, marginBottom: 12 }}>
        <Typography variant="subtitle2" style={{ fontWeight: 700 }}>Importar uma aba do Google Sheets</Typography>
        <Typography variant="caption" color="textSecondary" component="p">Usa a conexão Google Sheets desta empresa. Se ainda não estiver conectada, configure-a no Construtor de Fluxo. Importação somente leitura; até 500 linhas, 30 colunas e 1 MB. A reimportação da mesma aba atualiza a fonte existente.</Typography>
        <form onSubmit={importGoogleSheet} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start" }}>
          <TextField size="small" variant="outlined" label="Link ou ID da planilha" required value={sheetReference} onChange={event => setSheetReference(event.target.value)} inputProps={{ maxLength: 2048 }} style={{ flex: "2 1 280px" }} />
          <TextField size="small" variant="outlined" label="Nome da aba" required value={sheetTab} onChange={event => setSheetTab(event.target.value)} inputProps={{ maxLength: 100 }} style={{ flex: "1 1 180px" }} />
          <Button type="submit" size="small" color="primary" variant="contained" disabled={importingSheet} startIcon={importingSheet ? <CircularProgress size={14} /> : <AddIcon />}>Importar</Button>
          <Button size="small" disabled={importingSheet} onClick={() => setSheetImportOpen(false)}>Cancelar</Button>
        </form>
      </Paper>}
      {form && <form onSubmit={save}>
        <div className={classes.form}>
          <TextField select variant="outlined" size="small" label="Tipo" value={form.type} onChange={setField("type")}>
            <MenuItem value="text">Texto</MenuItem><MenuItem value="faq">Pergunta frequente</MenuItem><MenuItem value="link">Site (HTTPS)</MenuItem><MenuItem value="pdf">PDF extraído</MenuItem><MenuItem value="table">Tabela CSV</MenuItem>
          </TextField>
          <TextField variant="outlined" size="small" label={form.type === "faq" ? "Pergunta" : "Título"} required value={form.title} onChange={setField("title")} inputProps={{ maxLength: 255 }} />
          {form.type === "text" || form.type === "pdf" || form.type === "faq" || form.type === "table" ? <TextField variant="outlined" size="small" label={form.type === "pdf" ? "Texto extraído" : form.type === "faq" ? "Resposta" : form.type === "table" ? "Dados extraídos" : "Conteúdo"} required multiline minRows={4} value={form.content || ""} onChange={setField("content")} inputProps={{ maxLength: form.type === "table" ? 100000 : 20000 }} /> : <TextField variant="outlined" size="small" label="URL HTTPS" required value={form.url || ""} onChange={setField("url")} inputProps={{ maxLength: 2048 }} />}
        </div>
        {form.type === "link" && <Box mt={1}>
          <FormControlLabel control={<Switch color="primary" checked={form.metadata?.crawlEnabled === true} onChange={(_, crawlEnabled) => setForm(current => ({ ...current, metadata: { ...(current.metadata || {}), crawlEnabled } }))} />} label="Rastrear páginas deste site" />
          {form.metadata?.crawlEnabled === true && <Box>
            <TextField select size="small" variant="outlined" label="Máximo de páginas" value={form.metadata?.maxPages || 5} onChange={event => setForm(current => ({ ...current, metadata: { ...(current.metadata || {}), maxPages: Number(event.target.value) } }))}>
              {[2, 3, 5].map(value => <MenuItem key={value} value={value}>{value} páginas no máximo</MenuItem>)}
            </TextField>
            <Typography variant="caption" color="textSecondary" display="block">Somente HTTPS no mesmo domínio e pasta da URL inicial. Respeita robots.txt; se a política não puder ser consultada, o rastreamento não começa. Limite total de 12 segundos e 5 MB.</Typography>
          </Box>}
        </Box>}
        <FormControlLabel control={<Switch color="primary" checked={form.active !== false} onChange={(_, active) => setForm(current => ({ ...current, active }))} />} label="Fonte ativa para os agentes" />
        <div className={classes.actions}>
          <Button onClick={() => setForm(null)} disabled={saving}>Cancelar</Button>
          <Button type="submit" color="primary" variant="contained" startIcon={saving ? <CircularProgress size={16} /> : <SaveIcon />} disabled={saving}>Salvar fonte</Button>
        </div>
      </form>}
    </Paper>
    {loading ? <Box display="flex" justifyContent="center" p={3}><CircularProgress size={24} /></Box> : sources.length ? sources.map(source => <Paper key={source.id} className={classes.card} elevation={0}>
      <div className={classes.source}>
        <Box flex="1" minWidth={180}><Typography variant="subtitle2" style={{ fontWeight: 700 }}>{source.type === "faq" ? `FAQ: ${source.title}` : source.title}</Typography><Typography variant="caption" color="textSecondary">{source.type === "link" ? source.url : source.type === "pdf" ? `PDF • ${source.metadata?.pageCount || "?"} página(s) • ${(source.content || "").length} caracteres${source.metadata?.truncated ? " • extração limitada" : ""}` : source.type === "faq" ? `Resposta • ${(source.content || "").length} caracteres` : source.type === "table" ? `Tabela • ${source.metadata?.rowCount || 0} linhas × ${source.metadata?.columnCount || 0} colunas` : `${(source.content || "").length} caracteres`}</Typography></Box>
        <Typography variant="caption">{source.active ? "Ativa" : "Inativa"}</Typography>
        <Typography variant="caption" color={indexStatus[source.id]?.indexStatus === "failed" ? "error" : "textSecondary"} title={indexStatus[source.id]?.indexError || ""}>
          {indexStatus[source.id]?.indexStatus === "pending" ? "Indexação na fila…" : indexStatus[source.id]?.indexStatus === "processing" ? "Indexando…" : indexStatus[source.id]?.indexStatus === "failed" ? `Falha: ${indexStatus[source.id]?.indexError || "tente novamente"}` : indexStatus[source.id]?.indexed ? `${indexStatus[source.id].indexedChunks} trecho(s) indexados` : "Sem índice semântico"}
        </Typography>
        <Button size="small" disabled={!source.active || reindexing !== null || ["pending", "processing"].includes(indexStatus[source.id]?.indexStatus)} startIcon={reindexing === source.id ? <CircularProgress size={14} /> : <RefreshIcon />} onClick={() => reindex(source)}>{["pending", "processing"].includes(indexStatus[source.id]?.indexStatus) ? "Na fila" : indexStatus[source.id]?.indexed ? "Reindexar" : indexStatus[source.id]?.indexStatus === "failed" ? "Tentar novamente" : "Indexar"}</Button>
        <Button size="small" startIcon={<EditIcon />} onClick={() => setForm({ ...source })}>Editar</Button>
        <Button size="small" color="secondary" startIcon={<DeleteOutlineIcon />} onClick={() => remove(source)}>Excluir</Button>
      </div>
    </Paper>) : <Paper className={classes.card} elevation={0}><Typography variant="body2" color="textSecondary">Nenhuma fonte cadastrada. Adicione um texto de referência ou uma URL pública HTTPS.</Typography></Paper>}
  </Box>;
}
