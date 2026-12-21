import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Grid,
  IconButton,
  MenuItem,
  Switch,
  TextField,
  Tooltip,
  Typography,
  makeStyles,
  useMediaQuery,
  useTheme,
} from "@material-ui/core";
import AddIcon from "@material-ui/icons/Add";
import EditIcon from "@material-ui/icons/Edit";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import FileCopyIcon from "@material-ui/icons/FileCopy";
import PlayArrowIcon from "@material-ui/icons/PlayArrow";
import HistoryIcon from "@material-ui/icons/History";
import AutorenewIcon from "@material-ui/icons/Autorenew";
import VpnKeyIcon from "@material-ui/icons/VpnKey";
import ArrowBackIcon from "@material-ui/icons/ArrowBack";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import ConfirmationModal from "../ConfirmationModal";

// Webhook de cadastro de lead SEM IA. O gestor cria a URL, escolhe a etapa
// do funil e mapeia os campos do sistema de origem (nome, telefone,
// e-mail...). Cada requisição vira um lead cadastrado naquela etapa, de forma
// determinística. Espelha o visual do webhook do Copiloto, sem instruções e
// sem crédito de IA.

const useStyles = makeStyles((theme) => ({
  dialogPaper: {
    borderRadius: 14,
    [theme.breakpoints.down("xs")]: { borderRadius: 0 },
  },
  urlBox: {
    background: "#f0fdf4",
    border: "1px solid #bbf7d0",
    borderRadius: 8,
    padding: 12,
  },
  warnBox: {
    background: "#fffbeb",
    border: "1px solid #fde68a",
    borderRadius: 8,
    padding: 10,
  },
  errorBox: {
    background: "#fef2f2",
    border: "1px solid #fecaca",
    borderRadius: 8,
    padding: 10,
  },
  card: {
    border: "1px solid #e2e8f0",
    borderRadius: 10,
    padding: 12,
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  mono: {
    fontFamily: "monospace",
    fontSize: "0.78rem",
    wordBreak: "break-all",
  },
  keyChip: {
    margin: 2,
    maxWidth: "100%",
  },
  sectionTitle: {
    fontWeight: 700,
    color: "#166534",
  },
  deliveryItem: {
    border: "1px solid #e2e8f0",
    borderRadius: 8,
    padding: 10,
    marginBottom: 8,
  },
}));

const STATUS_LABELS = {
  success: "Sucesso",
  error: "Erro",
  processing: "Processando",
};

const SAMPLE_JSON = `{
  "nome": "Maria Silva",
  "telefone": "(11) 99999-9999",
  "email": "maria@email.com",
  "empresa": "Clínica Sorriso",
  "mensagem": "Quero saber mais sobre o plano anual",
  "utm_source": "instagram"
}`;

const emptyForm = {
  name: "",
  pipelineId: "",
  stageId: "",
  fieldMap: {},
  defaultSource: "",
  tagId: "",
  secret: "",
  active: true,
};

const copyText = async (text, label) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copiado.`);
  } catch (err) {
    toast.error("Não foi possível copiar. Selecione e copie manualmente.");
  }
};

const LeadIntakeWebhookModal = ({ open, onClose, pipelineId, stageId }) => {
  const classes = useStyles();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("xs"));

  const [webhooks, setWebhooks] = useState([]);
  const [options, setOptions] = useState({ fields: [], pipelines: [] });
  const [tags, setTags] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(null); // null = lista; {} = novo; objeto = edição
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [sampleJson, setSampleJson] = useState("");
  const [detected, setDetected] = useState(null);
  const [detecting, setDetecting] = useState(false);
  const [testingId, setTestingId] = useState(null);
  const [testResult, setTestResult] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [historyFor, setHistoryFor] = useState(null);
  const [deliveries, setDeliveries] = useState([]);
  const [loadingDeliveries, setLoadingDeliveries] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: list }, { data: opts }, { data: tagList }] = await Promise.all([
        api.get("/lead-intake-webhooks"),
        api.get("/lead-intake-webhooks/options"),
        api.get("/tags/list").catch(() => ({ data: [] })),
      ]);
      setWebhooks(Array.isArray(list) ? list : []);
      setOptions(opts && opts.fields ? opts : { fields: [], pipelines: [] });
      setTags(Array.isArray(tagList) ? tagList : []);
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setEditing(null);
    setHistoryFor(null);
    setTestResult(null);
    load();
  }, [open, load]);

  const stagesForPipeline = useMemo(() => {
    const pipeline = (options.pipelines || []).find(
      (p) => Number(p.id) === Number(form.pipelineId)
    );
    return pipeline ? pipeline.stages || [] : [];
  }, [options.pipelines, form.pipelineId]);

  const startNew = () => {
    const firstPipeline = (options.pipelines || [])[0];
    const initialPipelineId = pipelineId || (firstPipeline ? firstPipeline.id : "");
    const pipeline = (options.pipelines || []).find(
      (p) => Number(p.id) === Number(initialPipelineId)
    );
    const initialStageId =
      stageId || (pipeline && pipeline.stages && pipeline.stages[0] ? pipeline.stages[0].id : "");
    setForm({
      ...emptyForm,
      pipelineId: initialPipelineId || "",
      stageId: initialStageId || "",
    });
    setSampleJson("");
    setDetected(null);
    setTestResult(null);
    setEditing({});
  };

  const startEdit = (webhook) => {
    setForm({
      name: webhook.name || "",
      pipelineId: webhook.pipelineId || "",
      stageId: webhook.stageId || "",
      fieldMap: webhook.fieldMap || {},
      defaultSource: webhook.defaultSource || "",
      tagId: webhook.tagId || "",
      secret: webhook.secret || "",
      active: webhook.active !== false,
    });
    setSampleJson("");
    setDetected(null);
    setTestResult(null);
    setEditing(webhook);
  };

  const backToList = () => {
    setEditing(null);
    setTestResult(null);
  };

  const setField = (key) => (event) => {
    const value = event.target.value;
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const setMap = (key, value) => {
    setForm((prev) => {
      const next = { ...(prev.fieldMap || {}) };
      if (value) next[key] = value;
      else delete next[key];
      return { ...prev, fieldMap: next };
    });
  };

  const handlePipelineChange = (event) => {
    const value = event.target.value;
    const pipeline = (options.pipelines || []).find((p) => Number(p.id) === Number(value));
    const firstStage = pipeline && pipeline.stages && pipeline.stages[0];
    setForm((prev) => ({
      ...prev,
      pipelineId: value,
      stageId: firstStage ? firstStage.id : "",
    }));
  };

  const parseSample = () => {
    const text = String(sampleJson || "").trim();
    if (!text) {
      toast.warn("Cole um JSON de exemplo primeiro.");
      return null;
    }
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object") throw new Error("invalid");
      return parsed;
    } catch (err) {
      toast.error("JSON inválido. Cole exatamente o corpo que o seu sistema envia.");
      return null;
    }
  };

  const handleDetect = async () => {
    const payload = parseSample();
    if (!payload) return;
    setDetecting(true);
    try {
      const { data } = await api.post("/lead-intake-webhooks/detect", {
        payload,
        fieldMap: form.fieldMap || {},
      });
      setDetected(data);
      const suggested = data && data.suggested ? data.suggested : {};
      setForm((prev) => ({
        ...prev,
        fieldMap: { ...suggested, ...(prev.fieldMap || {}) },
      }));
      const found = Object.keys(suggested).length;
      if (found) toast.success(`${found} campo(s) reconhecido(s) automaticamente.`);
      else toast.warn("Nenhum campo reconhecido. Mapeie manualmente abaixo.");
    } catch (err) {
      toastError(err);
    } finally {
      setDetecting(false);
    }
  };

  const handleSave = async () => {
    if (!form.name || form.name.trim().length < 2) {
      toast.warn("Informe o nome do webhook.");
      return;
    }
    if (!form.stageId) {
      toast.warn("Escolha a etapa do funil que recebe os leads.");
      return;
    }
    setSaving(true);
    try {
      const body = {
        name: form.name.trim(),
        stageId: Number(form.stageId),
        fieldMap: form.fieldMap || {},
        defaultSource: form.defaultSource ? form.defaultSource.trim() : null,
        tagId: form.tagId ? Number(form.tagId) : null,
        secret: form.secret ? form.secret.trim() : null,
        active: form.active,
      };
      let saved;
      if (editing && editing.id) {
        const { data } = await api.put(`/lead-intake-webhooks/${editing.id}`, body);
        saved = data;
        toast.success("Webhook atualizado.");
      } else {
        const { data } = await api.post("/lead-intake-webhooks", body);
        saved = data;
        toast.success("Webhook criado. Copie a URL e configure no seu sistema.");
      }
      setEditing(saved);
      setWebhooks((prev) => {
        const exists = prev.some((w) => w.id === saved.id);
        return exists ? prev.map((w) => (w.id === saved.id ? saved : w)) : [...prev, saved];
      });
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const replaceInList = (saved) => {
    setWebhooks((prev) => prev.map((w) => (w.id === saved.id ? saved : w)));
    if (editing && editing.id === saved.id) setEditing(saved);
  };

  const handleToggle = async (webhook) => {
    try {
      const { data } = await api.post(`/lead-intake-webhooks/${webhook.id}/toggle`);
      replaceInList(data);
    } catch (err) {
      toastError(err);
    }
  };

  const handleRotate = async (webhook) => {
    try {
      const { data } = await api.post(`/lead-intake-webhooks/${webhook.id}/rotate`);
      replaceInList(data);
      toast.success("Nova URL gerada. A antiga parou de funcionar.");
    } catch (err) {
      toastError(err);
    }
  };

  const handleGenerateSecret = async (webhook) => {
    try {
      const { data } = await api.post(`/lead-intake-webhooks/${webhook.id}/secret`);
      replaceInList(data);
      setForm((prev) => ({ ...prev, secret: data.secret || "" }));
      toast.success("Segredo gerado. Envie no cabeçalho X-Webhook-Secret.");
    } catch (err) {
      toastError(err);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/lead-intake-webhooks/${deleteTarget.id}`);
      setWebhooks((prev) => prev.filter((w) => w.id !== deleteTarget.id));
      if (editing && editing.id === deleteTarget.id) setEditing(null);
      toast.success("Webhook removido.");
    } catch (err) {
      toastError(err);
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleTest = async (webhook) => {
    setTestingId(webhook.id);
    setTestResult(null);
    try {
      const payload = sampleJson && sampleJson.trim() ? parseSample() : undefined;
      if (sampleJson && sampleJson.trim() && !payload) return;
      const { data } = await api.post(`/lead-intake-webhooks/${webhook.id}/test`, {
        payload,
      });
      setTestResult(data);
      if (data.status === "success") {
        toast.success(
          data.opportunityId
            ? "Lead cadastrado e card criado na etapa."
            : "Lead cadastrado (veja o aviso abaixo)."
        );
      } else {
        toast.error(data.error || "O teste falhou.");
      }
      load();
    } catch (err) {
      toastError(err);
    } finally {
      setTestingId(null);
    }
  };

  const openHistory = async (webhook) => {
    setHistoryFor(webhook);
    setLoadingDeliveries(true);
    try {
      const { data } = await api.get(`/lead-intake-webhooks/${webhook.id}/deliveries`);
      setDeliveries(Array.isArray(data) ? data : []);
    } catch (err) {
      toastError(err);
    } finally {
      setLoadingDeliveries(false);
    }
  };

  const savedWebhook = editing && editing.id ? editing : null;

  const renderUrlBox = (webhook) => (
    <Box className={classes.urlBox}>
      <Typography variant="caption" className={classes.sectionTitle}>
        URL DO WEBHOOK (POST ou GET, JSON ou formulário)
      </Typography>
      <Box display="flex" alignItems="center" gridGap={6}>
        <Typography variant="body2" className={classes.mono} style={{ flex: 1 }}>
          {webhook.url}
        </Typography>
        <Tooltip title="Copiar URL">
          <IconButton size="small" onClick={() => copyText(webhook.url, "URL")}>
            <FileCopyIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Gerar nova URL (a antiga para de funcionar)">
          <IconButton size="small" onClick={() => handleRotate(webhook)}>
            <AutorenewIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>
      <Typography variant="caption" color="textSecondary">
        Sem IA: cada requisição cadastra o lead na etapa escolhida usando o mapeamento de campos.
        {webhook.secret ? " Envie o segredo no cabeçalho X-Webhook-Secret ou em ?secret=." : ""}
      </Typography>
    </Box>
  );

  const renderTestResult = () => {
    if (!testResult) return null;
    const ok = testResult.status === "success";
    return (
      <Box className={ok ? classes.urlBox : classes.errorBox}>
        <Typography variant="caption" style={{ fontWeight: 700, color: ok ? "#166534" : "#991b1b" }}>
          {ok ? "Teste concluído" : "Teste com erro"}
        </Typography>
        {ok && (
          <Typography variant="body2">
            Lead #{testResult.leadId}
            {testResult.opportunityId ? ` · card #${testResult.opportunityId} criado na etapa` : " · sem card no funil"}
          </Typography>
        )}
        {(testResult.warning || (!ok && testResult.error)) && (
          <Typography variant="caption" style={{ color: ok ? "#92400e" : "#991b1b" }}>
            {testResult.warning || testResult.error}
          </Typography>
        )}
        {testResult.mapped && testResult.mapped.fields && (
          <Typography variant="caption" component="pre" style={{ whiteSpace: "pre-wrap", margin: "6px 0 0", color: "#475569" }}>
            {JSON.stringify(testResult.mapped.fields, null, 2).slice(0, 800)}
          </Typography>
        )}
      </Box>
    );
  };

  const renderDelivery = (delivery) => {
    const color =
      delivery.status === "success" ? "#166534" : delivery.status === "error" ? "#c62828" : "#475569";
    return (
      <Box key={delivery.id} className={classes.deliveryItem}>
        <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gridGap={6}>
          <Chip size="small" label={STATUS_LABELS[delivery.status] || delivery.status} style={{ color, fontWeight: 700 }} />
          <Typography variant="caption" color="textSecondary">
            {new Date(delivery.createdAt).toLocaleString("pt-BR")}
            {delivery.leadId ? ` · lead #${delivery.leadId}` : ""}
            {delivery.opportunityId ? ` · card #${delivery.opportunityId}` : ""}
            {delivery.source ? ` · ${delivery.source}` : ""}
          </Typography>
        </Box>
        <Typography variant="caption" component="pre" style={{ whiteSpace: "pre-wrap", margin: "6px 0", color: "#475569" }}>
          {JSON.stringify(delivery.payload, null, 2).slice(0, 500)}
        </Typography>
        {delivery.error && (
          <Typography variant="caption" style={{ color: delivery.status === "success" ? "#92400e" : "#c62828" }}>
            {delivery.error}
          </Typography>
        )}
      </Box>
    );
  };

  const renderForm = () => (
    <Box display="flex" flexDirection="column" gridGap={12}>
      {savedWebhook && renderUrlBox(savedWebhook)}

      <TextField
        label="Nome"
        variant="outlined"
        size="small"
        value={form.name}
        onChange={setField("name")}
        placeholder="Ex.: Formulário do site, Landing page, Planilha do evento"
        fullWidth
      />

      <Grid container spacing={1}>
        <Grid item xs={12} sm={6}>
          <TextField
            select
            label="Funil"
            variant="outlined"
            size="small"
            fullWidth
            value={form.pipelineId}
            onChange={handlePipelineChange}
          >
            {(options.pipelines || []).map((p) => (
              <MenuItem key={p.id} value={p.id}>
                {p.name}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField
            select
            label="Etapa que recebe o lead"
            variant="outlined"
            size="small"
            fullWidth
            value={form.stageId}
            onChange={setField("stageId")}
            helperText="O card nasce nesta etapa."
          >
            {stagesForPipeline.map((s) => (
              <MenuItem key={s.id} value={s.id}>
                {s.name}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
      </Grid>

      <Divider />

      <Box>
        <Typography variant="caption" className={classes.sectionTitle}>
          MAPEAMENTO DE CAMPOS
        </Typography>
        <Typography variant="caption" color="textSecondary" display="block">
          Cole abaixo um exemplo do que o seu sistema envia e clique em "Detectar campos". O sistema
          reconhece sozinho as chaves mais comuns (nome, telefone, email...). Ajuste o que faltar
          informando o nome exato da chave no seu payload (aceita caminho com ponto, ex.: lead.telefone).
        </Typography>
      </Box>

      <TextField
        label="JSON de exemplo (opcional)"
        variant="outlined"
        size="small"
        multiline
        minRows={4}
        value={sampleJson}
        onChange={(e) => setSampleJson(e.target.value)}
        placeholder={SAMPLE_JSON}
        InputProps={{ className: classes.mono }}
        fullWidth
      />
      <Box display="flex" gridGap={8} flexWrap="wrap">
        <Button
          size="small"
          variant="outlined"
          color="primary"
          onClick={handleDetect}
          disabled={detecting}
          startIcon={detecting ? <CircularProgress size={14} /> : null}
        >
          Detectar campos
        </Button>
        <Button size="small" onClick={() => setSampleJson(SAMPLE_JSON)}>
          Usar exemplo
        </Button>
      </Box>

      <Collapse in={Boolean(detected && detected.keys && detected.keys.length)}>
        <Box>
          <Typography variant="caption" color="textSecondary">
            Chaves encontradas no exemplo (clique para copiar):
          </Typography>
          <Box display="flex" flexWrap="wrap">
            {(detected && detected.keys ? detected.keys : []).map((k) => (
              <Tooltip key={k.path} title={k.sample ? `Exemplo: ${k.sample}` : ""}>
                <Chip
                  size="small"
                  label={k.path}
                  className={classes.keyChip}
                  onClick={() => copyText(k.path, "Chave")}
                />
              </Tooltip>
            ))}
          </Box>
        </Box>
      </Collapse>

      <Grid container spacing={1}>
        {(options.fields || []).map((field) => {
          const mapped = (form.fieldMap || {})[field.key] || "";
          const preview =
            detected && detected.preview && detected.preview[field.key] !== undefined
              ? String(detected.preview[field.key])
              : "";
          return (
            <Grid item xs={12} sm={6} key={field.key}>
              <TextField
                label={field.label}
                variant="outlined"
                size="small"
                fullWidth
                value={mapped}
                onChange={(e) => setMap(field.key, e.target.value)}
                placeholder={`auto: ${field.hint}`}
                helperText={preview ? `Exemplo lido: ${preview.slice(0, 60)}` : undefined}
              />
            </Grid>
          );
        })}
      </Grid>

      <Divider />

      <Grid container spacing={1}>
        <Grid item xs={12} sm={6}>
          <TextField
            label="Origem padrão (opcional)"
            variant="outlined"
            size="small"
            fullWidth
            value={form.defaultSource}
            onChange={setField("defaultSource")}
            placeholder="Ex.: Site, Landing page"
            helperText="Usada quando o payload não traz origem."
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField
            select
            label="Etiqueta automática (opcional)"
            variant="outlined"
            size="small"
            fullWidth
            value={form.tagId}
            onChange={setField("tagId")}
          >
            <MenuItem value="">Sem etiqueta</MenuItem>
            {tags.map((t) => (
              <MenuItem key={t.id} value={t.id}>
                {t.name}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
      </Grid>

      <Box display="flex" alignItems="flex-end" gridGap={6}>
        <TextField
          label="Segredo (opcional)"
          variant="outlined"
          size="small"
          fullWidth
          value={form.secret}
          onChange={setField("secret")}
          helperText="Se preenchido, a requisição precisa enviar o mesmo valor no cabeçalho X-Webhook-Secret."
        />
        {savedWebhook && (
          <Tooltip title="Gerar segredo aleatório">
            <IconButton size="small" onClick={() => handleGenerateSecret(savedWebhook)} style={{ marginBottom: 22 }}>
              <VpnKeyIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      <FormControlLabel
        control={
          <Switch
            checked={form.active}
            onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.checked }))}
            color="primary"
          />
        }
        label="Webhook ativo"
      />

      {renderTestResult()}
    </Box>
  );

  const renderList = () => {
    if (loading) {
      return (
        <Box display="flex" justifyContent="center" padding={3}>
          <CircularProgress size={24} />
        </Box>
      );
    }
    if (!webhooks.length) {
      return (
        <Box textAlign="center" padding={2}>
          <Typography variant="body2" color="textSecondary">
            Nenhum webhook de leads ainda. Crie um, copie a URL e configure no seu formulário, landing page,
            planilha ou automação. Cada envio vira um lead na etapa escolhida, sem passar pela IA.
          </Typography>
        </Box>
      );
    }
    return (
      <Box display="flex" flexDirection="column" gridGap={10}>
        {webhooks.map((webhook) => (
          <Box key={webhook.id} className={classes.card}>
            <Box display="flex" alignItems="center" justifyContent="space-between" flexWrap="wrap" gridGap={6}>
              <Box display="flex" alignItems="center" gridGap={8} flexWrap="wrap">
                <Typography variant="subtitle2" style={{ fontWeight: 700 }}>
                  {webhook.name}
                </Typography>
                <Chip
                  size="small"
                  label={webhook.active ? "Ativo" : "Pausado"}
                  style={{ background: webhook.active ? "#dcfce7" : "#f1f5f9", fontWeight: 700 }}
                />
              </Box>
              <Box display="flex" alignItems="center">
                <Tooltip title="Testar (cadastra um lead de exemplo)">
                  <span>
                    <IconButton size="small" onClick={() => handleTest(webhook)} disabled={testingId === webhook.id}>
                      {testingId === webhook.id ? <CircularProgress size={16} /> : <PlayArrowIcon fontSize="small" />}
                    </IconButton>
                  </span>
                </Tooltip>
                <Tooltip title="Histórico de recebimentos">
                  <IconButton size="small" onClick={() => openHistory(webhook)}>
                    <HistoryIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Editar">
                  <IconButton size="small" onClick={() => startEdit(webhook)}>
                    <EditIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title={webhook.active ? "Pausar" : "Ativar"}>
                  <Switch size="small" checked={webhook.active} onChange={() => handleToggle(webhook)} color="primary" />
                </Tooltip>
                <Tooltip title="Excluir">
                  <IconButton size="small" onClick={() => setDeleteTarget(webhook)}>
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Box>
            </Box>
            <Typography variant="caption" color="textSecondary">
              {webhook.pipelineName ? `${webhook.pipelineName} → ` : ""}
              {webhook.stageName || "etapa não definida"}
              {" · "}
              {webhook.receivedCount || 0} recebimento(s)
              {webhook.lastReceivedAt ? ` · último em ${new Date(webhook.lastReceivedAt).toLocaleString("pt-BR")}` : ""}
              {webhook.lastStatus ? ` (${STATUS_LABELS[webhook.lastStatus] || webhook.lastStatus})` : ""}
            </Typography>
            <Box display="flex" alignItems="center" gridGap={6}>
              <Typography variant="caption" className={classes.mono} style={{ flex: 1, color: "#334155" }}>
                {webhook.url}
              </Typography>
              <Tooltip title="Copiar URL">
                <IconButton size="small" onClick={() => copyText(webhook.url, "URL")}>
                  <FileCopyIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </Box>
            {Object.keys(webhook.fieldMap || {}).length > 0 && (
              <Box display="flex" flexWrap="wrap">
                {Object.entries(webhook.fieldMap).map(([key, path]) => {
                  const def = (options.fields || []).find((f) => f.key === key);
                  return (
                    <Chip
                      key={key}
                      size="small"
                      className={classes.keyChip}
                      label={`${def ? def.label : key} ← ${path}`}
                    />
                  );
                })}
              </Box>
            )}
          </Box>
        ))}
        {testResult && renderTestResult()}
      </Box>
    );
  };

  const renderHistory = () => (
    <Box>
      {loadingDeliveries ? (
        <Box display="flex" justifyContent="center" padding={3}>
          <CircularProgress size={24} />
        </Box>
      ) : deliveries.length ? (
        deliveries.map(renderDelivery)
      ) : (
        <Typography variant="body2" color="textSecondary" align="center">
          Nenhum recebimento ainda.
        </Typography>
      )}
    </Box>
  );

  const title = historyFor
    ? `Recebimentos: ${historyFor.name}`
    : editing
    ? savedWebhook
      ? `Editar webhook: ${savedWebhook.name}`
      : "Novo webhook de leads"
    : "Receber leads por webhook";

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        maxWidth="md"
        fullWidth
        fullScreen={fullScreen}
        classes={{ paper: classes.dialogPaper }}
      >
        <DialogTitle disableTypography style={{ paddingBottom: 4 }}>
          <Box display="flex" alignItems="center" gridGap={8}>
            {(editing || historyFor) && (
              <IconButton
                size="small"
                onClick={() => (historyFor ? setHistoryFor(null) : backToList())}
              >
                <ArrowBackIcon fontSize="small" />
              </IconButton>
            )}
            <Typography variant="h6" style={{ fontWeight: 700, flex: 1 }}>
              {title}
            </Typography>
            {!editing && !historyFor && (
              <Button
                size="small"
                variant="contained"
                color="primary"
                startIcon={<AddIcon />}
                onClick={startNew}
                disabled={loading}
              >
                Novo
              </Button>
            )}
          </Box>
          {!editing && !historyFor && (
            <Typography variant="caption" color="textSecondary">
              Sem IA: o lead é cadastrado direto na etapa do funil com os campos mapeados.
            </Typography>
          )}
        </DialogTitle>
        <DialogContent dividers>
          {historyFor ? renderHistory() : editing ? renderForm() : renderList()}
        </DialogContent>
        <DialogActions>
          {editing && !historyFor ? (
            <>
              {savedWebhook && (
                <Button
                  onClick={() => handleTest(savedWebhook)}
                  disabled={testingId === savedWebhook.id || saving}
                  startIcon={testingId === savedWebhook.id ? <CircularProgress size={14} /> : <PlayArrowIcon />}
                >
                  Testar
                </Button>
              )}
              <Box flex={1} />
              <Button onClick={backToList} disabled={saving}>
                Voltar
              </Button>
              <Button
                variant="contained"
                color="primary"
                onClick={handleSave}
                disabled={saving}
                startIcon={saving ? <CircularProgress size={14} /> : null}
              >
                {savedWebhook ? "Salvar" : "Criar e gerar URL"}
              </Button>
            </>
          ) : (
            <Button onClick={historyFor ? () => setHistoryFor(null) : onClose}>
              {historyFor ? "Voltar" : "Fechar"}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      <ConfirmationModal
        title={deleteTarget ? `Excluir o webhook "${deleteTarget.name}"?` : ""}
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      >
        A URL deixa de receber leads imediatamente. Os leads já cadastrados continuam no CRM.
      </ConfirmationModal>
    </>
  );
};

export default LeadIntakeWebhookModal;
