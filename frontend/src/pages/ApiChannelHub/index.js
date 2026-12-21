import React, { useCallback, useContext, useEffect, useState } from "react";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Checkbox,
  IconButton,
  MenuItem,
  Paper,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import AddIcon from "@material-ui/icons/Add";
import EditIcon from "@material-ui/icons/Edit";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import RefreshIcon from "@material-ui/icons/Refresh";
import SaveIcon from "@material-ui/icons/Save";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import useSettings from "../../hooks/useSettings";
import { AuthContext } from "../../context/Auth/AuthContext";
import ForbiddenPage from "../../components/ForbiddenPage";

const useStyles = makeStyles(theme => ({
  root: {
    padding: theme.spacing(3),
    minHeight: "100vh",
    backgroundColor: "#f5f7fb",
    display: "flex",
    flexDirection: "column",
    gap: theme.spacing(3)
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing(2)
  },
  paper: {
    padding: theme.spacing(3),
    borderRadius: 16
  },
  emptyState: {
    textAlign: "center",
    padding: theme.spacing(4),
    color: "#94a3b8"
  }
}));

const CHANNEL_OPTIONS = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "instagram", label: "Instagram" },
  { value: "facebook", label: "Facebook" },
  { value: "tiktok", label: "TikTok" }
];

const CHANNEL_LABELS = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok"
};

const DEFAULT_FORM = {
  id: null,
  companyId: "",
  apiKey: "",
  channels: ["whatsapp", "instagram"],
  accountLimit: 2,
  // Limite de contas por canal: { instagram: 2, whatsapp: 1 }. Canal sem
  // valor aqui usa o teto global da empresa.
  channelLimits: {},
  active: true
};

const isSuperAdminUser = user =>
  Boolean(user?.super) || user?.profile === "super" ||
  (user?.profile === "admin" && Number(user?.companyId) === 1);

