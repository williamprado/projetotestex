import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import * as Yup from "yup";
import { Formik, Form, Field } from "formik";
import { toast } from "react-toastify";
import { Dialog, DialogContent, DialogTitle, DialogActions, Button, TextField, Select, MenuItem, FormControl, InputLabel, Chip, Box, Typography, Tabs, Tab, Paper, Grid, Tooltip, IconButton, Switch, FormControlLabel, FormHelperText } from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import { MdSmartToy } from "react-icons/md";
import SaveIcon from '@mui/icons-material/Save';
import CancelIcon from '@mui/icons-material/Cancel';
import ImageIcon from "@material-ui/icons/Image";
import LinkIcon from "@material-ui/icons/Link";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import FileCopyIcon from "@material-ui/icons/FileCopy";
import OpenInNewIcon from "@material-ui/icons/OpenInNew";
import LibraryBooksIcon from "@material-ui/icons/LibraryBooks";
import api from "../../services/api";
import { getBackendUrl } from "../../config";
import toastError from "../../errors/toastError";
import { flowBuilderSelectMenuProps } from "../../utils/flowBuilderMenuProps";

// Componente Error Boundary simples
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error("Erro no modal:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <Dialog open={this.props.open} onClose={this.props.close}>
          <DialogTitle>Erro</DialogTitle>
          <DialogContent>
            <Typography>Ocorreu um erro ao carregar o formulário. Tente novamente.</Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={this.props.close}>Fechar</Button>
          </DialogActions>
        </Dialog>
      );
    }

    return this.props.children;
  }
}

const useStyles = makeStyles((theme) => ({
  root: {
    "& .MuiDialog-paper": {
      minWidth: "700px",
      maxWidth: "900px"
    }
  },
  formControl: {
    margin: theme.spacing(1),
    minWidth: "200px"
  },
  chips: {
    display: "flex",
    flexWrap: "wrap",
    gap: theme.spacing(0.5),
    marginTop: theme.spacing(1)
  },
  chip: {
    margin: theme.spacing(0.25)
  },
  providerChip: {
    marginBottom: theme.spacing(2)
  },
  dialogTitle: {
    backgroundColor: "#3f51b5",
    color: "white",
    textAlign: "center",
    fontSize: "24px",
    fontWeight: "bold",
  },
  btnWrapper: {
    position: "relative",
  },
  tabPanel: {
    padding: theme.spacing(2),
    minHeight: "400px"
  },
  tabContent: {
    marginTop: theme.spacing(2)
  },
  promptField: {
    "& .MuiOutlinedInput-root": {
      minHeight: "200px",
      direction: "ltr !important",
      textAlign: "left !important",
      unicodeBidi: "normal !important"
    },
    "& .MuiOutlinedInput-input": {
      direction: "ltr !important",
      textAlign: "left !important",
      unicodeBidi: "normal !important"
    },
    "& .MuiInputBase-inputMultiline": {
      direction: "ltr !important",
      textAlign: "left !important",
      unicodeBidi: "normal !important"
    },
    "& .MuiInputBase-input": {
      direction: "ltr !important",
      textAlign: "left !important",
      unicodeBidi: "normal !important"
    },
    "& textarea": {
      direction: "ltr !important",
      textAlign: "left !important",
      unicodeBidi: "normal !important"
    }
  }
}));

// Mesmos padroes de conversa do Agente de IA: respostas divididas e
// digitando simulado. O no nascia sem nada disso e mandava textao.
const DEFAULT_DIRECT_CONFIG = {
  splitMessagesEnabled: true,
  maxMessagesPerReply: 3,
  maxCharsPerMessage: 300,
  typingSimulationEnabled: true,
  typingDelayMinMs: 800,
  typingDelayMaxMs: 2500
};

