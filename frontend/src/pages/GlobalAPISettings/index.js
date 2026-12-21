import React, { useContext, useEffect, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  IconButton,
  InputAdornment,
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
import Visibility from "@material-ui/icons/Visibility";
import VisibilityOff from "@material-ui/icons/VisibilityOff";
import SyncIcon from "@material-ui/icons/Sync";
import AddIcon from "@material-ui/icons/Add";
import EditIcon from "@material-ui/icons/Edit";
import CheckIcon from "@material-ui/icons/Check";
import StarIcon from "@material-ui/icons/Star";
import StarBorderIcon from "@material-ui/icons/StarBorder";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import { toast } from "react-toastify";

import { AuthContext } from "../../context/Auth/AuthContext";
import ForbiddenPage from "../../components/ForbiddenPage";
import {
  createGlobalAiProviderKey,
  deleteGlobalAiProviderKey,
  deleteGlobalAiProviderKeyById,
  getGlobalAiSettings,
  syncGlobalAiProviderKeyModels,
  updateGlobalAiProviderKey
} from "../../services/globalAiSettings";
import toastError from "../../errors/toastError";

const useStyles = makeStyles(theme => ({
  root: {
    padding: theme.spacing(3),
    height: "100%",
    overflow: "auto"
  },
  header: {
    marginBottom: theme.spacing(3)
  },
  card: {
    borderRadius: 8,
    marginBottom: theme.spacing(2)
  },
  providerHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: theme.spacing(2),
    marginBottom: theme.spacing(2),
    flexWrap: "wrap"
  },
  keysTableWrap: {
    overflowX: "auto",
    border: `1px solid ${theme.palette.type === "dark" ? "#334155" : "#e5e7eb"}`,
    borderRadius: 6,
    marginBottom: theme.spacing(2)
  },
  keyName: {
    fontWeight: 600,
    display: "flex",
    alignItems: "center",
    gap: 6
  },
  monoKey: {
    fontFamily: "monospace",
    fontSize: 12
  },
  addRow: {
    background: theme.palette.type === "dark" ? "#0f172a" : "#f8fafc",
    borderRadius: 6,
    padding: theme.spacing(1.5),
    marginBottom: theme.spacing(2)
  },
  modelList: {
    maxHeight: 180,
    overflow: "auto",
    border: `1px solid ${theme.palette.type === "dark" ? "#334155" : "#e5e7eb"}`,
    borderRadius: 6,
    padding: theme.spacing(1),
    background: theme.palette.type === "dark" ? "#0f172a" : "#fafafa"
  },
  modelChip: {
    margin: 4
  },
  actions: {
    display: "flex",
    gap: 2,
    whiteSpace: "nowrap"
  }
}));

const providerLabels = {
  openai: "OpenAI",
  gemini: "Google Gemini",
  openrouter: "OpenRouter",
  qwen: "Qwen (servidor próprio)",
  groq: "Groq",
  claude: "Claude (Anthropic)",
  nvidia: "NVIDIA (NIM)",
  elevenlabs: "ElevenLabs (voz)"
};

const isSuperAdminUser = user =>
  Boolean(user?.super) || user?.profile === "super" ||
  (user?.profile === "admin" && Number(user?.companyId) === 1);

const formatDate = value =>
  value ? new Date(value).toLocaleString("pt-BR") : "nunca";

