import React, { useState, useEffect, useCallback } from "react";
import {
  Box,
  Button,
  TextField,
  MenuItem,
  Typography,
  List,
  ListItem,
  ListItemText,
  IconButton,
  Chip,
  Tooltip,
  CircularProgress,
  Switch,
  Checkbox,
  FormControlLabel,
  Collapse,
} from "@material-ui/core";
import AddIcon from "@material-ui/icons/Add";
import EditIcon from "@material-ui/icons/Edit";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import FileCopyIcon from "@material-ui/icons/FileCopy";
import PlayArrowIcon from "@material-ui/icons/PlayArrow";
import HistoryIcon from "@material-ui/icons/History";
import AutorenewIcon from "@material-ui/icons/Autorenew";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import ConfirmationModal from "../ConfirmationModal";

// Webhooks de entrada do Copiloto: URL pública + instruções do que fazer com
// os dados recebidos. O gestor cola a URL no formulário do site, no Zapier ou
// no ERP; cada requisição vira uma execução do Copiloto com as ações
// liberadas rodando sem card.

const ACTION_LABELS = {
  create_lead: "Criar lead",
  update_lead: "Atualizar lead",
  move_lead: "Mover lead no funil",
  add_lead_note: "Adicionar nota no lead",
  mark_lead_won: "Marcar lead como ganho",
  mark_lead_lost: "Marcar lead como perdido",
  create_task: "Criar tarefa",
  create_tag: "Criar etiqueta",
  assign_ticket: "Atribuir ticket",
  send_whatsapp_message: "Enviar mensagem (WhatsApp/Instagram)",
  create_appointment: "Criar compromisso na agenda",
  send_email: "Enviar e-mail",
  send_internal_chat_message: "Mensagem no chat interno",
};

const DEFAULT_INSTRUCTIONS = `Os dados recebidos são de um cadastro feito no site (nome, e-mail, telefone).
1. Cadastre o lead no CRM com esses dados (se já existir, atualize).
2. Mova o lead para a primeira etapa do funil de vendas.
3. Envie uma mensagem de boas-vindas pelo WhatsApp, curta e simpática, dizendo que em breve alguém do time entra em contato.`;

const META_WINDOW_CHANNELS = ["instagram", "facebook", "whatsapp_official", "whatsapp_oficial"];

const isMetaWindowChannel = (connection) => {
  if (!connection) return false;
  const channel = String(connection.channel || "").toLowerCase();
  const provider = String(connection.provider || "").toLowerCase();
  return (
    META_WINDOW_CHANNELS.includes(channel) ||
    provider === "zernio" ||
    Boolean(connection.zernioAccountId) ||
    channel.includes("official")
  );
};

const connectionLabel = (connection) => {
  const channel = String(connection.channel || "whatsapp");
  const map = {
    instagram: "Instagram",
    facebook: "Facebook",
    whatsapp_official: "WhatsApp oficial",
    whatsapp_oficial: "WhatsApp oficial",
  };
  return `${connection.name}${map[channel] ? ` (${map[channel]})` : ""}`;
};