const FlowBuilderAddDirectOpenAIModal = ({ open, onSave, data, close }) => {
  const classes = useStyles();
  const [activeModal, setActiveModal] = useState(false);
  const [labels, setLabels] = useState({
    title: "Configurar Agente de IA Direto",
    btn: "Salvar",
  });
  const [tabValue, setTabValue] = useState(0);
  
  const [config, setConfig] = useState({
    promptId: "",
    aiUsageMode: "system",
    provider: "gemini",
    apiKey: "",
    model: "",
    prompt: "Você é um assistente de IA útil e amigável.",
    temperature: 0.7,
    maxTokens: 1000,
    toolsEnabled: [],
    knowledgeBase: [],
    config: DEFAULT_DIRECT_CONFIG
  });

  // Agentes salvos da empresa (tela Agente de IA). Escolher um aqui faz o no
  // usar prompt, ferramentas, conhecimento e configuracao daquele agente, sem
  // duplicar nada no fluxo.
  const [savedAgents, setSavedAgents] = useState([]);
  useEffect(() => {
    if (!open) return;
    api.get("/prompt")
      .then(({ data: res }) => setSavedAgents(Array.isArray(res?.prompts) ? res.prompts : []))
      .catch(() => setSavedAgents([]));
  }, [open]);

  const [knowledgeUploading, setKnowledgeUploading] = useState(false);
  const imageInputRef = useRef(null);
  const [linkForm, setLinkForm] = useState({ title: "", url: "" });

  const backendBaseUrl = useMemo(() => {
    const url = getBackendUrl();
    if (!url) return "";
    return url.replace(/\/+$/, "");
  }, []);

  const buildPublicUrl = useCallback(
    (path = "") => {
      if (!path) return "";
      if (path.startsWith("http://") || path.startsWith("https://")) {
        return path;
      }
      const sanitized = path.replace(/^\/+/, "");
      if (!backendBaseUrl) {
        return sanitized.startsWith("public/")
          ? `/${sanitized}`
          : `/public/${sanitized}`;
      }
      if (sanitized.startsWith("public/")) {
        return `${backendBaseUrl}/${sanitized}`;
      }
      return `${backendBaseUrl}/public/${sanitized}`;
    },
    [backendBaseUrl]
  );

  const resolveKnowledgeUrl = useCallback(
    (item) => {
      if (!item) return "";
      if (item.url) return buildPublicUrl(item.url);
      if (item.path) return buildPublicUrl(item.path);
      return "";
    },
    [buildPublicUrl]
  );

  const inferKnowledgeType = useCallback((item) => {
    if (item?.type) return item.type;
    const reference = `${item?.title || ""} ${item?.url || ""} ${item?.path || ""}`.toLowerCase();
    if (/\.(png|jpe?g|gif|bmp|webp|svg)$/.test(reference)) return "image";
    if (/\.pdf$/.test(reference)) return "pdf";
    return "link";
  }, []);

  const handleCopyToClipboard = useCallback(async (text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Link copiado!");
    } catch (err) {
      console.error(err);
      toastError("Não foi possível copiar o link.");
    }
  }, []);

  const uploadKnowledgeFile = useCallback(async (file) => {
    if (!file) return "";
    setKnowledgeUploading(true);
    const formData = new FormData();
    formData.append("medias", file);

    try {
      const { data } = await api.post("/flowbuilder/content", formData, {
        headers: {
          "Content-Type": "multipart/form-data"
        }
      });

      if (Array.isArray(data)) {
        return data[0];
      }

      if (typeof data === "string") {
        return data;
      }

      return data?.url || data?.path || "";
    } catch (err) {
      console.error(err);
      toastError(err);
      return "";
    } finally {
      setKnowledgeUploading(false);
    }
  }, []);

  const handleKnowledgeFileAdd = useCallback(async (file, type, values, setFieldValue) => {
    if (!file) return;
    const storedPath = await uploadKnowledgeFile(file);

    if (!storedPath) {
      toast.error("Não foi possível enviar o arquivo.");
      return;
    }

    const resource = {
      id: `${type}-${Date.now()}-${file.name}`,
      type,
      title: file.name,
      path: storedPath,
      size: file.size,
      mimeType: file.type,
      createdAt: new Date().toISOString()
    };

    const nextKnowledge = [...(values.knowledgeBase || []), resource];
    setFieldValue("knowledgeBase", nextKnowledge);
    toast.success("Arquivo adicionado à base de conhecimento!");
  }, [uploadKnowledgeFile]);

  const handleRemoveKnowledge = useCallback((resourceIndex, values, setFieldValue) => {
    const current = values.knowledgeBase || [];
    const next = current.filter((_, index) => index !== resourceIndex);
    setFieldValue("knowledgeBase", next);
  }, []);

  const isValidUrl = useCallback((url) => {
    try {
      new URL(url);
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleAddLinkResource = useCallback((values, setFieldValue) => {
    if (!linkForm.title.trim() || !linkForm.url.trim()) {
      toast.error("Informe o título e o link.");
      return;
    }

    if (!isValidUrl(linkForm.url.trim())) {
      toast.error("Informe um link válido (https://...).");
      return;
    }

    const resource = {
      id: `link-${Date.now()}`,
      type: "link",
      title: linkForm.title.trim(),
      url: linkForm.url.trim(),
      createdAt: new Date().toISOString()
    };

    const next = [...(values.knowledgeBase || []), resource];
    setFieldValue("knowledgeBase", next);
    setLinkForm({ title: "", url: "" });
    toast.success("Link adicionado à base de conhecimento!");
  }, [isValidUrl, linkForm]);

  const handleLinkInputChange = useCallback(
    field => event => {
      const value = event?.target?.value ?? "";
      setLinkForm(prev => ({ ...prev, [field]: value }));
    },
    []
  );

  const handleTabChange = (event, newValue) => {
    setTabValue(newValue);
  };

  const TabPanel = ({ children, value, index }) => {
    return (
      <div
        role="tabpanel"
        hidden={value !== index}
        id={`simple-tabpanel-${index}`}
        aria-labelledby={`simple-tab-${index}`}
      >
        {value === index && (
          <Box className={classes.tabPanel}>
            {children}
          </Box>
        )}
      </div>
    );
  };

  const availableTools = [
    "call_flow_builder",
    "transferir_fila",
    "adicionar_tag", 
    "transferir_usuario",
    "enviar_produto",
    "executar_ferramenta",
    "curtir_mensagem",
    "enviar_arquivo_contato",
    "enviar_emoji",
    "ver_horario_empresa",
    "listar_agendamentos",
    "criar_agendamento",
    "atualizar_agendamento",
    "ver_info_contato",
    "atualizar_info_contato",
    "listar_grupos",
    "enviar_mensagem_grupo"
  ];

  const openaiModels = ["gpt-4o", "gpt-4", "gpt-3.5-turbo"];
  const geminiModels = [
    { value: "gemini-2.0-flash", label: "Gemini 2.0 Flash", free: true },
    { value: "gemini-2.0-flash-lite", label: "Gemini 2.0 Flash-Lite", free: false },
    { value: "gemini-1.5-flash", label: "Gemini 1.5 Flash", free: false },
    { value: "gemini-1.5-flash-8b", label: "Gemini 1.5 Flash-8B", free: false },
    { value: "gemini-1.5-pro", label: "Gemini 1.5 Pro", free: false },
    { value: "gemini-2.5-flash", label: "Gemini 2.5 Flash", free: false },
    { value: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite", free: false }
  ];

  useEffect(() => {
    if (open === "edit") {
      setLabels({
        title: "Editar Agente de IA Direto",
        btn: "Salvar",
      });
      const current = data?.data || {};
      try {
        // Validar e limitar o prompt para evitar problemas
        const promptValue = current.prompt || "Você é um assistente de IA útil e amigável.";
        const safePrompt = typeof promptValue === 'string' && promptValue.length <= 5000 
          ? promptValue 
          : promptValue.substring(0, 5000);
        
        setConfig({
          promptId: current.promptId ? String(current.promptId) : "",
          // No salvo antes desta versao: quem tinha chave propria continua em
          // "own"; quem nao tinha passa a usar creditos do sistema.
          aiUsageMode: current.aiUsageMode || (current.apiKey ? "own" : "system"),
          provider: current.provider || "gemini",
          apiKey: current.apiKey || "",
          model: current.model || "",
          prompt: safePrompt,
          temperature: current.temperature || 0.7,
          maxTokens: current.maxTokens || 1000,
          toolsEnabled: current.toolsEnabled || [],
          knowledgeBase: current.knowledgeBase || [],
          config: { ...DEFAULT_DIRECT_CONFIG, ...(current.config || {}) }
        });
      } catch (error) {
        console.error("Erro ao carregar configuração:", error);
        // Fallback para configuração padrão
        setConfig({
          promptId: "",
          aiUsageMode: "system",
          provider: "gemini",
          apiKey: "",
          model: "",
          prompt: "Você é um assistente de IA útil e amigável.",
          temperature: 0.7,
          maxTokens: 1000,
          toolsEnabled: [],
          knowledgeBase: [],
          config: DEFAULT_DIRECT_CONFIG
        });
      }
      setActiveModal(true);
    } else if (open === "create") {
      setLabels({
        title: "Adicionar Agente de IA Direto",
        btn: "Salvar",
      });
      setConfig({
        promptId: "",
        aiUsageMode: "system",
        provider: "gemini",
        apiKey: "",
        model: "gemini-2.0-flash",
        prompt: "Você é um assistente de IA útil e amigável.",
        temperature: 0.7,
        maxTokens: 1000,
        toolsEnabled: [],
        knowledgeBase: [],
        config: DEFAULT_DIRECT_CONFIG
      });
      setActiveModal(true);
    }

    return () => {
      // Cleanup
    };
  }, [open, data]);

  const handleClose = () => {
    close(null);
    setActiveModal(false);
  };

  const handleToolToggle = (tool) => {
    setConfig(prev => ({
      ...prev,
      toolsEnabled: prev.toolsEnabled.includes(tool)
        ? prev.toolsEnabled.filter(t => t !== tool)
        : [...prev.toolsEnabled, tool]
    }));
  };

  const handleSave = (values) => {
    handleClose();
    onSave({
      ...values
    });
  };

  const isGemini = config.provider === "gemini";
  const availableModels = isGemini ? geminiModels : openaiModels;

  return (
    <ErrorBoundary open={activeModal} close={handleClose}>
      <Dialog open={activeModal} onClose={handleClose} className={classes.root} maxWidth="md" fullWidth>
        <DialogTitle className={classes.dialogTitle}>
          <Box display="flex" alignItems="center" justifyContent="center">
            <MdSmartToy style={{ marginRight: 8 }} />
            {labels.title}
          </Box>
        </DialogTitle>
        <DialogContent>
          <Formik
            initialValues={config}
            enableReinitialize={true}
            onSubmit={(values, actions) => {
              handleSave(values);
              actions.setSubmitting(false);
            }}
          >
            {({ values, setFieldValue, submitForm }) => (
              <Form style={{ width: "100%" }}>
                <Tabs value={tabValue} onChange={handleTabChange} aria-label="Configurações do Agente IA">
                  <Tab label="1. Prompt de Sistema" />
                  <Tab label="2. Provider e Configurações" />
                  <Tab label="3. Ferramentas Habilitadas" />
                  <Tab label="4. Base de Conhecimento" />
                </Tabs>

          {/* Aba 1: Prompt de Sistema */}
          <TabPanel value={tabValue} index={0}>
            <Box className={classes.tabContent}>
              <FormControl className={classes.formControl} fullWidth>
                <InputLabel>Agente salvo (opcional)</InputLabel>
                <Select
                  value={values.promptId || ""}
                  onChange={e => setFieldValue("promptId", e.target.value)}
                  label="Agente salvo (opcional)"
                  MenuProps={flowBuilderSelectMenuProps}
                >
                  <MenuItem value="">Configurar aqui no fluxo</MenuItem>
                  {savedAgents.map(agent => (
                    <MenuItem key={agent.id} value={String(agent.id)}>
                      {agent.name}
                    </MenuItem>
                  ))}
                </Select>
                <FormHelperText>
                  {values.promptId
                    ? "O nó usa o prompt, as ferramentas, o conhecimento e a configuração de conversa desse agente. As abas abaixo ficam sem efeito."
                    : "Escolha um agente da tela Agente de IA para reaproveitar tudo o que já está configurado nele, ou configure aqui."}
                </FormHelperText>
              </FormControl>

              <Field
                as={TextField}
                label="Prompt do Sistema"
                name="prompt"
                disabled={Boolean(values.promptId)}
                multiline
                rows={18}
                fullWidth
                variant="outlined"
                margin="dense"
                className={classes.formControl}
                InputProps={{
                  style: { minHeight: 260 }
                }}
              />
              <Typography variant="body2" color="textSecondary" style={{ marginTop: 16 }}>
                O prompt define como a IA deve se comportar, seu tom, personalidade e limitações. Seja específico para obter melhores resultados.
              </Typography>
            </Box>
          </TabPanel>

          {/* Aba 2: Provider e Configurações */}
          <TabPanel value={tabValue} index={1}>
            <Box className={classes.tabContent}>
              {values.promptId ? (
                <Typography variant="body2" color="textSecondary" style={{ marginBottom: 16 }}>
                  Provedor, modelo, créditos e mensagens humanizadas vêm do agente salvo escolhido na aba 1.
                </Typography>
              ) : null}

              <FormControl className={classes.formControl} fullWidth disabled={Boolean(values.promptId)}>
                <InputLabel>Como consumir IA</InputLabel>
                <Select
                  value={values.aiUsageMode || "system"}
                  onChange={e => setFieldValue("aiUsageMode", e.target.value)}
                  label="Como consumir IA"
                  MenuProps={flowBuilderSelectMenuProps}
                >
                  <MenuItem value="system">Usar créditos do sistema (provedor e modelo gerenciados)</MenuItem>
                  <MenuItem value="own">Usar minha API key</MenuItem>
                </Select>
                <FormHelperText>
                  {values.aiUsageMode === "own"
                    ? "Cada resposta usa a chave informada abaixo e não consome créditos."
                    : "Cada resposta consome 1 crédito da empresa. Provedor e modelo são os da configuração central."}
                </FormHelperText>
              </FormControl>

              {values.aiUsageMode === "own" && !values.promptId && (
                <>
                  <FormControl className={classes.formControl} fullWidth>
                    <InputLabel>Provider</InputLabel>
                    <Field
                      as={Select}
                      name="provider"
                      label="Provider"
                      MenuProps={flowBuilderSelectMenuProps}
                    >
                      <MenuItem value="openai">OpenAI</MenuItem>
                      <MenuItem value="gemini">Gemini</MenuItem>
                    </Field>
                  </FormControl>

                  <Field
                    as={TextField}
                    label="API Key"
                    name="apiKey"
                    type="password"
                    fullWidth
                    className={classes.formControl}
                    helperText="Chave da API do provedor"
                  />

                  <FormControl className={classes.formControl}>
                    <InputLabel>Model</InputLabel>
                    <Field
                      as={Select}
                      name="model"
                      label="Model"
                      MenuProps={flowBuilderSelectMenuProps}
                    >
                      {(values.provider === "gemini" ? geminiModels : openaiModels.map(m => ({ value: m, label: m }))).map(model => (
                        <MenuItem key={model.value || model} value={model.value || model}>
                          {model.label || model}
                        </MenuItem>
                      ))}
                    </Field>
                  </FormControl>
                </>
              )}

              {!values.promptId && (
                <Paper variant="outlined" style={{ padding: 12, marginTop: 8, marginBottom: 8 }}>
                  <Typography variant="subtitle2" style={{ fontWeight: 700 }}>
                    Mensagens humanizadas
                  </Typography>
                  <FormControlLabel
                    control={
                      <Switch
                        color="primary"
                        checked={values.config?.splitMessagesEnabled !== false}
                        onChange={e => setFieldValue("config", { ...(values.config || {}), splitMessagesEnabled: e.target.checked })}
                      />
                    }
                    label="Dividir respostas longas em mensagens menores"
                  />
                  {values.config?.splitMessagesEnabled !== false && (
                    <Box display="flex" style={{ gap: 12 }}>
                      <TextField
                        label="Máx. mensagens por resposta"
                        type="number"
                        size="small"
                        variant="outlined"
                        value={values.config?.maxMessagesPerReply ?? 3}
                        onChange={e => setFieldValue("config", { ...(values.config || {}), maxMessagesPerReply: Number(e.target.value) })}
                        inputProps={{ min: 1, max: 10 }}
                      />
                      <TextField
                        label="Máx. chars por mensagem"
                        type="number"
                        size="small"
                        variant="outlined"
                        value={values.config?.maxCharsPerMessage ?? 300}
                        onChange={e => setFieldValue("config", { ...(values.config || {}), maxCharsPerMessage: Number(e.target.value) })}
                        inputProps={{ min: 100, max: 2000 }}
                      />
                    </Box>
                  )}
                  <FormControlLabel
                    control={
                      <Switch
                        color="primary"
                        checked={values.config?.typingSimulationEnabled !== false}
                        onChange={e => setFieldValue("config", { ...(values.config || {}), typingSimulationEnabled: e.target.checked })}
                      />
                    }
                    label="Simular digitando entre mensagens"
                  />
                  {values.config?.typingSimulationEnabled !== false && (
                    <Box display="flex" style={{ gap: 12 }}>
                      <TextField
                        label="Delay mínimo (ms)"
                        type="number"
                        size="small"
                        variant="outlined"
                        value={values.config?.typingDelayMinMs ?? 800}
                        onChange={e => setFieldValue("config", { ...(values.config || {}), typingDelayMinMs: Number(e.target.value) })}
                        inputProps={{ min: 200, max: 5000 }}
                      />
                      <TextField
                        label="Delay máximo (ms)"
                        type="number"
                        size="small"
                        variant="outlined"
                        value={values.config?.typingDelayMaxMs ?? 2500}
                        onChange={e => setFieldValue("config", { ...(values.config || {}), typingDelayMaxMs: Number(e.target.value) })}
                        inputProps={{ min: 500, max: 10000 }}
                      />
                    </Box>
                  )}
                </Paper>
              )}

              <Box display="flex" gap={2}>
                <Field
                  as={TextField}
                  label="Temperature"
                  name="temperature"
                  type="number"
                  inputProps={{ min: 0, max: 2, step: 0.1 }}
                  className={classes.formControl}
                  helperText="0-2 (mais criativo)"
                />
                <Field
                  as={TextField}
                  label="Max Tokens"
                  name="maxTokens"
                  type="number"
                  inputProps={{ min: 1, max: 4000 }}
                  className={classes.formControl}
                  helperText="1-4000 (tamanho da resposta)"
                />
              </Box>

              <Typography variant="body2" color="textSecondary" style={{ marginTop: 16 }}>
                <strong>Dicas:</strong><br />
                • Temperature: 0.7 é um bom equilíbrio entre criatividade e consistência<br />
                • Max Tokens: 1000 é suficiente para respostas médias, 2000+ para respostas longas<br />
                • Com créditos do sistema, o agente responde no WhatsApp, no Instagram e no Facebook sem chave própria
              </Typography>
            </Box>
          </TabPanel>

          {/* Aba 3: Ferramentas Habilitadas */}
          <TabPanel value={tabValue} index={2}>
            <Box className={classes.tabContent}>
              <Typography variant="subtitle2" gutterBottom>
                Ferramentas Habilitadas ({(values.toolsEnabled || []).length}/{availableTools.length})
              </Typography>
              <Typography variant="body2" color="textSecondary" style={{ marginBottom: 16 }}>
                Selecione as ferramentas que a IA poderá usar. Cada ferramenta permite uma ação específica no sistema.
              </Typography>
              <div className={classes.chips}>
                {availableTools.map(tool => (
                  <Chip
                    key={tool}
                    label={tool}
                    onClick={() => {
                      const current = values.toolsEnabled || [];
                      const newTools = current.includes(tool)
                        ? current.filter(t => t !== tool)
                        : [...current, tool];
                      setFieldValue('toolsEnabled', newTools);
                    }}
                    color={(values.toolsEnabled || []).includes(tool) ? "primary" : "default"}
                    clickable
                    className={classes.chip}
                    variant={(values.toolsEnabled || []).includes(tool) ? "default" : "outlined"}
                  />
                ))}
              </div>
              <Typography variant="body2" color="textSecondary" style={{ marginTop: 16 }}>
                <strong>Ferramentas essenciais:</strong><br />
                • transferir_fluxo: Para transferir entre fluxos<br />
                • transferir_fila: Para transferir para filas de atendimento<br />
                • adicionar_tag: Para categorizar tickets
              </Typography>
            </Box>
          </TabPanel>

          {/* Aba 4: Base de Conhecimento */}
          <TabPanel value={tabValue} index={3}>
            <Box className={classes.tabContent}>
              <Typography variant="subtitle2" gutterBottom>
                <LibraryBooksIcon style={{ verticalAlign: 'middle', marginRight: 8 }} />
                Base de conhecimento
              </Typography>
              <Typography variant="body2" color="textSecondary" style={{ marginBottom: 16 }}>
                Envie imagens ou cadastre links para fornecer contexto adicional à IA. Esses materiais serão usados para enriquecer as respostas do agente.
              </Typography>

              <Grid container spacing={2}>
                <Grid item xs={12} md={6}>
                  <Paper style={{ padding: 16, border: '1px dashed #cbd5f5' }}>
                    <Box display="flex" alignItems="center" gap={1} marginBottom={1}>
                      <ImageIcon color="primary" />
                      <Typography variant="subtitle2">Adicionar imagem</Typography>
                    </Box>
                    <Button
                      variant="outlined"
                      fullWidth
                      startIcon={<ImageIcon />}
                      disabled={knowledgeUploading}
                      onClick={() => imageInputRef.current?.click()}
                    >
                      {knowledgeUploading ? "Enviando..." : "Selecionar imagem"}
                    </Button>
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={event => {
                        const file = event.target.files?.[0];
                        if (file) {
                          handleKnowledgeFileAdd(file, "image", values, setFieldValue);
                        }
                        event.target.value = null;
                      }}
                    />
                  </Paper>
                </Grid>

                <Grid item xs={12}>
                  <Paper style={{ padding: 16, border: '1px dashed #cbd5f5' }}>
                    <Box display="flex" alignItems="center" gap={1} marginBottom={1}>
                      <LinkIcon color="action" />
                      <Typography variant="subtitle2">Adicionar link</Typography>
                    </Box>
                    <Grid container spacing={1}>
                      <Grid item xs={12} md={4}>
                        <TextField
                          label="Título do link"
                          fullWidth
                          variant="outlined"
                          size="small"
                          value={linkForm.title}
                          onChange={handleLinkInputChange("title")}
                        />
                      </Grid>
                      <Grid item xs={12} md={6}>
                        <TextField
                          label="URL (https://...)"
                          fullWidth
                          variant="outlined"
                          size="small"
                          value={linkForm.url}
                          onChange={handleLinkInputChange("url")}
                        />
                      </Grid>
                      <Grid item xs={12} md={2}>
                        <Button
                          variant="contained"
                          color="primary"
                          fullWidth
                          style={{ height: "100%" }}
                          onClick={() => handleAddLinkResource(values, setFieldValue)}
                        >
                          Adicionar
                        </Button>
                      </Grid>
                    </Grid>
                  </Paper>
                </Grid>
              </Grid>

              <Box mt={2}>
                <Typography variant="subtitle2" gutterBottom>
                  Recursos adicionados
                </Typography>
                <div>
                  {(values.knowledgeBase || []).length === 0 && (
                    <Paper style={{ padding: 16, textAlign: 'center', border: '1px dashed #d1d5db', backgroundColor: '#f9fafb' }}>
                      <Typography variant="body2" color="textSecondary">
                        Nenhum conteúdo cadastrado ainda. Adicione arquivos ou links para disponibilizar conhecimento à IA.
                      </Typography>
                    </Paper>
                  )}

                  {(values.knowledgeBase || []).map((item, index) => {
                    const type = inferKnowledgeType(item);
                    const url = resolveKnowledgeUrl(item);
                    const Icon = type === "image" ? ImageIcon : LinkIcon;

                    return (
                      <Paper key={item.id || `${type}-${index}`} style={{ padding: 12, marginBottom: 8, display: 'flex', alignItems: 'center', border: '1px solid #e5e7eb' }}>
                        <div style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: '#eef2ff', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                          {type === "image" && url ? (
                            <img src={url} alt={item.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <Icon color="primary" />
                          )}
                        </div>

                        <div style={{ flex: 1, marginLeft: 12 }}>
                          <Typography variant="subtitle2" noWrap>
                            {item.title || (type === "link" ? "Link salvo" : "Imagem")}
                          </Typography>
                          <Typography variant="caption" color="textSecondary" noWrap>
                            {item.url || item.path || "Sem URL"}
                          </Typography>
                          <Chip
                            label={type === "image" ? "Imagem" : "Link"}
                            size="small"
                            style={{ marginTop: 4 }}
                          />
                        </div>

                        <div style={{ display: 'flex', gap: 4 }}>
                          {url && (
                            <>
                              <Tooltip title="Abrir">
                                <IconButton size="small" onClick={() => window.open(url, "_blank")}>
                                  <OpenInNewIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Copiar link">
                                <IconButton size="small" onClick={() => handleCopyToClipboard(url)}>
                                  <FileCopyIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            </>
                          )}
                          <Tooltip title="Remover">
                            <IconButton
                              size="small"
                              onClick={() => handleRemoveKnowledge(index, values, setFieldValue)}
                            >
                              <DeleteOutlineIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </div>
                      </Paper>
                    );
                  })}
                </div>
              </Box>
            </Box>
          </TabPanel>
              </Form>
            )}
          </Formik>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={handleClose}
            startIcon={<CancelIcon />}
            style={{
              color: "white",
              backgroundColor: "#db6565",
            }}
            variant="contained"
          >
            Cancelar
          </Button>
          <Button
            onClick={() => {
              const form = document.querySelector('form');
              if (form) {
                form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
              }
            }}
            startIcon={<SaveIcon />}
            style={{
              color: "white",
              backgroundColor: "#437db5",
            }}
            variant="contained"
            className={classes.btnWrapper}
          >
            {labels.btn}
          </Button>
        </DialogActions>
      </Dialog>
    </ErrorBoundary>
  );
};

export default FlowBuilderAddDirectOpenAIModal;