const GlobalAPISettings = () => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState(null);

  // Formulário "Adicionar chave" por provedor: { [provider]: { name, apiKey } }
  const [drafts, setDrafts] = useState({});
  const [showKeys, setShowKeys] = useState({});
  const [adding, setAdding] = useState({});

  // Ações por chave (id): sync / default / delete / rename
  const [busyKey, setBusyKey] = useState({});
  const [renaming, setRenaming] = useState({}); // { [id]: "novo nome" }
  const [deletingLegacy, setDeletingLegacy] = useState({});

  const providers = settings?.providers || [];

  useEffect(() => {
    const load = async () => {
      try {
        const data = await getGlobalAiSettings();
        setSettings(data);
      } catch (err) {
        toastError(err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (user && !isSuperAdminUser(user)) return <ForbiddenPage />;

  const draftFor = provider => drafts[provider] || { name: "", apiKey: "" };
  const setDraft = (provider, patch) =>
    setDrafts(prev => ({ ...prev, [provider]: { ...draftFor(provider), ...patch } }));

  const markBusy = (id, value) => setBusyKey(prev => ({ ...prev, [id]: value }));

  const handleAddKey = async provider => {
    const draft = draftFor(provider);
    const apiKey = (draft.apiKey || "").trim();
    if (!apiKey) {
      toast.warn("Cole a chave de API antes de salvar.");
      return;
    }
    setAdding(prev => ({ ...prev, [provider]: true }));
    try {
      const result = await createGlobalAiProviderKey(provider, {
        name: (draft.name || "").trim(),
        apiKey
      });
      if (result.settings) setSettings(result.settings);
      setDrafts(prev => ({ ...prev, [provider]: { name: "", apiKey: "" } }));
      if (result.syncError) {
        toast.warn(
          `Chave "${result.key?.name}" salva, mas a sincronização de modelos falhou: ${result.syncError}`
        );
      } else {
        toast.success(
          `Chave "${result.key?.name}" salva no ${providerLabels[provider] || provider}: ${result.key?.modelsCount || 0} modelo(s).`
        );
      }
    } catch (err) {
      toastError(err);
    } finally {
      setAdding(prev => ({ ...prev, [provider]: false }));
    }
  };

  const handleSyncKey = async key => {
    markBusy(key.id, "sync");
    try {
      const result = await syncGlobalAiProviderKeyModels(key.id);
      if (result.settings) setSettings(result.settings);
      toast.success(`"${key.name}" sincronizada: ${result.key?.modelsCount || 0} modelo(s).`);
    } catch (err) {
      toastError(err);
    } finally {
      markBusy(key.id, null);
    }
  };

  const handleSetDefault = async key => {
    if (key.isDefault) return;
    markBusy(key.id, "default");
    try {
      const result = await updateGlobalAiProviderKey(key.id, { isDefault: true });
      if (result.settings) setSettings(result.settings);
      toast.success(`"${key.name}" agora é a chave padrão do ${providerLabels[key.provider] || key.provider}.`);
    } catch (err) {
      toastError(err);
    } finally {
      markBusy(key.id, null);
    }
  };

  const handleRename = async key => {
    const name = (renaming[key.id] || "").trim();
    if (!name || name === key.name) {
      setRenaming(prev => { const next = { ...prev }; delete next[key.id]; return next; });
      return;
    }
    markBusy(key.id, "rename");
    try {
      const result = await updateGlobalAiProviderKey(key.id, { name });
      if (result.settings) setSettings(result.settings);
      setRenaming(prev => { const next = { ...prev }; delete next[key.id]; return next; });
    } catch (err) {
      toastError(err);
    } finally {
      markBusy(key.id, null);
    }
  };

  const handleDeleteKey = async key => {
    const ok = window.confirm(
      `Excluir a chave "${key.name}" do ${providerLabels[key.provider] || key.provider}? ` +
      "Cadeias do módulo IA que apontam para ela passam a usar a chave padrão do provedor."
    );
    if (!ok) return;
    markBusy(key.id, "delete");
    try {
      const result = await deleteGlobalAiProviderKeyById(key.id);
      if (result.settings) setSettings(result.settings);
      toast.success(`Chave "${key.name}" excluída.`);
    } catch (err) {
      toastError(err);
    } finally {
      markBusy(key.id, null);
    }
  };

  // Chave legada (única, salva antes das chaves nomeadas) ainda sem migração
  const handleDeleteLegacy = async provider => {
    const ok = window.confirm(
      `Excluir definitivamente a chave legada do ${providerLabels[provider] || provider}? ` +
      "A chave e o catálogo de modelos sincronizado serão removidos da base de dados."
    );
    if (!ok) return;
    setDeletingLegacy(prev => ({ ...prev, [provider]: true }));
    try {
      const data = await deleteGlobalAiProviderKey(provider);
      setSettings(data);
      toast.success(`Chave legada do ${providerLabels[provider] || provider} excluída.`);
    } catch (err) {
      toastError(err);
    } finally {
      setDeletingLegacy(prev => ({ ...prev, [provider]: false }));
    }
  };

  if (loading) {
    return (
      <Box className={classes.root} display="flex" alignItems="center" justifyContent="center">
        <CircularProgress />
      </Box>
    );
  }

  const renderKeyRow = key => {
    const busy = busyKey[key.id];
    const isRenaming = Object.prototype.hasOwnProperty.call(renaming, key.id);
    return (
      <TableRow key={key.id}>
        <TableCell>
          {isRenaming ? (
            <TextField
              value={renaming[key.id]}
              onChange={e => setRenaming(prev => ({ ...prev, [key.id]: e.target.value }))}
              onKeyDown={e => {
                if (e.key === "Enter") { e.preventDefault(); handleRename(key); }
                if (e.key === "Escape") {
                  setRenaming(prev => { const next = { ...prev }; delete next[key.id]; return next; });
                }
              }}
              size="small"
              variant="outlined"
              autoFocus
              inputProps={{ maxLength: 120 }}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton size="small" onClick={() => handleRename(key)} title="Salvar nome">
                      {busy === "rename" ? <CircularProgress size={14} /> : <CheckIcon fontSize="small" />}
                    </IconButton>
                  </InputAdornment>
                )
              }}
            />
          ) : (
            <span className={classes.keyName}>
              {key.name}
              {key.isDefault && <Chip label="padrão" size="small" color="primary" />}
              {!key.active && <Chip label="inativa" size="small" />}
            </span>
          )}
        </TableCell>
        <TableCell className={classes.monoKey}>{key.maskedApiKey}</TableCell>
        <TableCell align="center">{key.modelsCount || 0}</TableCell>
        <TableCell>{formatDate(key.lastSyncAt)}</TableCell>
        <TableCell align="right">
          <div className={classes.actions}>
            <Tooltip title="Renomear">
              <span>
                <IconButton
                  size="small"
                  disabled={Boolean(busy) || isRenaming}
                  onClick={() => setRenaming(prev => ({ ...prev, [key.id]: key.name }))}
                >
                  <EditIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title="Sincronizar modelos com esta chave">
              <span>
                <IconButton size="small" disabled={Boolean(busy)} onClick={() => handleSyncKey(key)}>
                  {busy === "sync" ? <CircularProgress size={16} /> : <SyncIcon fontSize="small" />}
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={key.isDefault ? "Chave padrão do provedor" : "Tornar chave padrão"}>
              <span>
                <IconButton
                  size="small"
                  disabled={Boolean(busy) || key.isDefault}
                  onClick={() => handleSetDefault(key)}
                  style={{ color: key.isDefault ? "#f59e0b" : undefined }}
                >
                  {busy === "default" ? (
                    <CircularProgress size={16} />
                  ) : key.isDefault ? (
                    <StarIcon fontSize="small" />
                  ) : (
                    <StarBorderIcon fontSize="small" />
                  )}
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title="Excluir chave">
              <span>
                <IconButton
                  size="small"
                  disabled={Boolean(busy)}
                  onClick={() => handleDeleteKey(key)}
                  style={{ color: "#ef4444" }}
                >
                  {busy === "delete" ? <CircularProgress size={16} /> : <DeleteOutlineIcon fontSize="small" />}
                </IconButton>
              </span>
            </Tooltip>
          </div>
        </TableCell>
      </TableRow>
    );
  };

  return (
    <div className={classes.root}>
      <div className={classes.header}>
        <Typography variant="h5" style={{ fontWeight: 700 }}>
          Chaves de API dos Provedores de IA
        </Typography>
        <Typography variant="body2" color="textSecondary">
          Cadastre uma ou mais chaves nomeadas por provedor (ex.: "OpenAI, chave 1"). A chave marcada como
          padrão é usada quando a cadeia do módulo IA não escolhe uma chave específica. Cada chave pode ser
          selecionada em Administração &gt; IA (principal, contingências, IA de Mídia e IA de Áudio).
        </Typography>
      </div>

      {providers.map(provider => {
        const keys = provider.keys || [];
        const draft = draftFor(provider.provider);
        const label = providerLabels[provider.provider] || provider.provider;
        const legacyOnly = provider.hasApiKey && keys.length === 0;
        const defaultKey = keys.find(item => item.isDefault);
        return (
          <Card key={provider.provider} className={classes.card}>
            <CardContent>
              <div className={classes.providerHeader}>
                <div>
                  <Typography variant="h6" style={{ fontWeight: 700 }}>
                    {label}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    {keys.length
                      ? `${keys.length} chave(s) salva(s)${defaultKey ? ` • padrão: ${defaultKey.name}` : ""}`
                      : legacyOnly
                        ? `Chave legada salva: ${provider.maskedApiKey}`
                        : "Nenhuma chave salva para este provedor."}
                  </Typography>
                </div>
                <Chip
                  label={`${provider.models?.length || 0} modelo(s)`}
                  color={provider.models?.length ? "primary" : "default"}
                  size="small"
                />
              </div>

              {keys.length > 0 && (
                <div className={classes.keysTableWrap}>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Nome</TableCell>
                        <TableCell>Chave</TableCell>
                        <TableCell align="center">Modelos</TableCell>
                        <TableCell>Última sincronização</TableCell>
                        <TableCell align="right">Ações</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>{keys.map(renderKeyRow)}</TableBody>
                  </Table>
                </div>
              )}

              {legacyOnly && (
                <Box display="flex" alignItems="center" style={{ gap: 8 }} mb={2}>
                  <Typography variant="body2" color="textSecondary">
                    Esta chave foi salva no formato antigo. Rode as migrations para convertê-la em "Chave 1"
                    ou cadastre uma nova chave nomeada abaixo.
                  </Typography>
                  <Button
                    size="small"
                    variant="outlined"
                    style={{ color: "#ef4444", borderColor: "#fca5a5", whiteSpace: "nowrap" }}
                    startIcon={deletingLegacy[provider.provider] ? <CircularProgress size={14} /> : <DeleteOutlineIcon />}
                    onClick={() => handleDeleteLegacy(provider.provider)}
                    disabled={Boolean(deletingLegacy[provider.provider])}
                  >
                    Excluir chave legada
                  </Button>
                </Box>
              )}

              <div className={classes.addRow}>
                <Grid container spacing={2} alignItems="center">
                  <Grid item xs={12} md={3}>
                    <TextField
                      label="Nome da chave"
                      value={draft.name}
                      onChange={e => setDraft(provider.provider, { name: e.target.value })}
                      variant="outlined"
                      size="small"
                      fullWidth
                      placeholder={`${label}, chave ${keys.length + 1}`}
                      inputProps={{ maxLength: 120 }}
                    />
                  </Grid>
                  <Grid item xs={12} md={6}>
                    <TextField
                      label={`API key ${label}`}
                      value={draft.apiKey}
                      onChange={e => setDraft(provider.provider, { apiKey: e.target.value })}
                      onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); handleAddKey(provider.provider); } }}
                      type={showKeys[provider.provider] ? "text" : "password"}
                      variant="outlined"
                      size="small"
                      fullWidth
                      placeholder="Cole a chave de API"
                      InputProps={{
                        endAdornment: (
                          <InputAdornment position="end">
                            <IconButton
                              size="small"
                              onClick={() => setShowKeys(prev => ({ ...prev, [provider.provider]: !prev[provider.provider] }))}
                            >
                              {showKeys[provider.provider] ? <VisibilityOff /> : <Visibility />}
                            </IconButton>
                          </InputAdornment>
                        )
                      }}
                    />
                  </Grid>
                  <Grid item xs={12} md={3}>
                    <Button
                      variant="contained"
                      color="primary"
                      fullWidth
                      startIcon={adding[provider.provider] ? <CircularProgress size={16} color="inherit" /> : <AddIcon />}
                      onClick={() => handleAddKey(provider.provider)}
                      disabled={Boolean(adding[provider.provider]) || !draft.apiKey?.trim()}
                    >
                      Adicionar chave
                    </Button>
                  </Grid>
                </Grid>
                <Typography variant="caption" color="textSecondary">
                  Ao salvar, os modelos são sincronizados automaticamente com esta chave.
                </Typography>
              </div>

              <Typography variant="caption" color="textSecondary">
                Catálogo do provedor (união dos modelos de todas as chaves). Última sincronização:{" "}
                {formatDate(provider.lastSyncAt)}
              </Typography>
              <div className={classes.modelList}>
                {(provider.models || []).slice(0, 80).map(model => (
                  <Chip
                    key={model.id}
                    label={model.name || model.id}
                    size="small"
                    className={classes.modelChip}
                  />
                ))}
                {!provider.models?.length && (
                  <Typography variant="body2" color="textSecondary">
                    Adicione uma chave ou sincronize para listar os modelos disponíveis neste provedor.
                  </Typography>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
};

export default GlobalAPISettings;
