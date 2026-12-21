import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Switch,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
  makeStyles,
} from "@material-ui/core";
import Alert from "@material-ui/lab/Alert";
import PlayArrowIcon from "@material-ui/icons/PlayArrow";
import SendIcon from "@material-ui/icons/Send";
import SaveIcon from "@material-ui/icons/Save";
import CheckIcon from "@material-ui/icons/Check";
import EditIcon from "@material-ui/icons/Edit";
import BlockIcon from "@material-ui/icons/Block";
import RefreshIcon from "@material-ui/icons/Refresh";
import OpenInNewIcon from "@material-ui/icons/OpenInNew";
import AddIcon from "@material-ui/icons/Add";
import { useHistory } from "react-router-dom";
import { toast } from "react-toastify";
import api from "../../services/api";
import toastError from "../../errors/toastError";

// Follow-up autônomo com IA: a IA lê as conversas paradas nos horários de
// análise, decide quem precisa de follow-up (com a mensagem pronta) e envia
// nos horários de disparo. Quando o cliente responde, o agente de atendimento
// do canal assume.

const useStyles = makeStyles((theme) => ({
  cardsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
    gap: theme.spacing(2),
    marginBottom: theme.spacing(3),
  },
  card: {
    padding: theme.spacing(2),
    borderRadius: 18,
    border: "1px solid rgba(16, 38, 26, 0.08)",
    background: theme.palette.type === "dark" ? theme.palette.background.paper : "linear-gradient(180deg, #ffffff 0%, #f7faf7 100%)",
    boxShadow: "0 12px 30px rgba(15, 23, 42, 0.08)",
  },
  cardLabel: { color: "#6b7280", marginBottom: 4, fontSize: 12 },
  cardValue: { fontWeight: 700 },
  cardHint: { color: "#9ca3af", fontSize: 11 },
  section: {
    padding: theme.spacing(2.5),
    borderRadius: 18,
    marginBottom: theme.spacing(3),
  },
  sectionTitle: { fontWeight: 700, marginBottom: 4 },
  timesRow: { display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 6 },
  message: { whiteSpace: "pre-wrap", fontSize: 13, color: theme.palette.text.primary },
  reason: { fontSize: 12, color: "#6b7280" },
  statusChip: { fontWeight: 600 },
  runRow: { display: "flex", gap: 12, alignItems: "flex-start", padding: "8px 0", borderBottom: "1px solid rgba(0,0,0,0.06)" },
  blackButton: {
    background: "#111827",
    color: "#fff",
    "&:hover": { background: "#000" },
  },
}));

const STATUS_LABELS = {
  scheduled: { label: "Agendado", color: "#2563eb" },
  awaiting_approval: { label: "Aguardando aprovação", color: "#d97706" },
  approved: { label: "Aprovado", color: "#0d9488" },
  sending: { label: "Enviando", color: "#0d9488" },
  sent: { label: "Enviado", color: "#16a34a" },
  responded: { label: "Respondeu", color: "#7c3aed" },
  won: { label: "Ganho", color: "#15803d" },
  skipped: { label: "Ignorado", color: "#6b7280" },
  cancelled: { label: "Cancelado", color: "#6b7280" },
  failed: { label: "Falhou", color: "#dc2626" },
  dismissed: { label: "Sem follow-up", color: "#9ca3af" },
};

const DECISION_LABELS = {
  follow_up: "Follow-up",
  wait: "Esperar",
  skip: "Ignorar",
  handoff: "Humano",
};

const PRIORITY_COLORS = { alta: "#dc2626", media: "#d97706", baixa: "#6b7280" };

const TASK_TABS = [
  { value: "pending", label: "Fila (pendentes)" },
  { value: "sent", label: "Enviados" },
  { value: "dismissed", label: "Análises sem envio" },
  { value: "closed", label: "Ignorados / falhas" },
  { value: "all", label: "Todos" },
];

const formatDateTime = (value) =>
  value ? new Date(value).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "-";

const formatMoney = (value) =>
  Number.isFinite(Number(value)) && Number(value) > 0
    ? Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
    : null;

const formatSilence = (minutes) => {
  const m = Number(minutes) || 0;
  if (m >= 1440) return `${Math.round(m / 1440)} d`;
  if (m >= 60) return `${Math.round(m / 60)} h`;
  return `${m} min`;
};

