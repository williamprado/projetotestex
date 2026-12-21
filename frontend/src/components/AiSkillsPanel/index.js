import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  Checkbox,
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
import AddIcon from "@material-ui/icons/Add";
import EditIcon from "@material-ui/icons/Edit";
import DeleteIcon from "@material-ui/icons/Delete";
import GetAppIcon from "@material-ui/icons/GetApp";
import AttachFileIcon from "@material-ui/icons/AttachFile";
import { toast } from "react-toastify";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import MediaDrivePickerModal from "../MediaDrivePickerModal";

// Biblioteca de HABILIDADES (pacotes de instruções) e SUBAGENTES
// (especialistas: agendamento, mídia/catálogo, idioma, anti-alucinação e
// personalizados) da empresa. Anexados a cada agente na aba "Habilidades &
// Subagentes" do editor e ao Copiloto nas configurações dele.

const useStyles = makeStyles((theme) => ({
  root: { display: "flex", flexDirection: "column", gap: theme.spacing(2) },
  section: { padding: theme.spacing(2.5), borderRadius: 14 },
  title: { fontWeight: 700, marginBottom: 4 },
  templatesGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
    gap: theme.spacing(1.5),
    marginTop: theme.spacing(1),
  },
  templateCard: {
    border: "1px solid rgba(0,0,0,0.08)",
    borderRadius: 12,
    padding: theme.spacing(1.5),
    display: "flex",
    flexDirection: "column",
    gap: 6,
    background: theme.palette.type === "dark" ? theme.palette.background.paper : "#fafafa",
  },
  typeGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
    gap: theme.spacing(1.5),
    marginTop: theme.spacing(1),
  },
  chipRow: { display: "flex", gap: 4, flexWrap: "wrap" },
  mediaRow: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr 1fr auto",
    gap: 8,
    alignItems: "center",
    padding: "8px 0",
    borderBottom: "1px solid rgba(0,0,0,0.06)",
  },
}));

const SCOPE_LABELS = { agent: "Agente interno", copilot: "Copiloto" };

const EMPTY_SKILL = {
  name: "",
  category: "custom",
  description: "",
  instructions: "",
  examples: "",
  scope: ["agent", "copilot"],
  active: true,
};

const EMPTY_SUBAGENT = {
  type: "custom",
  name: "",
  description: "",
  instructions: "",
  scope: ["agent", "copilot"],
  active: true,
  toolNames: [],
  config: {},
};

const DEFAULT_CONFIG = {
  scheduling: { scheduleId: "", durationMinutes: 60, daysAhead: 14, slotStepMinutes: 30, title: "" },
  media: { items: [], maxFilesPerReply: 3 },
  language: { targetLanguage: "pt-BR", mode: "fixed" },
  fact_check: { strictness: "medium", rewrite: true },
  custom: {},
};

const ScopeCheckboxes = ({ value, onChange, allowed = ["agent", "copilot"], disabled }) => (
  <Box display="flex" style={{ gap: 12 }} flexWrap="wrap">
    {allowed.map((scope) => (
      <FormControlLabel
        key={scope}
        control={
          <Checkbox
            color="primary"
            checked={(value || []).includes(scope)}
            disabled={disabled}
            onChange={(e) => {
              const next = new Set(value || []);
              if (e.target.checked) next.add(scope);
              else next.delete(scope);
              onChange(Array.from(next));
            }}
          />
        }
        label={SCOPE_LABELS[scope]}
      />
    ))}
  </Box>
);