// Módulo API CANAIS (superadmin): atribui a API key do Zernio POR EMPRESA
// (várias contas Zernio por empresa), define os
// canais liberados e o limite de contas. A empresa conecta plug-and-play na
// aba Canais dela (plano precisa ter "API Canais" habilitada).
const ApiChannelHub = () => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const { update: updateSetting, getAll: getAllSettings } = useSettings();

  const [records, setRecords] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);

  // Composio (copilotos) — chave global + secret do webhook Zernio
  const [composioApiKey, setComposioApiKey] = useState("");
  const [zernioWebhookSecret, setZernioWebhookSecret] = useState("");
  // Diagnóstico do webhook: URL exata e últimos eventos recebidos do Zernio
  const [webhookInfo, setWebhookInfo] = useState(null);
  const [webhookLoading, setWebhookLoading] = useState(false);

  const loadWebhookEvents = useCallback(async () => {
    setWebhookLoading(true);
    try {
      const { data } = await api.get("/channel-hub/admin/webhook-events", { params: { limit: 50 } });
      setWebhookInfo(data);
    } catch (err) {
      toastError(err);
    } finally {
      setWebhookLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWebhookEvents();
  }, [loadWebhookEvents]);
  const [savingIntegrations, setSavingIntegrations] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [recordsRes, companiesRes, settings] = await Promise.all([
        api.get("/channel-hub/admin"),
        api.get("/companies/list"),
        getAllSettings().catch(() => [])
      ]);
      setRecords(Array.isArray(recordsRes.data) ? recordsRes.data : []);
      setCompanies(Array.isArray(companiesRes.data) ? companiesRes.data : []);
      const list = Array.isArray(settings) ? settings : [];
      setComposioApiKey(list.find(s => s.key === "composioApiKey")?.value || "");
      setZernioWebhookSecret(list.find(s => s.key === "zernioWebhookSecret")?.value || "");
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (user && !isSuperAdminUser(user)) return <ForbiddenPage />;

  const openCreate = () => {
    setForm(DEFAULT_FORM);
    setDialogOpen(true);
  };

  const openEdit = record => {
    setForm({
      id: record.id,
      companyId: String(record.companyId),
      apiKey: record.apiKeyMasked || "",
      channels: record.channels || [],
      accountLimit: record.accountLimit || 2,
      channelLimits: record.channelLimits || {},
      active: record.active !== false
    });
    setDialogOpen(true);
  };

  const toggleChannel = channel => {
    setForm(prev => {
      const isReleasing = !prev.channels.includes(channel);
      const channelLimits = { ...(prev.channelLimits || {}) };

      // Canal liberado agora começa com uma conta; canal retirado perde o
      // limite para não guardar configuração de algo que não está liberado.
      if (isReleasing) {
        if (channelLimits[channel] === undefined) channelLimits[channel] = 1;
      } else {
        delete channelLimits[channel];
      }

      return {
        ...prev,
        channelLimits,
        channels: isReleasing
          ? [...prev.channels, channel]
          : prev.channels.filter(c => c !== channel)
      };
    });
  };

  const setChannelLimit = (channel, value) => {
    setForm(prev => ({
      ...prev,
      channelLimits: { ...(prev.channelLimits || {}), [channel]: value }
    }));
  };

  const handleSave = async () => {
    if (!form.companyId) {
      toast.error("Selecione a empresa.");
      return;
    }
    if (!form.id && !form.apiKey.trim()) {
      toast.error("Informe a API key do Zernio (sk_...).");
      return;
    }
    if (!form.channels.length) {
      toast.error("Selecione ao menos um canal.");
      return;
    }

    setSaving(true);
    try {
      await api.post("/channel-hub/admin", {
        id: form.id,
        companyId: Number(form.companyId),
        apiKey: form.apiKey,
        channels: form.channels,
        accountLimit: Number(form.accountLimit) || 2,
        // Só vão os limites dos canais efetivamente liberados.
        channelLimits: form.channels.reduce((acc, channel) => {
          const raw = form.channelLimits?.[channel];
          acc[channel] = raw === "" || raw === undefined ? 1 : Number(raw) || 0;
          return acc;
        }, {}),
        active: form.active
      });
      toast.success("Configuração salva.");
      setDialogOpen(false);
      await loadData();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async record => {
    if (!window.confirm(`Remover a configuração da empresa "${record.companyName}"?`)) return;
    try {
      await api.delete(`/channel-hub/admin/${record.id}`);
      toast.success("Configuração removida.");
      await loadData();
    } catch (err) {
      toastError(err);
    }
  };

  const handleSaveIntegrations = async () => {
    setSavingIntegrations(true);
    try {
      await updateSetting({ key: "composioApiKey", value: composioApiKey });
      await updateSetting({ key: "zernioWebhookSecret", value: zernioWebhookSecret });
      toast.success("Chaves salvas.");
    } catch (err) {
      toastError(err);
    } finally {
      setSavingIntegrations(false);
    }
  };

  return (
    <Box className={classes.root}>
      <Box className={classes.header}>
        <Box>
          <Typography variant="h5" style={{ fontWeight: 700 }}>
            API Canais
          </Typography>
          <Typography variant="body2" color="textSecondary">
            Hub Zernio: cadastre várias chaves por empresa, cada uma com seus canais e limites. Libere o recurso no plano com a opção "API Canais".
          </Typography>
        </Box>
        <Box display="flex" style={{ gap: 8 }}>
          <Tooltip title="Atualizar">
            <IconButton onClick={loadData}>
              <RefreshIcon />
            </IconButton>
          </Tooltip>
          <Button variant="contained" color="primary" startIcon={<AddIcon />} onClick={openCreate}>
            Nova configuração
          </Button>
        </Box>
      </Box>

      {loading ? (
        <Box display="flex" justifyContent="center" padding={4}>
          <CircularProgress />
        </Box>
      ) : (
        <Paper className={classes.paper}>
          {!records.length ? (
            <Typography className={classes.emptyState}>
              Nenhuma empresa configurada. Clique em "Nova configuração", selecione a empresa e cole a API key do Zernio dela.
            </Typography>
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Empresa</TableCell>
                  <TableCell>API Key</TableCell>
                  <TableCell>Canais liberados</TableCell>
                  <TableCell align="center">Limite de contas</TableCell>
                  <TableCell align="center">Status</TableCell>
                  <TableCell align="center">Ações</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {records.map(record => (
                  <TableRow key={record.id}>
                    <TableCell style={{ fontWeight: 600 }}>
                      {record.companyName}{" "}
                      <Typography variant="caption" color="textSecondary" component="span">
                        (ID {record.companyId})
                      </Typography>
                    </TableCell>
                    <TableCell style={{ fontFamily: "monospace", fontSize: "0.8rem" }}>
                      {record.apiKeyMasked}
                      <Typography variant="caption" display="block" color="textSecondary">Configuração #{record.id}</Typography>
                    </TableCell>
                    <TableCell>
                      {(record.channels || []).map(channel => (
                        <Chip
                          key={channel}
                          size="small"
                          label={CHANNEL_LABELS[channel] || channel}
                          style={{ marginRight: 4 }}
                        />
                      ))}
                    </TableCell>
                    <TableCell align="center">
                      {record.accountLimit}
                      {record.channelLimits &&
                        Object.keys(record.channelLimits).length > 0 && (
                          <Typography
                            variant="caption"
                            display="block"
                            color="textSecondary"
                          >
                            {Object.entries(record.channelLimits)
                              .map(([channel, limit]) => `${channel}: ${limit}`)
                              .join(" • ")}
                          </Typography>
                        )}
                    </TableCell>
                    <TableCell align="center">
                      <Chip
                        size="small"
                        label={record.active ? "Ativo" : "Inativo"}
                        style={
                          record.active
                            ? { backgroundColor: "#dcfce7", color: "#166534" }
                            : { backgroundColor: "#fee2e2", color: "#b91c1c" }
                        }
                      />
                    </TableCell>
                    <TableCell align="center">
                      <IconButton size="small" onClick={() => openEdit(record)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton size="small" onClick={() => handleDelete(record)}>
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Paper>
      )}

      {/* Integrações globais: Composio (copilotos) + secret do webhook Zernio */}
      <Paper className={classes.paper}>
        <Typography variant="h6" style={{ fontWeight: 700, marginBottom: 4 }}>
          Integrações globais
        </Typography>
        <Typography variant="body2" color="textSecondary" style={{ marginBottom: 16 }}>
          Composio dá superpoderes aos Copilotos (1000+ ferramentas externas). O secret valida a assinatura dos webhooks do Zernio.
        </Typography>
        <Box display="flex" flexWrap="wrap" style={{ gap: 12 }}>
          <TextField
            label="Composio API Key (global — copilotos)"
            variant="outlined"
            size="small"
            type="password"
            style={{ flex: 1, minWidth: 280 }}
            value={composioApiKey}
            onChange={e => setComposioApiKey(e.target.value)}
            placeholder="ak_..."
          />
          <TextField
            label="Zernio Webhook Secret"
            variant="outlined"
            size="small"
            type="password"
            style={{ flex: 1, minWidth: 280 }}
            value={zernioWebhookSecret}
            onChange={e => setZernioWebhookSecret(e.target.value)}
            helperText={`Webhook: ${webhookInfo?.webhookUrl || "{BACKEND}/webhook/zernio"}${webhookInfo?.secretConfigured ? " · secret configurado" : " · secret vazio (assinatura não validada)"}`}
          />
          <Button
            variant="contained"
            color="primary"
            startIcon={savingIntegrations ? <CircularProgress size={16} /> : <SaveIcon />}
            onClick={handleSaveIntegrations}
            disabled={savingIntegrations}
          >
            Salvar chaves
          </Button>
        </Box>
      </Paper>

      {/* Diagnóstico: o Zernio está chegando aqui? */}
      <Paper className={classes.paper}>
        <Box display="flex" alignItems="center" justifyContent="space-between" flexWrap="wrap" style={{ gap: 8 }}>
          <Box>
            <Typography variant="h6" style={{ fontWeight: 700, marginBottom: 4 }}>
              Webhook do Zernio: últimos eventos
            </Typography>
            <Typography variant="body2" color="textSecondary">
              Cadastre em cada conta Zernio a URL <strong>{webhookInfo?.webhookUrl || "{BACKEND}/webhook/zernio"}</strong> com o mesmo secret acima e os eventos de mensagens e contas marcados.
              Se nada aparecer aqui depois de enviar uma mensagem, o Zernio não está chamando este servidor.
            </Typography>
          </Box>
          <Box display="flex" style={{ gap: 8 }}>
            {webhookInfo?.webhookUrl && (
              <Button size="small" variant="outlined" onClick={() => { navigator.clipboard.writeText(webhookInfo.webhookUrl).then(() => toast.success("URL copiada.")).catch(() => {}); }}>
                Copiar URL
              </Button>
            )}
            <Button size="small" variant="outlined" startIcon={webhookLoading ? <CircularProgress size={14} /> : <RefreshIcon />} onClick={loadWebhookEvents} disabled={webhookLoading}>
              Atualizar
            </Button>
          </Box>
        </Box>
        {webhookInfo?.knownProfiles?.length > 0 && (
          <Typography variant="caption" color="textSecondary" style={{ display: "block", marginTop: 8 }}>
            Profiles Zernio conhecidos neste sistema: {webhookInfo.knownProfiles.map(p => `${p.companyName} (${p.profileId})`).join(" · ")}
          </Typography>
        )}
        {!webhookInfo?.events?.length ? (
          <Typography variant="body2" color="textSecondary" style={{ marginTop: 12 }}>
            Nenhum evento recebido ainda.
          </Typography>
        ) : (
          <Table size="small" style={{ marginTop: 12 }}>
            <TableHead>
              <TableRow>
                <TableCell>Quando</TableCell>
                <TableCell>Evento</TableCell>
                <TableCell>Canal / conta</TableCell>
                <TableCell>Profile</TableCell>
                <TableCell>Empresa resolvida</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Erro</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {webhookInfo.events.map(ev => (
                <TableRow key={ev.id}>
                  <TableCell>{new Date(ev.createdAt).toLocaleString("pt-BR")}</TableCell>
                  <TableCell>{ev.event}</TableCell>
                  <TableCell>{[ev.platform, ev.username].filter(Boolean).join(" · ") || ev.accountId || "-"}</TableCell>
                  <TableCell style={{ fontFamily: "monospace", fontSize: 11 }}>{ev.profileId || "-"}</TableCell>
                  <TableCell>{ev.companyName || <span style={{ color: "#b91c1c" }}>não encontrada</span>}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={ev.status}
                      style={
                        ev.status === "failed"
                          ? { backgroundColor: "#fee2e2", color: "#b91c1c" }
                          : ev.status === "ignored"
                            ? { backgroundColor: "#e5e7eb" }
                            : { backgroundColor: "#dcfce7", color: "#166534" }
                      }
                    />
                  </TableCell>
                  <TableCell style={{ maxWidth: 320, fontSize: 12, wordBreak: "break-word" }}>{ev.errorMessage || "-"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Paper>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{form.id ? "Editar configuração" : "Nova configuração — API Canais"}</DialogTitle>
        <DialogContent style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <TextField
            select
            label="Empresa"
            variant="outlined"
            size="small"
            fullWidth
            value={form.companyId}
            onChange={e => setForm({ ...form, companyId: e.target.value })}
            disabled={Boolean(form.id)}
          >
            {companies
              .filter(company => company.id !== 1)
              .map(company => (
                <MenuItem key={company.id} value={String(company.id)}>
                  {company.name} (ID {company.id})
                </MenuItem>
              ))}
          </TextField>
          <TextField
            label="API Key do Zernio (sk_...)"
            type="password"
            variant="outlined"
            size="small"
            fullWidth
            value={form.apiKey}
            onChange={e => setForm({ ...form, apiKey: e.target.value })}
            helperText={
              form.id
                ? "Mantenha a chave atual. Para outra chave, use Nova configuração."
                : "Adicione outra conta Zernio à mesma empresa com uma nova configuração. Cada chave mantém seus canais e limites."
            }
          />
          <Box>
            <Typography variant="subtitle2" gutterBottom>
              Canais desta configuração
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Defina quantas contas esta chave permite em cada canal.
              Outras configurações da empresa mantêm seus próprios canais e limites.
            </Typography>
            {CHANNEL_OPTIONS.map(option => {
              const released = form.channels.includes(option.value);
              return (
                <Box
                  key={option.value}
                  display="flex"
                  alignItems="center"
                  style={{ gap: 12 }}
                >
                  <FormControlLabel
                    style={{ minWidth: 150, marginRight: 0 }}
                    control={
                      <Checkbox
                        checked={released}
                        onChange={() => toggleChannel(option.value)}
                        color="primary"
                      />
                    }
                    label={option.label}
                  />
                  <TextField
                    label="Contas"
                    variant="outlined"
                    size="small"
                    type="number"
                    disabled={!released}
                    value={
                      released ? form.channelLimits?.[option.value] ?? 1 : ""
                    }
                    onChange={e =>
                      setChannelLimit(option.value, e.target.value)
                    }
                    inputProps={{ min: 0, max: 50 }}
                    style={{ width: 110 }}
                  />
                </Box>
              );
            })}
          </Box>
          <Box display="flex" alignItems="center" style={{ gap: 24 }}>
            <TextField
              label="Limite de contas conectadas"
              variant="outlined"
              size="small"
              type="number"
              value={form.accountLimit}
              onChange={e => setForm({ ...form, accountLimit: e.target.value })}
              inputProps={{ min: 1, max: 50 }}
              helperText="Teto desta chave Zernio (padrão: 2 contas). Os limites das chaves ativas são somados."
              style={{ maxWidth: 240 }}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={form.active}
                  onChange={e => setForm({ ...form, active: e.target.checked })}
                  color="primary"
                />
              }
              label="Ativo"
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancelar</Button>
          <Button variant="contained" color="primary" onClick={handleSave} disabled={saving}>
            {saving ? <CircularProgress size={18} /> : "Salvar"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default ApiChannelHub;