const emptyForm = {
  name: "",
  instructions: DEFAULT_INSTRUCTIONS,
  allowedActionTypes: [],
  whatsappId: "",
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

const AiCopilotWebhooksPanel = () => {
  const [webhooks, setWebhooks] = useState([]);
  const [options, setOptions] = useState({ actionTypes: [], defaultActionTypes: [] });
  const [connections, setConnections] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState(null);
  const [testResult, setTestResult] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [historyFor, setHistoryFor] = useState(null);
  const [deliveries, setDeliveries] = useState([]);
  const [loadingDeliveries, setLoadingDeliveries] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: list }, { data: opts }, { data: conns }] = await Promise.all([
        api.get("/ai-copilot/webhooks"),
        api.get("/ai-copilot/webhooks/options"),
        api.get("/whatsapp").catch(() => ({ data: [] })),
      ]);
      setWebhooks(Array.isArray(list) ? list : []);
      setOptions(opts || { actionTypes: [], defaultActionTypes: [] });
      setConnections(Array.isArray(conns) ? conns : []);
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const startNew = () => {
    setForm({ ...emptyForm, allowedActionTypes: options.defaultActionTypes || [] });
    setEditing("new");
    setTestResult(null);
  };

  const startEdit = (webhook) => {
    setForm({
      name: webhook.name,
      instructions: webhook.instructions,
      allowedActionTypes: webhook.allowedActionTypes || [],
      whatsappId: webhook.whatsappId || "",
      secret: webhook.secret || "",
      active: webhook.active,
    });
    setEditing(webhook);
    setTestResult(null);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = {
        ...form,
        whatsappId: form.whatsappId ? Number(form.whatsappId) : null,
        secret: form.secret ? form.secret.trim() : null,
      };
      if (editing === "new") {
        const { data } = await api.post("/ai-copilot/webhooks", payload);
        toast.success("Webhook criado. Copie a URL abaixo.");
        setEditing(data);
      } else {
        const { data } = await api.put(`/ai-copilot/webhooks/${editing.id}`, payload);
        toast.success("Webhook atualizado.");
        setEditing(data);
      }
      load();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (webhook) => {
    try {
      await api.post(`/ai-copilot/webhooks/${webhook.id}/toggle`);
      load();
    } catch (err) {
      toastError(err);
    }
  };

  const handleRotate = async (webhook) => {
    try {
      const { data } = await api.post(`/ai-copilot/webhooks/${webhook.id}/rotate`);
      toast.success("Nova URL gerada. A antiga parou de funcionar.");
      setEditing(data);
      load();
    } catch (err) {
      toastError(err);
    }
  };

  const handleGenerateSecret = async (webhook) => {
    try {
      const { data } = await api.post(`/ai-copilot/webhooks/${webhook.id}/secret`);
      setForm((prev) => ({ ...prev, secret: data.secret || "" }));
      setEditing(data);
      toast.success("Segredo gerado. Envie no cabeçalho X-Webhook-Secret ou em ?secret=.");
    } catch (err) {
      toastError(err);
    }
  };

  const handleTest = async (webhook) => {
    setTestingId(webhook.id);
    setTestResult(null);
    try {
      const { data } = await api.post(`/ai-copilot/webhooks/${webhook.id}/test`);
      setTestResult(data);
      if (data.status === "success") {
        toast.success("Teste processado. Veja o que o Copiloto fez abaixo.");
      } else {
        toast.error(`Teste falhou: ${data.error || "erro"}`);
      }
      load();
    } catch (err) {
      toastError(err);
    } finally {
      setTestingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/ai-copilot/webhooks/${deleteTarget.id}`);
      toast.success("Webhook removido.");
      setDeleteTarget(null);
      if (editing && editing.id === deleteTarget.id) setEditing(null);
      load();
    } catch (err) {
      toastError(err);
    }
  };

  const openHistory = async (webhook) => {
    if (historyFor && historyFor.id === webhook.id) {
      setHistoryFor(null);
      return;
    }
    setHistoryFor(webhook);
    setLoadingDeliveries(true);
    try {
      const { data } = await api.get(`/ai-copilot/webhooks/${webhook.id}/deliveries`);
      setDeliveries(Array.isArray(data) ? data : []);
    } catch (err) {
      toastError(err);
    } finally {
      setLoadingDeliveries(false);
    }
  };

  const toggleAction = (type) =>
    setForm((prev) => ({
      ...prev,
      allowedActionTypes: prev.allowedActionTypes.includes(type)
        ? prev.allowedActionTypes.filter((item) => item !== type)
        : [...prev.allowedActionTypes, type],
    }));

  const chosenConnection = connections.find((c) => String(c.id) === String(form.whatsappId));
  const showMetaWarning = isMetaWindowChannel(chosenConnection);
  const savedWebhook = editing && editing !== "new" ? editing : null;

  const STATUS_LABELS = {
    success: "Concluída",
    error: "Erro",
    processing: "Processando",
    retrying: "Vai repetir",
  };

  const renderDelivery = (delivery) => {
    const color =
      delivery.status === "success" ? "#2e7d32" : delivery.status === "error" ? "#c62828" : "#f59e0b";
    return (
      <Box
        key={delivery.id}
        style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 10, marginBottom: 8 }}
      >
        <Box display="flex" alignItems="center" gridGap={8} flexWrap="wrap">
          <Chip
            size="small"
            label={`${STATUS_LABELS[delivery.status] || delivery.status}${
              delivery.attempts > 1 ? ` (${delivery.attempts}ª tentativa)` : ""
            }`}
            style={{ color, borderColor: color }}
            variant="outlined"
          />
          <Typography variant="caption" color="textSecondary">
            {new Date(delivery.createdAt).toLocaleString("pt-BR")}
            {delivery.durationMs ? ` · ${(delivery.durationMs / 1000).toFixed(1)}s` : ""}
            {delivery.source ? ` · ${delivery.source}` : ""}
          </Typography>
        </Box>
        <Typography variant="caption" component="pre" style={{ whiteSpace: "pre-wrap", margin: "6px 0", color: "#475569" }}>
          {JSON.stringify(delivery.payload, null, 2).slice(0, 600)}
        </Typography>
        {delivery.reply && (
          <Typography variant="body2" style={{ whiteSpace: "pre-wrap" }}>
            {delivery.reply}
          </Typography>
        )}
        {Array.isArray(delivery.actions) && delivery.actions.length > 0 && (
          <Box display="flex" gridGap={6} flexWrap="wrap" marginTop={1}>
            {delivery.actions.map((action) => (
              <Chip
                key={action.id}
                size="small"
                label={`${ACTION_LABELS[action.type] || action.type}: ${action.status}`}
                style={{
                  background: action.status === "executed" ? "#dcfce7" : action.status === "failed" ? "#fee2e2" : "#f1f5f9",
                }}
              />
            ))}
          </Box>
        )}
        {delivery.error && (
          <Typography variant="caption" style={{ color: "#c62828" }}>
            {delivery.error}
          </Typography>
        )}
      </Box>
    );
  };

  if (editing) {
    return (
      <Box display="flex" flexDirection="column" gridGap={12}>
        {savedWebhook && (
          <Box style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 8, padding: 12 }}>
            <Typography variant="caption" style={{ fontWeight: 700, color: "#166534" }}>
              URL DO WEBHOOK (POST ou GET, JSON ou formulário)
            </Typography>
            <Box display="flex" alignItems="center" gridGap={6}>
              <Typography variant="body2" style={{ wordBreak: "break-all", flex: 1 }}>
                {savedWebhook.url}
              </Typography>
              <Tooltip title="Copiar URL">
                <IconButton size="small" onClick={() => copyText(savedWebhook.url, "URL")}>
                  <FileCopyIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Tooltip title="Gerar nova URL (a antiga para de funcionar)">
                <IconButton size="small" onClick={() => handleRotate(savedWebhook)}>
                  <AutorenewIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </Box>
            <Typography variant="caption" color="textSecondary">
              Exemplo: {"{"}"nome": "Maria", "email": "maria@email.com", "telefone": "5511999999999"{"}"}
            </Typography>
          </Box>
        )}

        <TextField
          label="Nome"
          variant="outlined"
          size="small"
          value={form.name}
          onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
          placeholder="Ex.: Cadastro do site, Lead do Instagram, Pedido do ERP"
        />

        <TextField
          label="Instruções para o Copiloto"
          variant="outlined"
          size="small"
          multiline
          minRows={6}
          value={form.instructions}
          onChange={(e) => setForm((prev) => ({ ...prev, instructions: e.target.value }))}
          helperText="Diga quais dados chegam e o que fazer com eles: cadastrar lead, mover no funil, mandar mensagem, agendar, avisar alguém..."
        />

        <TextField
          select
          label="Canal para mensagens (opcional)"
          variant="outlined"
          size="small"
          value={form.whatsappId}
          onChange={(e) => setForm((prev) => ({ ...prev, whatsappId: e.target.value }))}
          helperText="Sem escolha, as mensagens saem pela conexão padrão da empresa."
        >
          <MenuItem value="">Conexão padrão da empresa</MenuItem>
          {connections.map((c) => (
            <MenuItem key={c.id} value={c.id}>
              {connectionLabel(c)}
              {c.status && c.status !== "CONNECTED" ? ` (${c.status})` : ""}
            </MenuItem>
          ))}
        </TextField>

        <Collapse in={showMetaWarning}>
          <Box style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 8, padding: 10 }}>
            <Typography variant="caption" style={{ color: "#92400e" }}>
              Atenção à janela de 24 horas da Meta: pelo Instagram, Facebook e WhatsApp oficial,
              a mensagem só é entregue se o contato falou com você nas últimas 24 horas. Funciona
              bem quando o webhook nasce de uma conversa recente (ex.: lead que chegou pelo
              Instagram). Para contato frio, use uma conexão WhatsApp comum.
            </Typography>
          </Box>
        </Collapse>

        <Box>
          <Typography variant="caption" style={{ fontWeight: 700 }}>
            Ações que executam automaticamente (sem card de aprovação)
          </Typography>
          <Box display="flex" flexWrap="wrap">
            {(options.actionTypes || []).map((type) => (
              <FormControlLabel
                key={type}
                style={{ width: "50%", margin: 0 }}
                control={
                  <Checkbox
                    size="small"
                    color="primary"
                    checked={form.allowedActionTypes.includes(type)}
                    onChange={() => toggleAction(type)}
                  />
                }
                label={<Typography variant="body2">{ACTION_LABELS[type] || type}</Typography>}
              />
            ))}
          </Box>
          <Typography variant="caption" color="textSecondary">
            Ações fora desta lista viram card na conversa "Webhook: {form.name || "..."}" e esperam aprovação.
            Campanhas em massa, automações, agentes e integrações nunca executam sozinhas.
          </Typography>
        </Box>

        <Box display="flex" alignItems="flex-end" gridGap={8}>
          <TextField
            label="Segredo adicional (opcional)"
            variant="outlined"
            size="small"
            fullWidth
            value={form.secret}
            onChange={(e) => setForm((prev) => ({ ...prev, secret: e.target.value }))}
            helperText="Se preenchido, a requisição precisa trazer o segredo no cabeçalho X-Webhook-Secret ou em ?secret="
          />
          {savedWebhook && (
            <Button size="small" onClick={() => handleGenerateSecret(savedWebhook)}>
              Gerar
            </Button>
          )}
        </Box>

        <FormControlLabel
          control={
            <Switch
              size="small"
              color="primary"
              checked={Boolean(form.active)}
              onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.checked }))}
            />
          }
          label={<Typography variant="body2">Webhook ativo</Typography>}
        />

        {savedWebhook && (
          <Box>
            <Button
              size="small"
              variant="outlined"
              startIcon={testingId === savedWebhook.id ? <CircularProgress size={14} /> : <PlayArrowIcon />}
              onClick={() => handleTest(savedWebhook)}
              disabled={testingId === savedWebhook.id}
            >
              Testar com dados de exemplo
            </Button>
            <Typography variant="caption" color="textSecondary" display="block">
              O teste executa de verdade as ações liberadas (usa nome "Teste do Copiloto" e telefone 5511999999999).
            </Typography>
            {testResult && <Box marginTop={1}>{renderDelivery({ ...testResult, createdAt: new Date().toISOString(), payload: {} })}</Box>}
          </Box>
        )}

        <Box display="flex" justifyContent="flex-end" gridGap={8}>
          <Button onClick={() => setEditing(null)} disabled={saving}>
            Voltar
          </Button>
          <Button
            variant="contained"
            color="primary"
            onClick={handleSave}
            disabled={saving || !form.name.trim() || form.instructions.trim().length < 10}
          >
            {saving ? <CircularProgress size={20} /> : "Salvar"}
          </Button>
        </Box>
      </Box>
    );
  }

  return (
    <>
      <ConfirmationModal
        title={deleteTarget ? `Remover webhook "${deleteTarget.name}"?` : ""}
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      >
        A URL deixa de aceitar requisições e o histórico de entregas é apagado.
      </ConfirmationModal>

      <Button
        variant="outlined"
        color="primary"
        startIcon={<AddIcon />}
        onClick={startNew}
        style={{ marginBottom: 12 }}
      >
        Novo webhook
      </Button>

      {loading ? (
        <Box display="flex" justifyContent="center" padding={3}>
          <CircularProgress size={28} />
        </Box>
      ) : webhooks.length === 0 ? (
        <Typography variant="body2" color="textSecondary">
          Nenhum webhook. Crie um, cole a URL no formulário do site, no Zapier, no n8n ou no ERP,
          e escreva o que o Copiloto deve fazer com cada requisição (cadastrar o lead, mover no
          funil, mandar mensagem...).
        </Typography>
      ) : (
        <List dense>
          {webhooks.map((webhook) => (
            <React.Fragment key={webhook.id}>
              <ListItem divider>
                <ListItemText
                  primary={webhook.name}
                  secondary={
                    <span>
                      {webhook.receivedCount || 0} recebida(s)
                      {webhook.lastReceivedAt
                        ? ` · última ${new Date(webhook.lastReceivedAt).toLocaleString("pt-BR")}`
                        : ""}
                      {webhook.lastStatus && (
                        <Chip
                          size="small"
                          variant="outlined"
                          label={webhook.lastStatus === "success" ? "OK" : "Erro"}
                          style={{
                            marginLeft: 8,
                            color: webhook.lastStatus === "success" ? "#2e7d32" : "#c62828",
                          }}
                        />
                      )}
                    </span>
                  }
                  secondaryTypographyProps={{ component: "div" }}
                />
                <Tooltip title="Copiar URL">
                  <IconButton size="small" onClick={() => copyText(webhook.url, "URL")}>
                    <FileCopyIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Histórico de entregas">
                  <IconButton size="small" onClick={() => openHistory(webhook)}>
                    <HistoryIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Switch
                  size="small"
                  checked={Boolean(webhook.active)}
                  onChange={() => handleToggle(webhook)}
                  color="primary"
                />
                <IconButton size="small" onClick={() => startEdit(webhook)}>
                  <EditIcon fontSize="small" />
                </IconButton>
                <IconButton size="small" onClick={() => setDeleteTarget(webhook)}>
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </ListItem>
              <Collapse in={Boolean(historyFor && historyFor.id === webhook.id)}>
                <Box padding={1}>
                  {loadingDeliveries ? (
                    <CircularProgress size={20} />
                  ) : deliveries.length === 0 ? (
                    <Typography variant="caption" color="textSecondary">
                      Nenhuma entrega ainda.
                    </Typography>
                  ) : (
                    deliveries.map(renderDelivery)
                  )}
                </Box>
              </Collapse>
            </React.Fragment>
          ))}
        </List>
      )}
    </>
  );
};

export default AiCopilotWebhooksPanel;