const AiSkillsPanel = ({ isAdmin = true }) => {
  const classes = useStyles();
  const [tab, setTab] = useState(0);
  const [loading, setLoading] = useState(true);

  const [skills, setSkills] = useState([]);
  const [categories, setCategories] = useState({});
  const [templates, setTemplates] = useState([]);
  const [skillDialog, setSkillDialog] = useState(null); // { id?, ...fields }
  const [savingSkill, setSavingSkill] = useState(false);
  const [installing, setInstalling] = useState({});

  const [subagents, setSubagents] = useState([]);
  const [meta, setMeta] = useState({ types: [], languages: [], schedules: [], copilotTools: [] });
  const [subagentDialog, setSubagentDialog] = useState(null);
  const [savingSubagent, setSavingSubagent] = useState(false);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [skillsRes, templatesRes, subagentsRes, metaRes] = await Promise.all([
        api.get("/ai-skills"),
        api.get("/ai-skills/templates"),
        api.get("/ai-subagents"),
        api.get("/ai-subagents/meta"),
      ]);
      setSkills(skillsRes.data.skills || []);
      setCategories(skillsRes.data.categories || {});
      setTemplates(templatesRes.data.templates || []);
      setSubagents(subagentsRes.data.subagents || []);
      setMeta(metaRes.data || {});
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // ── Habilidades ──────────────────────────────────────────────────────────
  const handleInstall = async (template) => {
    setInstalling((prev) => ({ ...prev, [template.key]: true }));
    try {
      await api.post(`/ai-skills/install/${template.key}`);
      toast.success(`Habilidade "${template.name}" instalada. Ative-a nos agentes ou no Copiloto.`);
      await load();
    } catch (err) {
      toastError(err);
    } finally {
      setInstalling((prev) => ({ ...prev, [template.key]: false }));
    }
  };

  const handleSaveSkill = async () => {
    if (!skillDialog) return;
    if (!skillDialog.name.trim() || !skillDialog.instructions.trim()) {
      toast.warn("Informe nome e instruções da habilidade.");
      return;
    }
    setSavingSkill(true);
    try {
      if (skillDialog.id) await api.put(`/ai-skills/${skillDialog.id}`, skillDialog);
      else await api.post("/ai-skills", skillDialog);
      toast.success("Habilidade salva.");
      setSkillDialog(null);
      await load();
    } catch (err) {
      toastError(err);
    } finally {
      setSavingSkill(false);
    }
  };

  const handleDeleteSkill = async (skill) => {
    if (!window.confirm(`Excluir a habilidade "${skill.name}"? Agentes que a usam deixam de aplicá-la.`)) return;
    try {
      await api.delete(`/ai-skills/${skill.id}`);
      await load();
    } catch (err) {
      toastError(err);
    }
  };

  const toggleSkillActive = async (skill) => {
    try {
      await api.put(`/ai-skills/${skill.id}`, { active: !skill.active });
      await load();
    } catch (err) {
      toastError(err);
    }
  };

  // ── Subagentes ───────────────────────────────────────────────────────────
  const typeMeta = useMemo(() => {
    const map = {};
    (meta.types || []).forEach((item) => {
      map[item.key] = item;
    });
    return map;
  }, [meta]);

  const openNewSubagent = (type) => {
    const info = typeMeta[type] || {};
    setSubagentDialog({
      ...EMPTY_SUBAGENT,
      type,
      name: info.name || "",
      description: info.description || "",
      scope: info.scope || ["agent", "copilot"],
      config: { ...(DEFAULT_CONFIG[type] || {}) },
    });
  };

  const openEditSubagent = (subagent) => {
    setSubagentDialog({
      id: subagent.id,
      type: subagent.type,
      name: subagent.name || "",
      description: subagent.description || "",
      instructions: subagent.instructions || "",
      scope: subagent.scope || [],
      active: subagent.active !== false,
      toolNames: subagent.toolNames || [],
      config: { ...(DEFAULT_CONFIG[subagent.type] || {}), ...(subagent.config || {}) },
    });
  };

  const setSub = (patch) => setSubagentDialog((prev) => ({ ...(prev || {}), ...patch }));
  const setSubConfig = (patch) =>
    setSubagentDialog((prev) => ({ ...(prev || {}), config: { ...((prev && prev.config) || {}), ...patch } }));

  const handleSaveSubagent = async () => {
    if (!subagentDialog) return;
    if (!subagentDialog.name.trim()) {
      toast.warn("Informe o nome do subagente.");
      return;
    }
    if (subagentDialog.type === "scheduling" && !subagentDialog.config?.scheduleId) {
      toast.warn("Escolha a agenda que o subagente de agendamento vai usar.");
      return;
    }
    if (subagentDialog.type === "media" && !(subagentDialog.config?.items || []).length) {
      toast.warn("Adicione ao menos um arquivo da Biblioteca de Mídia.");
      return;
    }
    setSavingSubagent(true);
    try {
      if (subagentDialog.id) await api.put(`/ai-subagents/${subagentDialog.id}`, subagentDialog);
      else await api.post("/ai-subagents", subagentDialog);
      toast.success("Subagente salvo.");
      setSubagentDialog(null);
      await load();
    } catch (err) {
      toastError(err);
    } finally {
      setSavingSubagent(false);
    }
  };

  const handleDeleteSubagent = async (subagent) => {
    if (!window.confirm(`Excluir o subagente "${subagent.name}"?`)) return;
    try {
      await api.delete(`/ai-subagents/${subagent.id}`);
      await load();
    } catch (err) {
      toastError(err);
    }
  };

  const toggleSubagentActive = async (subagent) => {
    try {
      await api.put(`/ai-subagents/${subagent.id}`, { active: !subagent.active });
      await load();
    } catch (err) {
      toastError(err);
    }
  };

  const addMediaItem = (file) => {
    if (!file?.id) return;
    const items = subagentDialog?.config?.items || [];
    if (items.some((item) => Number(item.mediaFileId) === Number(file.id))) {
      toast.info("Este arquivo já está na lista.");
      return;
    }
    setSubConfig({
      items: [
        ...items,
        { mediaFileId: file.id, title: file.name || "", description: "", keywords: "", fileName: file.name, mimeType: file.mimeType },
      ],
    });
  };

  const updateMediaItem = (index, patch) => {
    const items = [...(subagentDialog?.config?.items || [])];
    items[index] = { ...items[index], ...patch };
    setSubConfig({ items });
  };

  const removeMediaItem = (index) => {
    const items = [...(subagentDialog?.config?.items || [])];
    items.splice(index, 1);
    setSubConfig({ items });
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" p={4}>
        <CircularProgress />
      </Box>
    );
  }

  const renderSubagentConfig = () => {
    const d = subagentDialog;
    if (!d) return null;
    const cfg = d.config || {};
    if (d.type === "scheduling") {
      return (
        <Grid container spacing={2}>
          <Grid item xs={12} md={6}>
            <FormControl variant="outlined" size="small" fullWidth>
              <InputLabel>Agenda usada</InputLabel>
              <Select value={cfg.scheduleId || ""} onChange={(e) => setSubConfig({ scheduleId: e.target.value })} label="Agenda usada">
                <MenuItem value=""><em>Selecione</em></MenuItem>
                {(meta.schedules || []).map((item) => (
                  <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>
                ))}
              </Select>
            </FormControl>
            <Typography variant="caption" color="textSecondary">
              Horários livres vêm do horário de trabalho e dos compromissos do responsável pela agenda.
            </Typography>
          </Grid>
          <Grid item xs={6} md={2}>
            <TextField label="Duração (min)" type="number" size="small" variant="outlined" fullWidth value={cfg.durationMinutes ?? 60} onChange={(e) => setSubConfig({ durationMinutes: e.target.value })} />
          </Grid>
          <Grid item xs={6} md={2}>
            <TextField label="Dias à frente" type="number" size="small" variant="outlined" fullWidth value={cfg.daysAhead ?? 14} onChange={(e) => setSubConfig({ daysAhead: e.target.value })} />
          </Grid>
          <Grid item xs={6} md={2}>
            <TextField label="Passo (min)" type="number" size="small" variant="outlined" fullWidth value={cfg.slotStepMinutes ?? 30} onChange={(e) => setSubConfig({ slotStepMinutes: e.target.value })} />
          </Grid>
          <Grid item xs={12}>
            <TextField label="Título padrão do compromisso" size="small" variant="outlined" fullWidth value={cfg.title || ""} onChange={(e) => setSubConfig({ title: e.target.value })} placeholder="Ex.: Consulta / Reunião comercial" />
          </Grid>
        </Grid>
      );
    }
    if (d.type === "media") {
      const items = cfg.items || [];
      return (
        <Box>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="body2" style={{ fontWeight: 600 }}>Arquivos que este subagente pode enviar</Typography>
            <Button size="small" variant="outlined" startIcon={<AttachFileIcon />} onClick={() => setMediaPickerOpen(true)}>
              Adicionar da Biblioteca de Mídia
            </Button>
          </Box>
          {items.length === 0 && (
            <Typography variant="caption" color="textSecondary">Nenhum arquivo. Adicione catálogos, tabelas, fotos e documentos.</Typography>
          )}
          {items.map((item, index) => (
            <Box key={`${item.mediaFileId}-${index}`} className={classes.mediaRow}>
              <TextField label="Título" size="small" variant="outlined" value={item.title || ""} onChange={(e) => updateMediaItem(index, { title: e.target.value })} helperText={item.fileName || ""} />
              <TextField label="Descrição" size="small" variant="outlined" value={item.description || ""} onChange={(e) => updateMediaItem(index, { description: e.target.value })} />
              <TextField label="Palavras-chave" size="small" variant="outlined" value={item.keywords || ""} onChange={(e) => updateMediaItem(index, { keywords: e.target.value })} placeholder="catálogo, preços, 2026" />
              <IconButton size="small" onClick={() => removeMediaItem(index)}><DeleteIcon fontSize="small" /></IconButton>
            </Box>
          ))}
          <Box mt={1} maxWidth={220}>
            <TextField label="Máx. arquivos por resposta" type="number" size="small" variant="outlined" fullWidth value={cfg.maxFilesPerReply ?? 3} onChange={(e) => setSubConfig({ maxFilesPerReply: e.target.value })} inputProps={{ min: 1, max: 5 }} />
          </Box>
        </Box>
      );
    }
    if (d.type === "language") {
      return (
        <Grid container spacing={2}>
          <Grid item xs={12} md={6}>
            <FormControl variant="outlined" size="small" fullWidth>
              <InputLabel>Idioma padrão</InputLabel>
              <Select value={cfg.targetLanguage || "pt-BR"} onChange={(e) => setSubConfig({ targetLanguage: e.target.value })} label="Idioma padrão">
                {(meta.languages || []).map((item) => (
                  <MenuItem key={item.key} value={item.key}>{item.name}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={6}>
            <FormControl variant="outlined" size="small" fullWidth>
              <InputLabel>Modo</InputLabel>
              <Select value={cfg.mode || "fixed"} onChange={(e) => setSubConfig({ mode: e.target.value })} label="Modo">
                <MenuItem value="fixed">Sempre no idioma padrão</MenuItem>
                <MenuItem value="follow_customer">Seguir o idioma do cliente (padrão quando não detectado)</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12}>
            <Typography variant="caption" color="textSecondary">
              Revisa a resposta antes do envio: se sair em outro idioma, reescreve mantendo sentido e tom.
            </Typography>
          </Grid>
        </Grid>
      );
    }
    if (d.type === "fact_check") {
      return (
        <Grid container spacing={2}>
          <Grid item xs={12} md={6}>
            <FormControl variant="outlined" size="small" fullWidth>
              <InputLabel>Rigor</InputLabel>
              <Select value={cfg.strictness || "medium"} onChange={(e) => setSubConfig({ strictness: e.target.value })} label="Rigor">
                <MenuItem value="low">Baixo (só invenções claras de preço, prazo ou ação)</MenuItem>
                <MenuItem value="medium">Médio (recomendado)</MenuItem>
                <MenuItem value="high">Alto (qualquer dado sem base no contexto)</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={6}>
            <FormControlLabel
              control={<Switch color="primary" checked={cfg.rewrite !== false} onChange={(e) => setSubConfig({ rewrite: e.target.checked })} />}
              label="Corrigir a resposta automaticamente (senão, só registra no log)"
            />
          </Grid>
        </Grid>
      );
    }
    // custom
    return (
      <Grid container spacing={2}>
        <Grid item xs={12}>
          <FormControl variant="outlined" size="small" fullWidth>
            <InputLabel shrink>Ferramentas de leitura (no Copiloto)</InputLabel>
            <Select
              multiple
              notched
              displayEmpty
              value={d.toolNames || []}
              onChange={(e) => setSub({ toolNames: e.target.value })}
              label="Ferramentas de leitura (no Copiloto)"
              renderValue={(selected) => (selected.length ? selected.join(", ") : "Nenhuma (só instruções)")}
            >
              {(meta.copilotTools || []).map((tool) => (
                <MenuItem key={tool.name} value={tool.name}>
                  <Checkbox size="small" checked={(d.toolNames || []).includes(tool.name)} />
                  <Box>
                    <Typography variant="body2">{tool.name}</Typography>
                    <Typography variant="caption" color="textSecondary">{String(tool.description || "").slice(0, 110)}</Typography>
                  </Box>
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <Typography variant="caption" color="textSecondary">
            No agente interno o subagente personalizado responde ao cliente só com as instruções e o contexto. No Copiloto ele pode consultar as ferramentas marcadas.
          </Typography>
        </Grid>
      </Grid>
    );
  };

  return (
    <Box className={classes.root}>
      <Tabs value={tab} onChange={(_, value) => setTab(value)} indicatorColor="primary" textColor="primary">
        <Tab label={`Habilidades (${skills.length})`} style={{ textTransform: "none", fontWeight: 700 }} />
        <Tab label={`Subagentes (${subagents.length})`} style={{ textTransform: "none", fontWeight: 700 }} />
      </Tabs>

      {tab === 0 && (
        <>
          <Paper className={classes.section}>
            <Typography className={classes.title}>Templates prontos</Typography>
            <Typography variant="body2" color="textSecondary">
              Instale um template para criar uma habilidade editável da empresa. Depois, anexe-a aos agentes (aba "Habilidades & Subagentes" do editor) ou ao Copiloto (Configurações).
            </Typography>
            <Box className={classes.templatesGrid}>
              {templates.map((template) => (
                <Box key={template.key} className={classes.templateCard}>
                  <Box display="flex" justifyContent="space-between" alignItems="flex-start" style={{ gap: 8 }}>
                    <Typography variant="subtitle2" style={{ fontWeight: 700 }}>{template.name}</Typography>
                    <Chip size="small" label={template.categoryLabel} />
                  </Box>
                  <Typography variant="caption" color="textSecondary">{template.description}</Typography>
                  <Box className={classes.chipRow}>
                    {(template.scope || []).map((scope) => (
                      <Chip key={scope} size="small" variant="outlined" label={SCOPE_LABELS[scope]} />
                    ))}
                  </Box>
                  <Box mt="auto">
                    {template.installedSkillId ? (
                      <Chip size="small" color="primary" label="Instalada" />
                    ) : (
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={installing[template.key] ? <CircularProgress size={14} /> : <GetAppIcon />}
                        disabled={!isAdmin || Boolean(installing[template.key])}
                        onClick={() => handleInstall(template)}
                      >
                        Instalar
                      </Button>
                    )}
                  </Box>
                </Box>
              ))}
            </Box>
          </Paper>

          <Paper className={classes.section}>
            <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" style={{ gap: 8 }}>
              <Box>
                <Typography className={classes.title}>Habilidades da empresa</Typography>
                <Typography variant="body2" color="textSecondary">Instruções que a IA segue ao responder. Edite à vontade.</Typography>
              </Box>
              {isAdmin && (
                <Button variant="contained" color="primary" startIcon={<AddIcon />} onClick={() => setSkillDialog({ ...EMPTY_SKILL })}>
                  Nova habilidade
                </Button>
              )}
            </Box>
            {skills.length === 0 ? (
              <Typography variant="body2" color="textSecondary" style={{ marginTop: 12 }}>Nenhuma habilidade ainda. Instale um template ou crie a sua.</Typography>
            ) : (
              <TableContainer style={{ marginTop: 12 }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Nome</TableCell>
                      <TableCell>Categoria</TableCell>
                      <TableCell>Onde vale</TableCell>
                      <TableCell>Ativa</TableCell>
                      <TableCell align="right">Ações</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {skills.map((skill) => (
                      <TableRow key={skill.id} hover>
                        <TableCell>
                          <Typography variant="body2" style={{ fontWeight: 600 }}>{skill.name}</Typography>
                          <Typography variant="caption" color="textSecondary">{String(skill.description || "").slice(0, 120)}</Typography>
                        </TableCell>
                        <TableCell><Chip size="small" label={skill.categoryLabel} /></TableCell>
                        <TableCell>
                          <Box className={classes.chipRow}>
                            {(skill.scope || []).map((scope) => <Chip key={scope} size="small" variant="outlined" label={SCOPE_LABELS[scope]} />)}
                          </Box>
                        </TableCell>
                        <TableCell>
                          <Switch size="small" color="primary" checked={skill.active} disabled={!isAdmin} onChange={() => toggleSkillActive(skill)} />
                        </TableCell>
                        <TableCell align="right">
                          <Tooltip title="Editar"><span><IconButton size="small" disabled={!isAdmin} onClick={() => setSkillDialog({ ...EMPTY_SKILL, ...skill })}><EditIcon fontSize="small" /></IconButton></span></Tooltip>
                          <Tooltip title="Excluir"><span><IconButton size="small" disabled={!isAdmin} onClick={() => handleDeleteSkill(skill)} style={{ color: "#dc2626" }}><DeleteIcon fontSize="small" /></IconButton></span></Tooltip>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Paper>
        </>
      )}

      {tab === 1 && (
        <>
          <Paper className={classes.section}>
            <Typography className={classes.title}>Criar subagente</Typography>
            <Typography variant="body2" color="textSecondary">
              O orquestrador (agente interno ou Copiloto) chama o especialista quando o assunto é dele. Idioma e Anti-alucinação revisam toda resposta antes do envio.
            </Typography>
            <Box className={classes.typeGrid}>
              {(meta.types || []).map((type) => (
                <Box key={type.key} className={classes.templateCard}>
                  <Typography variant="subtitle2" style={{ fontWeight: 700 }}>{type.name}</Typography>
                  <Typography variant="caption" color="textSecondary">{type.description}</Typography>
                  <Box className={classes.chipRow}>
                    {(type.scope || []).map((scope) => <Chip key={scope} size="small" variant="outlined" label={SCOPE_LABELS[scope]} />)}
                  </Box>
                  <Box mt="auto">
                    <Button size="small" variant="outlined" startIcon={<AddIcon />} disabled={!isAdmin} onClick={() => openNewSubagent(type.key)}>
                      Criar
                    </Button>
                  </Box>
                </Box>
              ))}
            </Box>
          </Paper>

          <Paper className={classes.section}>
            <Typography className={classes.title}>Subagentes da empresa</Typography>
            {subagents.length === 0 ? (
              <Typography variant="body2" color="textSecondary" style={{ marginTop: 12 }}>Nenhum subagente ainda.</Typography>
            ) : (
              <TableContainer style={{ marginTop: 12 }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Nome</TableCell>
                      <TableCell>Tipo</TableCell>
                      <TableCell>Configuração</TableCell>
                      <TableCell>Onde vale</TableCell>
                      <TableCell>Ativo</TableCell>
                      <TableCell align="right">Ações</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {subagents.map((subagent) => {
                      const cfg = subagent.config || {};
                      const summary =
                        subagent.type === "scheduling"
                          ? `Agenda: ${(meta.schedules || []).find((s) => Number(s.id) === Number(cfg.scheduleId))?.name || "não definida"} • ${cfg.durationMinutes || 60} min`
                          : subagent.type === "media"
                            ? `${(cfg.items || []).length} arquivo(s)`
                            : subagent.type === "language"
                              ? `${(meta.languages || []).find((l) => l.key === cfg.targetLanguage)?.name || cfg.targetLanguage} • ${cfg.mode === "follow_customer" ? "segue o cliente" : "fixo"}`
                              : subagent.type === "fact_check"
                                ? `rigor ${cfg.strictness || "medium"}${cfg.rewrite === false ? " • só registra" : " • corrige"}`
                                : `${(subagent.toolNames || []).length} ferramenta(s)`;
                      return (
                        <TableRow key={subagent.id} hover>
                          <TableCell>
                            <Typography variant="body2" style={{ fontWeight: 600 }}>{subagent.name}</Typography>
                            <Typography variant="caption" color="textSecondary">chave: {subagent.key}</Typography>
                          </TableCell>
                          <TableCell><Chip size="small" label={subagent.typeLabel} /></TableCell>
                          <TableCell><Typography variant="caption">{summary}</Typography></TableCell>
                          <TableCell>
                            <Box className={classes.chipRow}>
                              {(subagent.scope || []).map((scope) => <Chip key={scope} size="small" variant="outlined" label={SCOPE_LABELS[scope]} />)}
                            </Box>
                          </TableCell>
                          <TableCell>
                            <Switch size="small" color="primary" checked={subagent.active} disabled={!isAdmin} onChange={() => toggleSubagentActive(subagent)} />
                          </TableCell>
                          <TableCell align="right">
                            <Tooltip title="Editar"><span><IconButton size="small" disabled={!isAdmin} onClick={() => openEditSubagent(subagent)}><EditIcon fontSize="small" /></IconButton></span></Tooltip>
                            <Tooltip title="Excluir"><span><IconButton size="small" disabled={!isAdmin} onClick={() => handleDeleteSubagent(subagent)} style={{ color: "#dc2626" }}><DeleteIcon fontSize="small" /></IconButton></span></Tooltip>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Paper>
        </>
      )}

      {/* Dialog: habilidade */}
      <Dialog open={Boolean(skillDialog)} onClose={() => setSkillDialog(null)} fullWidth maxWidth="md">
        <DialogTitle>{skillDialog?.id ? "Editar habilidade" : "Nova habilidade"}</DialogTitle>
        <DialogContent>
          {skillDialog && (
            <Grid container spacing={2}>
              <Grid item xs={12} md={8}>
                <TextField label="Nome" variant="outlined" size="small" fullWidth value={skillDialog.name} onChange={(e) => setSkillDialog({ ...skillDialog, name: e.target.value })} inputProps={{ maxLength: 120 }} />
              </Grid>
              <Grid item xs={12} md={4}>
                <FormControl variant="outlined" size="small" fullWidth>
                  <InputLabel>Categoria</InputLabel>
                  <Select value={skillDialog.category || "custom"} onChange={(e) => setSkillDialog({ ...skillDialog, category: e.target.value })} label="Categoria">
                    {Object.entries(categories).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12}>
                <TextField label="Descrição curta" variant="outlined" size="small" fullWidth value={skillDialog.description || ""} onChange={(e) => setSkillDialog({ ...skillDialog, description: e.target.value })} inputProps={{ maxLength: 500 }} />
              </Grid>
              <Grid item xs={12}>
                <TextField label="Instruções (o que a IA deve fazer)" variant="outlined" fullWidth multiline minRows={5} value={skillDialog.instructions} onChange={(e) => setSkillDialog({ ...skillDialog, instructions: e.target.value })} inputProps={{ maxLength: 6000 }} helperText="Frases curtas e objetivas. Ex.: 'Nunca ofereça desconto. Se pedirem, encaminhe para a equipe.'" />
              </Grid>
              <Grid item xs={12}>
                <TextField label="Exemplos (opcional)" variant="outlined" fullWidth multiline minRows={3} value={skillDialog.examples || ""} onChange={(e) => setSkillDialog({ ...skillDialog, examples: e.target.value })} inputProps={{ maxLength: 4000 }} helperText="Exemplos de pergunta e resposta ideais." />
              </Grid>
              <Grid item xs={12} md={8}>
                <Typography variant="body2" style={{ fontWeight: 600 }}>Onde esta habilidade pode ser usada</Typography>
                <ScopeCheckboxes value={skillDialog.scope} onChange={(scope) => setSkillDialog({ ...skillDialog, scope })} />
              </Grid>
              <Grid item xs={12} md={4}>
                <FormControlLabel control={<Switch color="primary" checked={skillDialog.active !== false} onChange={(e) => setSkillDialog({ ...skillDialog, active: e.target.checked })} />} label="Ativa" />
              </Grid>
            </Grid>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSkillDialog(null)}>Cancelar</Button>
          <Button variant="contained" color="primary" disabled={savingSkill} onClick={handleSaveSkill} startIcon={savingSkill ? <CircularProgress size={14} /> : null}>Salvar</Button>
        </DialogActions>
      </Dialog>

      {/* Dialog: subagente */}
      <Dialog open={Boolean(subagentDialog)} onClose={() => setSubagentDialog(null)} fullWidth maxWidth="md">
        <DialogTitle>{subagentDialog?.id ? "Editar subagente" : `Novo subagente: ${typeMeta[subagentDialog?.type]?.name || ""}`}</DialogTitle>
        <DialogContent>
          {subagentDialog && (
            <Grid container spacing={2}>
              <Grid item xs={12} md={8}>
                <TextField label="Nome" variant="outlined" size="small" fullWidth value={subagentDialog.name} onChange={(e) => setSub({ name: e.target.value })} inputProps={{ maxLength: 120 }} />
              </Grid>
              <Grid item xs={12} md={4}>
                <FormControlLabel control={<Switch color="primary" checked={subagentDialog.active !== false} onChange={(e) => setSub({ active: e.target.checked })} />} label="Ativo" />
              </Grid>
              <Grid item xs={12}>
                <TextField label="Descrição (o orquestrador usa para decidir quando chamar)" variant="outlined" size="small" fullWidth value={subagentDialog.description || ""} onChange={(e) => setSub({ description: e.target.value })} inputProps={{ maxLength: 500 }} />
              </Grid>
              <Grid item xs={12}>
                <TextField label="Instruções do especialista (opcional)" variant="outlined" fullWidth multiline minRows={3} value={subagentDialog.instructions || ""} onChange={(e) => setSub({ instructions: e.target.value })} inputProps={{ maxLength: 6000 }} />
              </Grid>
              <Grid item xs={12}>{renderSubagentConfig()}</Grid>
              <Grid item xs={12}>
                <Typography variant="body2" style={{ fontWeight: 600 }}>Onde este subagente pode ser usado</Typography>
                <ScopeCheckboxes value={subagentDialog.scope} onChange={(scope) => setSub({ scope })} allowed={typeMeta[subagentDialog.type]?.scope || ["agent", "copilot"]} />
              </Grid>
            </Grid>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSubagentDialog(null)}>Cancelar</Button>
          <Button variant="contained" color="primary" disabled={savingSubagent} onClick={handleSaveSubagent} startIcon={savingSubagent ? <CircularProgress size={14} /> : null}>Salvar</Button>
        </DialogActions>
      </Dialog>

      <MediaDrivePickerModal
        open={mediaPickerOpen}
        onClose={() => setMediaPickerOpen(false)}
        title="Escolher arquivo para o subagente"
        onSelect={(file) => {
          addMediaItem(file);
          setMediaPickerOpen(false);
        }}
      />
    </Box>
  );
};

export default AiSkillsPanel;