// Lista de horários "HH:MM" com chips e campo para adicionar
const TimesEditor = ({ label, value, onChange, helper }) => {
  const classes = useStyles();
  const [draft, setDraft] = useState("");
  const add = () => {
    const clean = draft.trim();
    if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(clean)) {
      toast.warn("Use o formato HH:MM, ex.: 08:00");
      return;
    }
    const normalized = clean.padStart(5, "0");
    if (value.includes(normalized)) return;
    onChange([...value, normalized].sort());
    setDraft("");
  };
  return (
    <Box>
      <Typography variant="body2" style={{ fontWeight: 600 }}>{label}</Typography>
      <Box className={classes.timesRow}>
        {value.map((time) => (
          <Chip key={time} label={time} onDelete={() => onChange(value.filter((t) => t !== time))} size="small" color="primary" />
        ))}
        <TextField
          size="small"
          variant="outlined"
          placeholder="HH:MM"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          style={{ width: 110 }}
          inputProps={{ maxLength: 5 }}
        />
        <IconButton size="small" onClick={add} title="Adicionar horário"><AddIcon fontSize="small" /></IconButton>
      </Box>
      {helper && <Typography variant="caption" color="textSecondary">{helper}</Typography>}
    </Box>
  );
};

const AiFollowUpPanel = ({ isAdmin, pipelines = [], whatsApps = [], onOverviewChange }) => {
  const classes = useStyles();
  const history = useHistory();

  const [overview, setOverview] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [policy, setPolicy] = useState(null);
  const [policyDraft, setPolicyDraft] = useState(null);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [running, setRunning] = useState("");

  const [taskTab, setTaskTab] = useState("pending");
  const [tasks, setTasks] = useState([]);
  const [tasksCount, setTasksCount] = useState(0);
  const [tasksPage, setTasksPage] = useState(1);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [busyTask, setBusyTask] = useState({});
  const [editTask, setEditTask] = useState(null);
  const [editMessage, setEditMessage] = useState("");

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const { data } = await api.get("/ai-follow-up/overview");
      setOverview(data);
      if (data?.policy) {
        setPolicy(data.policy);
        setPolicyDraft((prev) => prev || data.policy);
      }
      if (onOverviewChange) onOverviewChange(data);
    } catch (err) {
      toastError(err);
    } finally {
      setOverviewLoading(false);
    }
  }, [onOverviewChange]);

  // Busca com debounce: uma requisição por pausa na digitação, não por tecla.
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 400);
    return () => clearTimeout(timer);
  }, [search]);

  const loadTasks = useCallback(async (page = 1) => {
    setTasksLoading(true);
    try {
      const { data } = await api.get("/ai-follow-up/tasks", {
        params: { status: taskTab, search: debouncedSearch || undefined, page, limit: 25 },
      });
      setTasks(data.tasks || []);
      setTasksCount(data.count || 0);
      setTasksPage(page);
    } catch (err) {
      toastError(err);
    } finally {
      setTasksLoading(false);
    }
  }, [taskTab, debouncedSearch]);

  useEffect(() => { loadOverview(); }, [loadOverview]);
  useEffect(() => { loadTasks(1); }, [loadTasks]);

  const setDraft = (patch) => setPolicyDraft((prev) => ({ ...(prev || {}), ...patch }));

  const handleSavePolicy = async () => {
    if (!policyDraft) return;
    if (policyDraft.enabled && !(policyDraft.analysisTimes || []).length) {
      toast.warn("Informe ao menos um horário de análise para ligar o follow-up autônomo.");
      return;
    }
    if (policyDraft.enabled && !(policyDraft.dispatchTimes || []).length && !window.confirm(
      "Sem horário de disparo, os follow-ups decididos só saem com 'Disparar agora' ou 'Enviar agora'. Continuar?"
    )) {
      return;
    }
    setSavingPolicy(true);
    try {
      const { data } = await api.put("/ai-follow-up/policy", {
        enabled: policyDraft.enabled,
        mode: policyDraft.mode,
        timezone: policyDraft.timezone,
        analysisTimes: policyDraft.analysisTimes,
        dispatchTimes: policyDraft.dispatchTimes,
        lookbackDays: Number(policyDraft.lookbackDays),
        minSilenceMinutes: Number(policyDraft.minSilenceMinutes),
        maxAttempts: Number(policyDraft.maxAttempts),
        minHoursBetweenAttempts: Number(policyDraft.minHoursBetweenAttempts),
        startHour: Number(policyDraft.startHour),
        endHour: Number(policyDraft.endHour),
        weekdaysOnly: Boolean(policyDraft.weekdaysOnly),
        onlyWithOpportunity: Boolean(policyDraft.onlyWithOpportunity),
        pipelineIds: policyDraft.pipelineIds || [],
        whatsappIds: policyDraft.whatsappIds || [],
        dailyLimit: Number(policyDraft.dailyLimit),
        maxAnalysisPerRun: Number(policyDraft.maxAnalysisPerRun),
        instructions: policyDraft.instructions || "",
        resumeAttendantAi: Boolean(policyDraft.resumeAttendantAi),
      });
      setPolicy(data);
      setPolicyDraft(data);
      toast.success(data.enabled ? "Follow-up autônomo salvo e ligado." : "Configuração salva. O follow-up autônomo está desligado.");
      loadOverview();
    } catch (err) {
      toastError(err);
    } finally {
      setSavingPolicy(false);
    }
  };

  // A execução é assíncrona no backend (pode levar minutos): dispara e
  // acompanha pelo histórico de execuções até concluir.
  const waitForRun = async (kind) => {
    const startedAt = Date.now();
    const maxWait = 6 * 60 * 1000;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      let latest = null;
      try {
        const { data } = await api.get("/ai-follow-up/runs", { params: { limit: 5 } });
        latest = (data.runs || []).find((run) => run.kind === kind) || null;
      } catch (err) {
        // tenta de novo no próximo ciclo
      }
      if (latest && latest.status !== "running") return latest;
      if (Date.now() - startedAt > maxWait) return latest;
    }
  };

  const handleRun = async (kind) => {
    setRunning(kind);
    try {
      await api.post("/ai-follow-up/run", { kind, force: kind === "dispatch" });
      toast.info(kind === "analysis" ? "Análise iniciada. Aguarde o resumo..." : "Disparo iniciado. Aguarde o resumo...");
      const run = await waitForRun(kind);
      if (!run) toast.warn("Execução ainda em andamento. Atualize daqui a pouco.");
      else if (run.status === "failed") toast.error(run.summary || "Execução falhou.");
      else if (run.status === "running") toast.warn("Execução ainda em andamento. Acompanhe em Últimas execuções.");
      else toast.success(run.summary || "Execução concluída.");
      await Promise.all([loadOverview(), loadTasks(1)]);
    } catch (err) {
      toastError(err);
    } finally {
      setRunning("");
    }
  };

  const markBusy = (id, value) => setBusyTask((prev) => ({ ...prev, [id]: value }));

  const handleApprove = async (task) => {
    markBusy(task.id, "approve");
    try {
      await api.post(`/ai-follow-up/tasks/${task.id}/approve`);
      toast.success("Follow-up aprovado. Sai no próximo horário de disparo.");
      await Promise.all([loadTasks(tasksPage), loadOverview()]);
    } catch (err) {
      toastError(err);
    } finally {
      markBusy(task.id, null);
    }
  };

  const handleSkip = async (task) => {
    if (!window.confirm(`Ignorar o follow-up de ${task.contactName || "este contato"}?`)) return;
    markBusy(task.id, "skip");
    try {
      await api.post(`/ai-follow-up/tasks/${task.id}/skip`);
      await Promise.all([loadTasks(tasksPage), loadOverview()]);
    } catch (err) {
      toastError(err);
    } finally {
      markBusy(task.id, null);
    }
  };

  const handleSendNow = async (task, message) => {
    if (!message && !window.confirm(`Enviar agora o follow-up para ${task.contactName || "este contato"}?`)) return;
    markBusy(task.id, "send");
    try {
      const { data } = await api.post(`/ai-follow-up/tasks/${task.id}/send-now`, { message });
      const status = data.task?.status;
      if (status === "sent") toast.success("Follow-up enviado.");
      else toast.warn(data.task?.error || data.run?.summary || "Não foi possível enviar.");
      await Promise.all([loadTasks(tasksPage), loadOverview()]);
    } catch (err) {
      toastError(err);
    } finally {
      markBusy(task.id, null);
    }
  };

  const openEdit = (task) => {
    setEditTask(task);
    setEditMessage(task.message || task.suggestedMessage || "");
  };

  // intent: "save" (só atualiza a mensagem) ou "send" (atualiza e envia agora)
  const handleEditConfirm = async (intent) => {
    if (!editTask) return;
    const message = editMessage.trim();
    if (!message) { toast.warn("Informe a mensagem."); return; }
    const task = editTask;
    setEditTask(null);
    if (intent === "send") {
      await handleSendNow(task, message);
      return;
    }
    markBusy(task.id, "edit");
    try {
      await api.put(`/ai-follow-up/tasks/${task.id}`, { message });
      toast.success("Mensagem atualizada.");
      await loadTasks(tasksPage);
    } catch (err) {
      toastError(err);
    } finally {
      markBusy(task.id, null);
    }
  };

  const cards = useMemo(() => {
    const c = overview?.cards || {};
    const days = overview?.periodDays || 30;
    return [
      { label: "Tickets abertos", value: c.openTickets ?? 0, hint: "abertos + aguardando" },
      { label: "Negócios abertos", value: c.openOpportunities ?? 0, hint: "no funil" },
      { label: "Precisam de follow-up", value: c.needFollowUp ?? 0, hint: c.awaitingApproval ? `${c.awaitingApproval} aguardando aprovação` : "decididos pela IA" },
      { label: "Enviados hoje", value: c.sentToday ?? 0, hint: `${c.sentPeriod ?? 0} em ${days} dias` },
      { label: "Responderam", value: c.respondedPeriod ?? 0, hint: `taxa ${c.responseRate ?? 0}%` },
      { label: "Fechados após follow-up", value: c.wonAfterFollowUp ?? 0, hint: `${c.wonPeriod ?? 0} ganhos no período` },
      { label: "Perdidos", value: c.lostPeriod ?? 0, hint: `${days} dias` },
      { label: "Para humano", value: c.handoffPeriod ?? 0, hint: "IA pediu atendimento humano" },
    ];
  }, [overview]);

  const isPendingTask = (task) => ["scheduled", "awaiting_approval", "approved"].includes(task.status);
  // "Humano" com mensagem sugerida: o gestor pode revisar e enviar.
  const isReviewableHandoff = (task) =>
    task.status === "dismissed" && task.decision === "handoff" && Boolean(task.suggestedMessage);
  const canAct = (task) => isAdmin && (isPendingTask(task) || isReviewableHandoff(task));

  const openTicket = (task) => {
    if (task.ticketUuid) history.push(`/tickets/${task.ticketUuid}`);
    else if (task.ticketId) history.push(`/tickets/${task.ticketId}`);
  };

  const enabled = Boolean(policy?.enabled);
  const lastRuns = overview?.lastRuns || [];

  return (
    <Box>
      {policy && (
        <Alert severity={enabled ? "success" : "info"} style={{ marginBottom: 16, borderRadius: 12 }}>
          {enabled ? (
            <>
              Follow-up autônomo <b>ligado</b> ({policy.mode === "approval" ? "com aprovação do gestor" : "envio automático"}).
              Análises às {policy.analysisTimes.join(", ")} e disparos às {policy.dispatchTimes.join(", ")} ({policy.timezone}).
              {policy.nextAnalysisAt && <> Próxima análise: {formatDateTime(policy.nextAnalysisAt)}.</>}
              {policy.nextDispatchAt && <> Próximo disparo: {formatDateTime(policy.nextDispatchAt)}.</>}
            </>
          ) : (
            <>Follow-up autônomo <b>desligado</b>. Configure os horários abaixo e ligue para a IA analisar as conversas paradas e recuperar vendas sozinha.</>
          )}
        </Alert>
      )}

      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" style={{ gap: 8, marginBottom: 12 }}>
        <Typography variant="h6" style={{ fontWeight: 700 }}>IA Autônoma de Follow-up</Typography>
        <Box display="flex" style={{ gap: 8 }} flexWrap="wrap">
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={() => { loadOverview(); loadTasks(tasksPage); }}>
            Atualizar
          </Button>
          {isAdmin && (
            <>
              <Button
                variant="outlined"
                startIcon={running === "analysis" ? <CircularProgress size={16} /> : <PlayArrowIcon />}
                onClick={() => handleRun("analysis")}
                disabled={Boolean(running)}
              >
                Analisar agora
              </Button>
              <Button
                variant="contained"
                className={classes.blackButton}
                startIcon={running === "dispatch" ? <CircularProgress size={16} color="inherit" /> : <SendIcon />}
                onClick={() => handleRun("dispatch")}
                disabled={Boolean(running)}
              >
                Disparar agora
              </Button>
            </>
          )}
        </Box>
      </Box>

      <Box className={classes.cardsGrid}>
        {cards.map((card) => (
          <Paper key={card.label} className={classes.card}>
            <Typography className={classes.cardLabel}>{card.label}</Typography>
            {overviewLoading && !overview ? (
              <CircularProgress size={20} />
            ) : (
              <Typography variant="h4" className={classes.cardValue}>{card.value}</Typography>
            )}
            <Typography className={classes.cardHint}>{card.hint}</Typography>
          </Paper>
        ))}
      </Box>

      {/* Fila de follow-ups */}
      <Paper className={classes.section}>
        <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" style={{ gap: 8 }}>
          <Box>
            <Typography className={classes.sectionTitle}>Follow-ups decididos pela IA</Typography>
            <Typography variant="body2" color="textSecondary">
              Cada linha é uma conversa analisada: por que a IA decidiu, a mensagem pronta e o que aconteceu depois.
            </Typography>
          </Box>
          <TextField
            size="small"
            variant="outlined"
            placeholder="Buscar contato..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ minWidth: 220 }}
          />
        </Box>
        <Tabs
          value={taskTab}
          onChange={(_, value) => setTaskTab(value)}
          indicatorColor="primary"
          textColor="primary"
          variant="scrollable"
          scrollButtons="auto"
          style={{ marginTop: 8, marginBottom: 8 }}
        >
          {TASK_TABS.map((tab) => <Tab key={tab.value} value={tab.value} label={tab.label} />)}
        </Tabs>

        {tasksLoading ? (
          <Box display="flex" justifyContent="center" p={3}><CircularProgress /></Box>
        ) : tasks.length === 0 ? (
          <Typography color="textSecondary" style={{ padding: 16 }}>
            {taskTab === "pending"
              ? "Nenhum follow-up pendente. Rode uma análise ou aguarde o próximo horário."
              : "Nada por aqui ainda."}
          </Typography>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Cliente</TableCell>
                  <TableCell>Funil / etapa</TableCell>
                  <TableCell>Decisão</TableCell>
                  <TableCell>Mensagem e motivo</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Ações</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {tasks.map((task) => {
                  const status = STATUS_LABELS[task.status] || { label: task.status, color: "#6b7280" };
                  const busy = busyTask[task.id];
                  const money = formatMoney(task.opportunityValue);
                  return (
                    <TableRow key={task.id} hover>
                      <TableCell style={{ minWidth: 160 }}>
                        <Typography variant="body2" style={{ fontWeight: 600 }}>{task.contactName || "Contato"}</Typography>
                        <Typography variant="caption" color="textSecondary">
                          {task.channel || "whatsapp"} • silêncio {formatSilence(task.minutesSilent)} • tentativa {task.attempt}
                        </Typography>
                      </TableCell>
                      <TableCell style={{ minWidth: 140 }}>
                        <Typography variant="body2">{task.pipelineName || "-"}</Typography>
                        <Typography variant="caption" color="textSecondary">
                          {task.stageName || "sem etapa"}{money ? ` • ${money}` : ""}
                        </Typography>
                        {task.leadStage && (
                          <Typography variant="caption" display="block" style={{ color: "#0d9488" }}>{task.leadStage}</Typography>
                        )}
                      </TableCell>
                      <TableCell style={{ minWidth: 110 }}>
                        <Chip size="small" label={DECISION_LABELS[task.decision] || task.decision} style={{ marginBottom: 4 }} />
                        <Typography variant="caption" display="block" style={{ color: PRIORITY_COLORS[task.priority] || "#6b7280", fontWeight: 600 }}>
                          prioridade {task.priority}
                        </Typography>
                      </TableCell>
                      <TableCell style={{ minWidth: 280, maxWidth: 460 }}>
                        {task.message && <Typography className={classes.message}>{task.message}</Typography>}
                        {!task.message && task.suggestedMessage && (
                          <Typography className={classes.message} style={{ color: "#6b7280", fontStyle: "italic" }}>
                            Sugestão (revisar antes de enviar): {task.suggestedMessage}
                          </Typography>
                        )}
                        {task.reason && <Typography className={classes.reason}>Motivo: {task.reason}</Typography>}
                        {task.error && <Typography className={classes.reason} style={{ color: "#b91c1c" }}>{task.error}</Typography>}
                      </TableCell>
                      <TableCell style={{ minWidth: 150 }}>
                        <Chip size="small" label={status.label} className={classes.statusChip} style={{ background: status.color, color: "#fff" }} />
                        <Typography variant="caption" display="block" color="textSecondary">
                          {task.status === "sent" || task.status === "responded" || task.status === "won"
                            ? `enviado ${formatDateTime(task.sentAt)}`
                            : isPendingTask(task)
                              ? `disparo ${formatDateTime(task.scheduledFor)}`
                              : `analisado ${formatDateTime(task.createdAt)}`}
                        </Typography>
                        {task.respondedAt && (
                          <Typography variant="caption" display="block" style={{ color: "#7c3aed" }}>respondeu {formatDateTime(task.respondedAt)}</Typography>
                        )}
                      </TableCell>
                      <TableCell align="right" style={{ whiteSpace: "nowrap" }}>
                        <Tooltip title="Abrir conversa">
                          <IconButton size="small" onClick={() => openTicket(task)}><OpenInNewIcon fontSize="small" /></IconButton>
                        </Tooltip>
                        {canAct(task) && (
                          <>
                            {(task.status === "awaiting_approval" || isReviewableHandoff(task)) && (
                              <Tooltip title="Aprovar (sai no próximo disparo)">
                                <span>
                                  <IconButton size="small" disabled={Boolean(busy)} onClick={() => handleApprove(task)} style={{ color: "#0d9488" }}>
                                    {busy === "approve" ? <CircularProgress size={16} /> : <CheckIcon fontSize="small" />}
                                  </IconButton>
                                </span>
                              </Tooltip>
                            )}
                            <Tooltip title="Editar mensagem">
                              <span>
                                <IconButton size="small" disabled={Boolean(busy)} onClick={() => openEdit(task)}>
                                  <EditIcon fontSize="small" />
                                </IconButton>
                              </span>
                            </Tooltip>
                            <Tooltip title="Enviar agora">
                              <span>
                                <IconButton size="small" disabled={Boolean(busy)} onClick={() => handleSendNow(task)} style={{ color: "#16a34a" }}>
                                  {busy === "send" ? <CircularProgress size={16} /> : <SendIcon fontSize="small" />}
                                </IconButton>
                              </span>
                            </Tooltip>
                            <Tooltip title="Ignorar">
                              <span>
                                <IconButton size="small" disabled={Boolean(busy)} onClick={() => handleSkip(task)} style={{ color: "#dc2626" }}>
                                  {busy === "skip" ? <CircularProgress size={16} /> : <BlockIcon fontSize="small" />}
                                </IconButton>
                              </span>
                            </Tooltip>
                          </>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        {tasksCount > 25 && (
          <Box display="flex" justifyContent="flex-end" alignItems="center" style={{ gap: 8, marginTop: 8 }}>
            <Typography variant="caption" color="textSecondary">{tasksCount} registro(s)</Typography>
            <Button size="small" disabled={tasksPage <= 1 || tasksLoading} onClick={() => loadTasks(tasksPage - 1)}>Anterior</Button>
            <Button size="small" disabled={tasksPage * 25 >= tasksCount || tasksLoading} onClick={() => loadTasks(tasksPage + 1)}>Próxima</Button>
          </Box>
        )}
      </Paper>

      {/* Configuração */}
      {policyDraft && (
        <Paper className={classes.section}>
          <Typography className={classes.sectionTitle}>Configuração do follow-up autônomo</Typography>
          <Typography variant="body2" color="textSecondary" style={{ marginBottom: 12 }}>
            A IA usa o provedor e a cadeia de contingência configurados pelo superadmin e consome 1 crédito por conversa analisada.
            As memórias do Copiloto (preferências da empresa) entram no contexto da análise.
          </Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} md={3}>
              <FormControlLabel
                control={<Switch checked={Boolean(policyDraft.enabled)} onChange={(e) => setDraft({ enabled: e.target.checked })} disabled={!isAdmin} color="primary" />}
                label={policyDraft.enabled ? "Ligado" : "Desligado"}
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControl variant="outlined" size="small" fullWidth disabled={!isAdmin}>
                <InputLabel>Modo de envio</InputLabel>
                <Select value={policyDraft.mode || "auto"} onChange={(e) => setDraft({ mode: e.target.value })} label="Modo de envio">
                  <MenuItem value="auto">Automático (envia no horário de disparo)</MenuItem>
                  <MenuItem value="approval">Com aprovação (gestor aprova cada follow-up)</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} md={5}>
              <TextField
                label="Fuso horário"
                value={policyDraft.timezone || ""}
                onChange={(e) => setDraft({ timezone: e.target.value })}
                variant="outlined"
                size="small"
                fullWidth
                disabled={!isAdmin}
                helperText="Ex.: America/Sao_Paulo"
              />
            </Grid>

            <Grid item xs={12} md={6}>
              <TimesEditor
                label="Horários de análise (a IA lê as conversas e decide)"
                value={policyDraft.analysisTimes || []}
                onChange={(times) => setDraft({ analysisTimes: times })}
                helper="Ex.: 07:00, 11:00 e 15:00. A IA analisa quem não avançou e prepara os follow-ups."
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TimesEditor
                label="Horários de disparo (envio dos follow-ups decididos)"
                value={policyDraft.dispatchTimes || []}
                onChange={(times) => setDraft({ dispatchTimes: times })}
                helper="Ex.: 08:00 e 17:00. Antes de enviar, a IA confere se o cliente já respondeu."
              />
            </Grid>

            <Grid item xs={6} md={2}>
              <TextField label="Silêncio mínimo (min)" type="number" value={policyDraft.minSilenceMinutes ?? 120} onChange={(e) => setDraft({ minSilenceMinutes: e.target.value })} variant="outlined" size="small" fullWidth disabled={!isAdmin} inputProps={{ min: 30 }} />
            </Grid>
            <Grid item xs={6} md={2}>
              <TextField label="Janela (dias)" type="number" value={policyDraft.lookbackDays ?? 7} onChange={(e) => setDraft({ lookbackDays: e.target.value })} variant="outlined" size="small" fullWidth disabled={!isAdmin} helperText="conversas paradas há até N dias" inputProps={{ min: 1, max: 90 }} />
            </Grid>
            <Grid item xs={6} md={2}>
              <TextField label="Máx. tentativas" type="number" value={policyDraft.maxAttempts ?? 3} onChange={(e) => setDraft({ maxAttempts: e.target.value })} variant="outlined" size="small" fullWidth disabled={!isAdmin} helperText="por ciclo de silêncio" inputProps={{ min: 1, max: 10 }} />
            </Grid>
            <Grid item xs={6} md={2}>
              <TextField label="Intervalo (h)" type="number" value={policyDraft.minHoursBetweenAttempts ?? 20} onChange={(e) => setDraft({ minHoursBetweenAttempts: e.target.value })} variant="outlined" size="small" fullWidth disabled={!isAdmin} helperText="entre tentativas" inputProps={{ min: 1, max: 168 }} />
            </Grid>
            <Grid item xs={6} md={2}>
              <TextField label="Envio das (h)" type="number" value={policyDraft.startHour ?? 8} onChange={(e) => setDraft({ startHour: e.target.value })} variant="outlined" size="small" fullWidth disabled={!isAdmin} inputProps={{ min: 0, max: 23 }} />
            </Grid>
            <Grid item xs={6} md={2}>
              <TextField label="até as (h)" type="number" value={policyDraft.endHour ?? 20} onChange={(e) => setDraft({ endHour: e.target.value })} variant="outlined" size="small" fullWidth disabled={!isAdmin} inputProps={{ min: 1, max: 24 }} />
            </Grid>

            <Grid item xs={6} md={2}>
              <TextField label="Limite diário" type="number" value={policyDraft.dailyLimit ?? 100} onChange={(e) => setDraft({ dailyLimit: e.target.value })} variant="outlined" size="small" fullWidth disabled={!isAdmin} helperText="envios por dia" inputProps={{ min: 1 }} />
            </Grid>
            <Grid item xs={6} md={2}>
              <TextField label="Análises por execução" type="number" value={policyDraft.maxAnalysisPerRun ?? 60} onChange={(e) => setDraft({ maxAnalysisPerRun: e.target.value })} variant="outlined" size="small" fullWidth disabled={!isAdmin} helperText="limita créditos" inputProps={{ min: 5, max: 500 }} />
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControl variant="outlined" size="small" fullWidth disabled={!isAdmin}>
                <InputLabel shrink>Funis considerados</InputLabel>
                <Select
                  notched
                  multiple
                  value={policyDraft.pipelineIds || []}
                  onChange={(e) => setDraft({ pipelineIds: e.target.value })}
                  label="Funis considerados"
                  renderValue={(selected) => selected.length ? pipelines.filter((p) => selected.includes(p.id)).map((p) => p.name).join(", ") : "Todos"}
                  displayEmpty
                >
                  {pipelines.map((pipeline) => (
                    <MenuItem key={pipeline.id} value={pipeline.id}>{pipeline.name}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Typography variant="caption" color="textSecondary">Vazio = todos os funis.</Typography>
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControl variant="outlined" size="small" fullWidth disabled={!isAdmin}>
                <InputLabel shrink>Conexões consideradas</InputLabel>
                <Select
                  notched
                  multiple
                  value={policyDraft.whatsappIds || []}
                  onChange={(e) => setDraft({ whatsappIds: e.target.value })}
                  label="Conexões consideradas"
                  renderValue={(selected) => selected.length ? whatsApps.filter((w) => selected.includes(w.id)).map((w) => w.name).join(", ") : "Todas"}
                  displayEmpty
                >
                  {whatsApps.map((connection) => (
                    <MenuItem key={connection.id} value={connection.id}>{connection.name}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Typography variant="caption" color="textSecondary">Vazio = todas as conexões.</Typography>
            </Grid>

            <Grid item xs={12} md={4}>
              <FormControlLabel
                control={<Switch checked={Boolean(policyDraft.weekdaysOnly)} onChange={(e) => setDraft({ weekdaysOnly: e.target.checked })} disabled={!isAdmin} color="primary" />}
                label="Enviar só em dias úteis"
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControlLabel
                control={<Switch checked={Boolean(policyDraft.onlyWithOpportunity)} onChange={(e) => setDraft({ onlyWithOpportunity: e.target.checked })} disabled={!isAdmin} color="primary" />}
                label="Só conversas com negócio aberto no funil"
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControlLabel
                control={<Switch checked={policyDraft.resumeAttendantAi !== false} onChange={(e) => setDraft({ resumeAttendantAi: e.target.checked })} disabled={!isAdmin} color="primary" />}
                label="Liberar IA de atendimento pausada ao enviar"
              />
            </Grid>

            <Grid item xs={12}>
              <TextField
                label="Instruções para a IA de follow-up"
                value={policyDraft.instructions || ""}
                onChange={(e) => setDraft({ instructions: e.target.value })}
                variant="outlined"
                fullWidth
                multiline
                minRows={3}
                disabled={!isAdmin}
                placeholder="Ex.: Tom próximo e direto. Nunca ofereça desconto. Se o cliente pediu proposta, reforce que ela já foi enviada e pergunte se ficou alguma dúvida. Não fazer follow-up com clientes da etapa 'Pós-venda'."
                inputProps={{ maxLength: 4000 }}
              />
            </Grid>
          </Grid>
          {isAdmin && (
            <Box display="flex" justifyContent="flex-end" mt={2}>
              <Button
                variant="contained"
                className={classes.blackButton}
                startIcon={savingPolicy ? <CircularProgress size={16} color="inherit" /> : <SaveIcon />}
                onClick={handleSavePolicy}
                disabled={savingPolicy}
              >
                Salvar configuração
              </Button>
            </Box>
          )}
        </Paper>
      )}

      {/* Últimas execuções */}
      <Paper className={classes.section}>
        <Typography className={classes.sectionTitle}>Últimas execuções</Typography>
        {lastRuns.length === 0 ? (
          <Typography color="textSecondary" variant="body2">Nenhuma execução ainda.</Typography>
        ) : (
          lastRuns.map((run) => (
            <Box key={run.id} className={classes.runRow}>
              <Chip
                size="small"
                label={run.kind === "analysis" ? "Análise" : "Disparo"}
                style={{ background: run.kind === "analysis" ? "#2563eb" : "#16a34a", color: "#fff", minWidth: 72 }}
              />
              <Box flex={1}>
                <Typography variant="body2">{run.summary || (run.status === "running" ? "Em execução..." : "-")}</Typography>
                <Typography variant="caption" color="textSecondary">
                  {formatDateTime(run.startedAt)} • {run.trigger === "manual" ? "manual" : "agendado"} • {run.status === "failed" ? "falhou" : run.status === "running" ? "rodando" : "concluído"}
                </Typography>
              </Box>
            </Box>
          ))
        )}
      </Paper>

      <Dialog open={Boolean(editTask)} onClose={() => setEditTask(null)} fullWidth maxWidth="sm">
        <DialogTitle>Editar mensagem do follow-up</DialogTitle>
        <DialogContent>
          {editTask?.reason && (
            <Typography variant="body2" color="textSecondary" style={{ marginBottom: 8 }}>Motivo da IA: {editTask.reason}</Typography>
          )}
          <TextField
            value={editMessage}
            onChange={(e) => setEditMessage(e.target.value)}
            variant="outlined"
            fullWidth
            multiline
            minRows={4}
            autoFocus
            inputProps={{ maxLength: 1000 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditTask(null)}>Cancelar</Button>
          <Button variant="outlined" onClick={() => handleEditConfirm("save")}>Salvar</Button>
          <Button variant="contained" className={classes.blackButton} startIcon={<SendIcon />} onClick={() => handleEditConfirm("send")}>
            Salvar e enviar agora
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default AiFollowUpPanel;
