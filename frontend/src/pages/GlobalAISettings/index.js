import React, { useContext, useEffect, useRef, useState } from "react";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  FormControl,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Switch,
  TextField,
  Tooltip,
  Typography,
  FormControlLabel
} from "@material-ui/core";
import Autocomplete, { createFilterOptions } from "@material-ui/lab/Autocomplete";
import { makeStyles } from "@material-ui/core/styles";
import SaveIcon from "@material-ui/icons/Save";
import ExpandMoreIcon from "@material-ui/icons/ExpandMore";
import AttachFileIcon from "@material-ui/icons/AttachFile";
import MicIcon from "@material-ui/icons/Mic";
import StopIcon from "@material-ui/icons/Stop";
import CloseIcon from "@material-ui/icons/Close";
import MicRecorder from "mic-recorder-to-mp3";
import { toast } from "react-toastify";
import api from "../../services/api";

import { AuthContext } from "../../context/Auth/AuthContext";
import ForbiddenPage from "../../components/ForbiddenPage";
import {
  getGlobalAiSettings,
  testGlobalAiProviderMedia,
  testGlobalAiSpeech,
  updateGlobalAiSettings
} from "../../services/globalAiSettings";
import toastError from "../../errors/toastError";

// Gravação em MP3 no navegador (mesma lib do chat de atendimento): o MP3 é
// aceito direto pelo Whisper (OpenAI/Groq) e pelo Gemini.
const Mp3Recorder = new MicRecorder({ bitRate: 128 });

const TEST_FILE_ACCEPT = ".pdf,application/pdf,image/png,image/jpeg,image/gif,image/webp,audio/*,.mp3,.wav,.ogg,.webm,.m4a";
const TEST_FILE_MAX_BYTES = 25 * 1024 * 1024;

const formatSeconds = total => {
  const m = String(Math.floor(total / 60)).padStart(2, "0");
  const sec = String(total % 60).padStart(2, "0");
  return `${m}:${sec}`;
};

const kindLabel = kind =>
  kind === "audio" ? "Áudio" : kind === "image" ? "Imagem" : kind === "document" ? "PDF" : "Arquivo";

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
  promptPreviewField: {
    "& .MuiInputBase-root": { cursor: "pointer" },
    "& .MuiInputBase-input": {
      cursor: "pointer",
      overflow: "hidden",
      whiteSpace: "nowrap",
      textOverflow: "ellipsis"
    }
  },
  promptDialogContent: {
    paddingTop: theme.spacing(1)
  }
}));

const providerLabels = {
  openai: "OpenAI",
  gemini: "Google Gemini",
  openrouter: "OpenRouter",
  qwen: "Qwen (servidor próprio)",
  groq: "Groq",
  claude: "Claude (Anthropic)",
  nvidia: "NVIDIA (NIM)"
};

// Provedores de áudio: WA Voice Local usa a infraestrutura interna; os demais
// provedores usam as chaves globais da tela APIs ou as credenciais Azure abaixo.
const mediaProviderLabels = Object.fromEntries(
  Object.entries(providerLabels).filter(([provider]) => provider !== "qwen")
);

const audioProviderLabels = {
  wa_voice_local: "WA Voice Local (interno)",
  azure: "Azure Speech",
  openai: "OpenAI (TTS)",
  groq: "Groq (TTS)",
  gemini: "Google Gemini (TTS)",
  openrouter: "OpenRouter (TTS)",
  elevenlabs: "ElevenLabs"
};

// Modelos TTS padrão por provedor (mostrados como sugestão no campo Modelo).
const audioModelPlaceholders = {
  openai: "tts-1",
  groq: "canopylabs/orpheus-v1-english",
  gemini: "gemini-3.8-flash-tts",
  openrouter: "openai/gpt-audio-mini"
};

// "Lupa" dos modelos sincronizados: busca por qualquer parte do nome exibido
// OU do id técnico (ex. "whisper", "claude", "openai/") em vez de só prefixo.
const modelSearchFilterOptions = createFilterOptions({
  matchFrom: "any",
  stringify: option => `${option?.name || ""} ${option?.id || ""}`
});

const MAX_FALLBACKS = 10;

const emptySlots = () =>
  Array.from({ length: MAX_FALLBACKS }, () => ({ provider: "", model: "", keyId: "" }));

const padSlots = list => {
  const slots = Array.isArray(list) ? list.slice(0, MAX_FALLBACKS) : [];
  const normalized = slots.map(item => ({
    provider: item?.provider || "",
    model: item?.model || "",
    keyId: item?.keyId ? String(item.keyId) : ""
  }));
  while (normalized.length < MAX_FALLBACKS) {
    normalized.push({ provider: "", model: "", keyId: "" });
  }
  return normalized;
};

const isSuperAdminUser = user =>
  Boolean(user?.super) || user?.profile === "super" ||
  (user?.profile === "admin" && Number(user?.companyId) === 1);

const GlobalAISettings = () => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [providers, setProviders] = useState([]);

  // IA de TEXTO (agentes, copilotos, assistente CRM)
  const [attendanceAiPrimaryProvider, setAttendanceAiPrimaryProvider] = useState("openai");
  const [attendanceAiPrimaryModel, setAttendanceAiPrimaryModel] = useState("");
  const [attendanceAiPrimaryKeyId, setAttendanceAiPrimaryKeyId] = useState("");
  const [attendanceAiStrategy, setAttendanceAiStrategy] = useState("primary_only");
  const [textFallbacks, setTextFallbacks] = useState(emptySlots);

  // IA de MÍDIA (leitura de imagens, documentos, PDF)
  const [mediaPrimaryProvider, setMediaPrimaryProvider] = useState("");
  const [mediaPrimaryModel, setMediaPrimaryModel] = useState("");
  const [mediaPrimaryKeyId, setMediaPrimaryKeyId] = useState("");
  const [mediaStrategy, setMediaStrategy] = useState("primary_only");
  const [mediaFallbacks, setMediaFallbacks] = useState(emptySlots);

  // Transcrição pode usar credenciais diferentes da leitura de imagens.
  const [transcriptionPrimaryProvider, setTranscriptionPrimaryProvider] = useState("");
  const [transcriptionPrimaryModel, setTranscriptionPrimaryModel] = useState("");
  const [transcriptionPrimaryKeyId, setTranscriptionPrimaryKeyId] = useState("");
  const [transcriptionStrategy, setTranscriptionStrategy] = useState("primary_only");
  const [transcriptionFallbacks, setTranscriptionFallbacks] = useState(emptySlots);

  // IA de ÁUDIO (geração de voz)
  const [audioPrimaryProvider, setAudioPrimaryProvider] = useState("");
  const [audioPrimaryModel, setAudioPrimaryModel] = useState("");
  const [audioPrimaryKeyId, setAudioPrimaryKeyId] = useState("");
  const [audioStrategy, setAudioStrategy] = useState("primary_only");
  const [audioFallbacks, setAudioFallbacks] = useState(emptySlots);
  const [elevenlabsVoiceId, setElevenlabsVoiceId] = useState("");
  const [azureSpeechKey, setAzureSpeechKey] = useState("");
  const [azureSpeechRegion, setAzureSpeechRegion] = useState("");
  const [azureSpeechVoice, setAzureSpeechVoice] = useState("");
  const [azureSpeechConfigured, setAzureSpeechConfigured] = useState(false);
  const [clearAzureSpeechKey, setClearAzureSpeechKey] = useState(false);

  // Chat de teste de provedor/modelo
  const [testProvider, setTestProvider] = useState("openai");
  const [testModel, setTestModel] = useState("");
  const [testKeyId, setTestKeyId] = useState("");
  const [testMessages, setTestMessages] = useState([]);
  const [testInput, setTestInput] = useState("");
  const [testSending, setTestSending] = useState(false);
  const [useGlobalMediaForFileTest, setUseGlobalMediaForFileTest] = useState(true);
  const [speechTestText, setSpeechTestText] = useState("Olá! Este é um teste da geração de voz global do WA Painel.");
  const [speechTestBusy, setSpeechTestBusy] = useState(false);
  const [speechTestUrl, setSpeechTestUrl] = useState("");
  const [speechTestMeta, setSpeechTestMeta] = useState("");
  // Arquivo anexado (PDF/imagem/áudio) e gravação de áudio do chat de teste
  const [testFile, setTestFile] = useState(null);
  const [recording, setRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const recordingIntervalRef = useRef(null);
  const speechTestUrlRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await getGlobalAiSettings();
        setProviders(data.providers || []);
        setAttendanceAiPrimaryProvider(data.attendanceAiPrimaryProvider || "openai");
        setAttendanceAiPrimaryModel(data.attendanceAiPrimaryModel || "");
        setAttendanceAiPrimaryKeyId(data.attendanceAiPrimaryKeyId ? String(data.attendanceAiPrimaryKeyId) : "");
        setAttendanceAiStrategy(data.attendanceAiStrategy || "primary_only");
        setTextFallbacks(padSlots(data.attendanceAiFallbacks));
        setMediaPrimaryProvider(data.mediaAi?.primaryProvider || "");
        setMediaPrimaryModel(data.mediaAi?.primaryModel || "");
        setMediaPrimaryKeyId(data.mediaAi?.primaryKeyId ? String(data.mediaAi.primaryKeyId) : "");
        setMediaStrategy(data.mediaAi?.strategy || "primary_only");
        setMediaFallbacks(padSlots(data.mediaAi?.fallbacks));
        setTranscriptionPrimaryProvider(data.transcriptionAi?.primaryProvider || "");
        setTranscriptionPrimaryModel(data.transcriptionAi?.primaryModel || "");
        setTranscriptionPrimaryKeyId(data.transcriptionAi?.primaryKeyId ? String(data.transcriptionAi.primaryKeyId) : "");
        setTranscriptionStrategy(data.transcriptionAi?.strategy || "primary_only");
        setTranscriptionFallbacks(padSlots(data.transcriptionAi?.fallbacks));
        setAudioPrimaryProvider(data.audioAi?.primaryProvider || "");
        setAudioPrimaryModel(data.audioAi?.primaryModel || "");
        setAudioPrimaryKeyId(data.audioAi?.primaryKeyId ? String(data.audioAi.primaryKeyId) : "");
        setAudioStrategy(data.audioAi?.strategy || "primary_only");
        setAudioFallbacks(padSlots(data.audioAi?.fallbacks));
        setElevenlabsVoiceId(data.audioAi?.elevenlabsVoiceId || "");
        setAzureSpeechRegion(data.audioAi?.azureSpeechRegion || "");
        setAzureSpeechVoice(data.audioAi?.azureSpeechVoice || "");
        setAzureSpeechConfigured(Boolean(data.audioAi?.azureSpeechConfigured));
      } catch (err) {
        toastError(err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  // Modelos sincronizados (tela APIs) por provedor
  const modelsFor = provider =>
    providers.find(item => item.provider === provider)?.models || [];

  // Chaves nomeadas (tela APIs) por provedor
  const keysFor = provider =>
    (providers.find(item => item.provider === provider)?.keys || []).filter(item => item.active !== false);

  useEffect(() => () => {
    if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
    if (speechTestUrlRef.current) URL.revokeObjectURL(speechTestUrlRef.current);
  }, []);

  const updateSlot = (setList, index, patch) =>
    setList(prev => prev.map((slot, i) => (i === index ? { ...slot, ...patch } : slot)));

  if (user && !isSuperAdminUser(user)) return <ForbiddenPage />;

  // Seletor de chave nomeada do provedor ("Automática" = chave padrão)
  const renderKeySelect = ({ label, provider, keyId, onKeyId }) => {
    const providerKeys = keysFor(provider);
    const disabled = !provider || providerKeys.length === 0;
    return (
      <FormControl variant="outlined" fullWidth disabled={disabled}>
        <InputLabel>{`Chave (${label})`}</InputLabel>
        <Select
          value={providerKeys.some(item => String(item.id) === String(keyId || "")) ? String(keyId) : ""}
          onChange={e => onKeyId(e.target.value)}
          label={`Chave (${label})`}
        >
          <MenuItem value=""><em>Automática (chave padrão)</em></MenuItem>
          {providerKeys.map(item => (
            <MenuItem key={item.id} value={String(item.id)}>
              {item.name}{item.isDefault ? " (padrão)" : ""} • {item.maskedApiKey}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
    );
  };

  // Trio Provedor+Modelo+Chave reutilizado pelo principal e pelos 10 slots de contingência
  const renderProviderModelPair = ({
    keyId,
    label,
    provider,
    model,
    onProvider,
    onModel,
    selectedKeyId = "",
    onKeyId = () => {},
    options,
    allowNone = true,
    modelDisabledForAzure = false,
    modelPlaceholderMap = null
  }) => {
    const slotModels = modelsFor(provider);
    const azureSelected = modelDisabledForAzure && (provider === "azure" || provider === "wa_voice_local");
    return (
      <React.Fragment key={keyId}>
        <Grid item xs={12} md={4}>
          <FormControl variant="outlined" fullWidth>
            <InputLabel>{`Provedor (${label})`}</InputLabel>
            <Select
              value={provider}
              onChange={e => { onProvider(e.target.value); onModel(""); onKeyId(""); }}
              label={`Provedor (${label})`}
            >
              {allowNone && <MenuItem value=""><em>Nenhum</em></MenuItem>}
              {Object.entries(options).map(([value, optionLabel]) => (
                <MenuItem key={value} value={value}>{optionLabel}</MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} md={4}>
          {azureSelected ? (
            <TextField
              label={`Modelo (${label})`}
              value=""
              variant="outlined"
              fullWidth
              disabled
              helperText={provider === "wa_voice_local" ? "Provider interno; não exige chave de API externa." : provider === "azure" ? "Usa as credenciais globais de Azure Speech abaixo." : "Usa a chave global configurada em Administração > APIs."}
            />
          ) : provider && slotModels.length > 0 ? (
            <Autocomplete
              options={slotModels}
              getOptionLabel={option => (typeof option === "string" ? option : option.name || option.id || "")}
              value={slotModels.find(m => m.id === model) || null}
              onChange={(_, v) => onModel(typeof v === "string" ? v : v?.id || "")}
              filterOptions={modelSearchFilterOptions}
              autoHighlight
              freeSolo={false}
              renderInput={params => (
                <TextField {...params} label={`Modelo (${label})`} variant="outlined" helperText="Busque digitando parte do nome ou digite o id exato do modelo." />
              )}
            />
          ) : (
            <TextField
              label={`Modelo (${label})`}
              value={model}
              onChange={e => onModel(e.target.value)}
              variant="outlined"
              fullWidth
              disabled={!provider}
              placeholder={modelPlaceholderMap?.[provider] || "Ex: gpt-4o-mini"}
              helperText={provider ? "Sincronize modelos em APIs ou digite manualmente." : "Selecione um provedor."}
            />
          )}
        </Grid>
        <Grid item xs={12} md={4}>
          {renderKeySelect({ label, provider, keyId: selectedKeyId, onKeyId })}
        </Grid>
      </React.Fragment>
    );
  };

  // Categoria completa (acordeão): principal + estratégia + 10 contingências
  const renderCategoryAccordion = ({
    id,
    title,
    subtitle,
    defaultExpanded = false,
    primaryProvider,
    setPrimaryProvider,
    primaryModel,
    setPrimaryModel,
    primaryKeyId = "",
    setPrimaryKeyId = () => {},
    strategy,
    setStrategy,
    fallbacks,
    setFallbacks,
    options,
    allowNonePrimary = true,
    includeRandomize = false,
    modelDisabledForAzure = false,
    modelPlaceholderMap = null,
    extraFields = null
  }) => (
    <Accordion className={classes.card} defaultExpanded={defaultExpanded} key={id}>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Box>
          <Typography variant="subtitle1" style={{ fontWeight: 700 }}>{title}</Typography>
          <Typography variant="body2" color="textSecondary">{subtitle}</Typography>
        </Box>
      </AccordionSummary>
      <AccordionDetails>
        <Grid container spacing={2}>
          {renderProviderModelPair({
            keyId: `${id}-primary`,
            label: "Principal",
            provider: primaryProvider,
            model: primaryModel,
            onProvider: setPrimaryProvider,
            onModel: setPrimaryModel,
            selectedKeyId: primaryKeyId,
            onKeyId: setPrimaryKeyId,
            options,
            allowNone: allowNonePrimary,
            modelDisabledForAzure,
            modelPlaceholderMap
          })}
          <Grid item xs={12} md={6}>
            <FormControl variant="outlined" fullWidth>
              <InputLabel>Estratégia de execução</InputLabel>
              <Select
                value={strategy}
                onChange={e => setStrategy(e.target.value)}
                label="Estratégia de execução"
              >
                <MenuItem value="primary_only">Usar somente o provedor principal</MenuItem>
                <MenuItem value="fallback_on_error">Usar contingências em caso de erro (cadeia 1 → 10)</MenuItem>
                {includeRandomize && (
                  <MenuItem value="randomize">Alternar aleatoriamente entre principal e contingência</MenuItem>
                )}
              </Select>
            </FormControl>
          </Grid>
          {extraFields}
          <Grid item xs={12}>
            <Typography variant="body2" style={{ fontWeight: 600, color: "#475569" }}>
              Cadeia de contingência (até 10 provedores reserva, tentados em ordem quando o anterior falha). A contingência pode ser o mesmo provedor com outra chave.
            </Typography>
          </Grid>
          {fallbacks.map((slot, index) =>
            renderProviderModelPair({
              keyId: `${id}-fb-${index}`,
              label: `Contingência ${index + 1}`,
              provider: slot.provider,
              model: slot.model,
              onProvider: value => updateSlot(setFallbacks, index, { provider: value, model: "", keyId: "" }),
              onModel: value => updateSlot(setFallbacks, index, { model: value }),
              selectedKeyId: slot.keyId || "",
              onKeyId: value => updateSlot(setFallbacks, index, { keyId: value }),
              options,
              modelDisabledForAzure,
              modelPlaceholderMap
            })
          )}
        </Grid>
      </AccordionDetails>
    </Accordion>
  );

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateGlobalAiSettings({
        attendanceAiPrimaryProvider,
        attendanceAiPrimaryModel,
        attendanceAiPrimaryKeyId,
        attendanceAiStrategy,
        attendanceAiFallbacks: textFallbacks,
        mediaAi: {
          primaryProvider: mediaPrimaryProvider,
          primaryModel: mediaPrimaryModel,
          primaryKeyId: mediaPrimaryKeyId,
          strategy: mediaStrategy,
          fallbacks: mediaFallbacks
        },
        transcriptionAi: {
          primaryProvider: transcriptionPrimaryProvider,
          primaryModel: transcriptionPrimaryModel,
          primaryKeyId: transcriptionPrimaryKeyId,
          strategy: transcriptionStrategy,
          fallbacks: transcriptionFallbacks
        },
        audioAi: {
          primaryProvider: audioPrimaryProvider,
          primaryModel: audioPrimaryModel,
          primaryKeyId: audioPrimaryKeyId,
          strategy: audioStrategy,
          fallbacks: audioFallbacks,
          elevenlabsVoiceId,
          azureSpeechKey,
          azureSpeechRegion,
          azureSpeechVoice,
          clearAzureSpeechKey
        }
      });
      setAzureSpeechConfigured(Boolean(azureSpeechKey.trim() && azureSpeechRegion.trim()) || (azureSpeechConfigured && !clearAzureSpeechKey && Boolean(azureSpeechRegion.trim())));
      setAzureSpeechKey("");
      setClearAzureSpeechKey(false);
      toast.success("Configuração de IA salva com sucesso.");
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const pushTestError = err => {
    const apiMsg =
      err?.response?.data?.message || err?.response?.data?.error || err.message;
    setTestMessages(prev => [
      ...prev,
      { role: "assistant", content: `⚠️ ${apiMsg}`, error: true },
    ]);
  };

  const buildHistoryPayload = () =>
    testMessages
      .filter(item => !item.error)
      .map(item => ({ role: item.role, content: item.content }))
      .slice(-10);

  // Envia texto (test-chat) ou arquivo + texto (test-media: PDF, imagem, áudio)
  const sendTestPayload = async ({ message, file }) => {
    setTestSending(true);
    const historyPayload = buildHistoryPayload();
    setTestMessages(prev => [
      ...prev,
      {
        role: "user",
        content: message || (file ? `(${kindLabel(file.kind)} enviado sem mensagem)` : ""),
        attachment: file ? { name: file.name, kind: file.kind } : null
      }
    ]);
    setTestInput("");
    setTestFile(null);
    try {
      if (file) {
        const formData = new FormData();
        formData.append("file", file.blob, file.name);
        formData.append("provider", testProvider);
        formData.append("model", testModel || "");
        formData.append("keyId", testKeyId || "");
        formData.append("message", message || "");
        formData.append("history", JSON.stringify(historyPayload));
        formData.append("useGlobalMedia", String(useGlobalMediaForFileTest && file.kind !== "audio"));
        const data = await testGlobalAiProviderMedia(formData);
        setTestMessages(prev => [
          ...prev,
          {
            role: "assistant",
            content: data.reply,
            transcription: data.transcription && data.transcription !== data.reply ? data.transcription : null,
            meta: `${providerLabels[data.provider] || data.provider} • ${data.model} • ${kindLabel(data.kind)} (${data.via}) • ${data.latencyMs}ms`,
          },
        ]);
        return;
      }

      const { data } = await api.post("/admin/ai-settings/test-chat", {
        provider: testProvider,
        model: testModel,
        keyId: testKeyId || "",
        message,
        history: historyPayload,
      });
      setTestMessages(prev => [
        ...prev,
        {
          role: "assistant",
          content: data.reply,
          meta: `${providerLabels[data.provider] || data.provider} • ${data.model} • ${data.latencyMs}ms`,
        },
      ]);
    } catch (err) {
      pushTestError(err);
    } finally {
      setTestSending(false);
    }
  };

  const handleSendTestMessage = async () => {
    const msg = testInput.trim();
    if ((!msg && !testFile) || testSending || recording) return;
    await sendTestPayload({ message: msg, file: testFile });
  };

  const handleTestGlobalSpeech = async () => {
    if (!speechTestText.trim() || speechTestBusy) return;
    setSpeechTestBusy(true);
    try {
      const { data, headers } = await testGlobalAiSpeech(speechTestText.trim());
      const nextUrl = URL.createObjectURL(data);
      if (speechTestUrlRef.current) URL.revokeObjectURL(speechTestUrlRef.current);
      speechTestUrlRef.current = nextUrl;
      setSpeechTestUrl(nextUrl);
      setSpeechTestMeta(`${headers["x-ai-provider"] || "provedor"}${headers["x-ai-model"] ? ` • ${headers["x-ai-model"]}` : ""} • ${headers["x-ai-latency-ms"] || "—"} ms${Number(headers["x-ai-fallback-index"] || 0) > 0 ? ` • contingência ${headers["x-ai-fallback-index"]}` : ""}`);
    } catch (err) {
      toast.error("A geração global de voz falhou. Confira a cadeia de IA de Áudio e o estado do WA Voice Local.");
    } finally {
      setSpeechTestBusy(false);
    }
  };

  const handlePickTestFile = event => {
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked) return;
    if (picked.size > TEST_FILE_MAX_BYTES) {
      toast.error("Arquivo acima de 25 MB.");
      return;
    }
    const mime = (picked.type || "").toLowerCase();
    const ext = picked.name.toLowerCase().split(".").pop();
    const kind =
      mime === "application/pdf" || ext === "pdf"
        ? "document"
        : mime.startsWith("image/")
          ? "image"
          : mime.startsWith("audio/") || ["mp3", "wav", "ogg", "webm", "m4a"].includes(ext)
            ? "audio"
            : null;
    if (!kind) {
      toast.error("Envie PDF, imagem (PNG/JPG/GIF/WEBP) ou áudio (MP3/WAV/OGG/WEBM/M4A).");
      return;
    }
    setTestFile({ blob: picked, name: picked.name, kind });
  };

  const handleStartTestRecording = async () => {
    if (recording || testSending) return;
    setRecordingBusy(true);
    try {
      await navigator.mediaDevices.getUserMedia({ audio: true });
      await Mp3Recorder.start();
      setRecording(true);
      setRecordingTime(0);
      recordingIntervalRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
    } catch (err) {
      if (err?.name === "NotAllowedError" || /Permission denied/i.test(err?.message || "")) {
        toast.error("Microfone bloqueado no navegador. Permita o uso do microfone e tente de novo.");
      } else {
        toast.error("Não foi possível acessar o microfone.");
      }
    } finally {
      setRecordingBusy(false);
    }
  };

  const stopRecordingTimer = () => {
    if (recordingIntervalRef.current) {
      clearInterval(recordingIntervalRef.current);
      recordingIntervalRef.current = null;
    }
    setRecording(false);
    setRecordingTime(0);
  };

  // Para a gravação e envia o áudio direto para o provedor selecionado
  const handleStopTestRecording = async () => {
    setRecordingBusy(true);
    try {
      const [, blob] = await Mp3Recorder.stop().getMp3();
      stopRecordingTimer();
      if (!blob || blob.size < 4000) {
        toast.error("Gravação muito curta. Grave por mais tempo.");
        return;
      }
      const name = `gravacao-${Date.now()}.mp3`;
      await sendTestPayload({
        message: testInput.trim(),
        file: { blob, name, kind: "audio" }
      });
    } catch (err) {
      stopRecordingTimer();
      toast.error("Falha ao finalizar a gravação.");
    } finally {
      setRecordingBusy(false);
    }
  };

  const handleCancelTestRecording = async () => {
    try {
      await Mp3Recorder.stop().getMp3();
    } catch (err) {
      // gravação já parada
    }
    stopRecordingTimer();
  };

  if (loading) {
    return (
      <Box className={classes.root} display="flex" alignItems="center" justifyContent="center">
        <CircularProgress />
      </Box>
    );
  }


  return (
    <div className={classes.root}>
      <div className={classes.header}>
        <Typography variant="h5" style={{ fontWeight: 700 }}>
          Configuração de IA
        </Typography>
        <Typography variant="body2" color="textSecondary">
          Módulo central: provedor, modelo, cadeia de contingência e prompt usados por todas as IAs do sistema.
        </Typography>
      </div>

      {/* Módulo ÚNICO de IA em 3 categorias (acordeões expansíveis):
          Texto (agentes/copilotos/CRM), Mídia (leitura de imagem/doc/PDF)
          e Áudio (geração de voz). Cada uma com principal + 10 contingências. */}
      {renderCategoryAccordion({
        id: "texto",
        title: "🧠 IA de Texto (agentes, copilotos, assistente CRM)",
        subtitle: "Provedor, modelo e cadeia de contingência usados por todas as IAs de texto quando as empresas utilizam créditos do sistema.",
        defaultExpanded: true,
        primaryProvider: attendanceAiPrimaryProvider,
        setPrimaryProvider: setAttendanceAiPrimaryProvider,
        primaryModel: attendanceAiPrimaryModel,
        setPrimaryModel: setAttendanceAiPrimaryModel,
        primaryKeyId: attendanceAiPrimaryKeyId,
        setPrimaryKeyId: setAttendanceAiPrimaryKeyId,
        strategy: attendanceAiStrategy,
        setStrategy: setAttendanceAiStrategy,
        fallbacks: textFallbacks,
        setFallbacks: setTextFallbacks,
        options: providerLabels,
        allowNonePrimary: false,
        includeRandomize: true
      })}

      {renderCategoryAccordion({
        id: "midia",
        title: "🖼️ IA de Mídia (leitura de imagens, documentos e PDF)",
        subtitle: "Cadeia usada para descrever imagens/documentos e transcrever áudios recebidos. Vazio = comportamento padrão (provedor do agente).",
        primaryProvider: mediaPrimaryProvider,
        setPrimaryProvider: setMediaPrimaryProvider,
        primaryModel: mediaPrimaryModel,
        setPrimaryModel: setMediaPrimaryModel,
        primaryKeyId: mediaPrimaryKeyId,
        setPrimaryKeyId: setMediaPrimaryKeyId,
        strategy: mediaStrategy,
        setStrategy: setMediaStrategy,
        fallbacks: mediaFallbacks,
        setFallbacks: setMediaFallbacks,
        options: mediaProviderLabels
      })}

      {renderCategoryAccordion({
        id: "transcricao",
        title: "🎙️ IA de transcrição de áudio",
        subtitle: "Configure OpenAI ou Groq para transcrever áudios. Sem provedor selecionado, usa a cadeia de mídia existente quando compatível.",
        primaryProvider: transcriptionPrimaryProvider,
        setPrimaryProvider: setTranscriptionPrimaryProvider,
        primaryModel: transcriptionPrimaryModel,
        setPrimaryModel: setTranscriptionPrimaryModel,
        primaryKeyId: transcriptionPrimaryKeyId,
        setPrimaryKeyId: setTranscriptionPrimaryKeyId,
        strategy: transcriptionStrategy,
        setStrategy: setTranscriptionStrategy,
        fallbacks: transcriptionFallbacks,
        setFallbacks: setTranscriptionFallbacks,
        options: { openai: "OpenAI", groq: "Groq" }
      })}

      {renderCategoryAccordion({
        id: "audio",
        title: "🔊 IA de Áudio (geração de voz)",
        subtitle: "Cadeia global usada para gerar respostas em áudio. OpenAI, Groq, Gemini e OpenRouter usam as chaves globais da tela APIs (sem chave nova). Obs.: Groq (Orpheus) só sintetiza inglês e corta o texto em 200 caracteres; Gemini suporta pt-BR; OpenRouter usa os modelos gpt-audio (voz em inglês ou pt com leitura aproximada do texto).",
        primaryProvider: audioPrimaryProvider,
        setPrimaryProvider: setAudioPrimaryProvider,
        primaryModel: audioPrimaryModel,
        setPrimaryModel: setAudioPrimaryModel,
        primaryKeyId: audioPrimaryKeyId,
        setPrimaryKeyId: setAudioPrimaryKeyId,
        strategy: audioStrategy,
        setStrategy: setAudioStrategy,
        fallbacks: audioFallbacks,
        setFallbacks: setAudioFallbacks,
        options: audioProviderLabels,
        modelDisabledForAzure: true,
        modelPlaceholderMap: audioModelPlaceholders,
        extraFields: (
          <>
            <Grid item xs={12} md={6}>
              <TextField
                label="ElevenLabs — Voice ID"
                value={elevenlabsVoiceId}
                onChange={e => setElevenlabsVoiceId(e.target.value)}
                variant="outlined"
                fullWidth
                placeholder="Ex: 21m00Tcm4TlvDq8ikWAM (Rachel)"
                helperText="Voz usada quando o provedor for ElevenLabs. Vazio = voz padrão."
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Azure Speech — chave global"
                type="password"
                value={azureSpeechKey}
                onChange={e => setAzureSpeechKey(e.target.value)}
                variant="outlined"
                fullWidth
                disabled={clearAzureSpeechKey}
                placeholder={azureSpeechConfigured ? "Configurada — deixe vazio para manter" : "Chave do recurso Speech"}
                helperText={azureSpeechConfigured ? "A chave não é exibida após salvar." : "Necessária apenas quando Azure Speech estiver na cadeia."}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Azure Speech — região"
                value={azureSpeechRegion}
                onChange={e => setAzureSpeechRegion(e.target.value)}
                variant="outlined"
                fullWidth
                placeholder="Ex: brazilsouth"
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Azure Speech — voz padrão (opcional)"
                value={azureSpeechVoice}
                onChange={e => setAzureSpeechVoice(e.target.value)}
                variant="outlined"
                fullWidth
                placeholder="pt-BR-FranciscaNeural"
              />
            </Grid>
            {azureSpeechConfigured && (
              <Grid item xs={12}>
                <FormControlLabel
                  control={<Switch checked={clearAzureSpeechKey} onChange={e => setClearAzureSpeechKey(e.target.checked)} color="primary" />}
                  label="Remover a chave global do Azure Speech"
                />
              </Grid>
            )}
          </>
        )
      })}

      {/* Chat de teste de provedor/modelo */}
      <Card className={classes.card}>
        <CardContent>
          <Typography variant="h6" style={{ fontWeight: 700, marginBottom: 4 }}>
            Testar provedor (chat de teste)
          </Typography>
          <Typography variant="body2" color="textSecondary" style={{ marginBottom: 16 }}>
            Valide provedores sem consumir créditos de empresas. Imagens e PDFs usam por padrão a cadeia global de IA de Mídia; áudio enviado testa transcrição. O bloco abaixo gera voz pela cadeia global de IA de Áudio.
          </Typography>
          <Grid container spacing={2} style={{ marginBottom: 12 }}>
            <Grid item xs={12} md={4}>
              <FormControl variant="outlined" fullWidth>
                <InputLabel>Provedor do teste</InputLabel>
                <Select
                  value={testProvider}
                  onChange={e => { setTestProvider(e.target.value); setTestModel(""); setTestKeyId(""); }}
                  label="Provedor do teste"
                >
                  {Object.entries(providerLabels).map(([value, label]) => (
                    <MenuItem key={value} value={value}>{label}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} md={4}>
              {(providers.find(item => item.provider === testProvider)?.models || []).length > 0 ? (
                <Autocomplete
                  options={providers.find(item => item.provider === testProvider)?.models || []}
                  getOptionLabel={option => option.name || option.id || ""}
                  value={(providers.find(item => item.provider === testProvider)?.models || []).find(m => m.id === testModel) || null}
                  onChange={(_, v) => setTestModel(v?.id || "")}
                  filterOptions={modelSearchFilterOptions}
                  autoHighlight
                  freeSolo={false}
                  renderInput={params => (
                    <TextField {...params} label="Modelo do teste" variant="outlined" helperText="Busque digitando parte do nome; vazio = modelo padrão do provedor." />
                  )}
                />
              ) : (
                <TextField
                  label="Modelo do teste"
                  value={testModel}
                  onChange={e => setTestModel(e.target.value)}
                  variant="outlined"
                  fullWidth
                  placeholder="Vazio = modelo padrão do provedor"
                />
              )}
            </Grid>
            <Grid item xs={12} md={4}>
              {renderKeySelect({
                label: "teste",
                provider: testProvider,
                keyId: testKeyId,
                onKeyId: setTestKeyId
              })}
            </Grid>
          </Grid>

          <Box
            style={{
              background: "linear-gradient(135deg, #0f766e, #115e59)",
              borderRadius: "10px 10px 0 0",
              padding: "10px 14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Typography style={{ color: "#fff", fontWeight: 700, fontSize: 14 }}>
              Agente IA — Modo teste
            </Typography>
            <Button
              size="small"
              style={{ color: "#fff", minWidth: 0 }}
              onClick={() => setTestMessages([])}
              title="Limpar conversa"
            >
              🗑
            </Button>
          </Box>
          <Box
            style={{
              background: "#0f172a",
              minHeight: 220,
              maxHeight: 340,
              overflowY: "auto",
              padding: 14,
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            {testMessages.length === 0 && (
              <Typography
                style={{ color: "#e2e8f0", textAlign: "center", margin: "auto", fontWeight: 600 }}
              >
                Envie a primeira mensagem
              </Typography>
            )}
            {testMessages.map((item, idx) => (
              <Box
                key={idx}
                style={{
                  alignSelf: item.role === "user" ? "flex-end" : "flex-start",
                  background: item.error ? "#7f1d1d" : item.role === "user" ? "#0f766e" : "#1e293b",
                  color: "#f8fafc",
                  borderRadius: 10,
                  padding: "8px 12px",
                  maxWidth: "85%",
                  whiteSpace: "pre-wrap",
                  fontSize: 13,
                }}
              >
                {item.attachment && (
                  <Chip
                    size="small"
                    label={`${kindLabel(item.attachment.kind)}: ${item.attachment.name}`}
                    style={{ marginBottom: 6, background: "rgba(255,255,255,0.15)", color: "#f8fafc" }}
                  />
                )}
                {item.transcription && (
                  <Typography style={{ color: "#cbd5e1", fontSize: 12, marginBottom: 6, fontStyle: "italic" }}>
                    🎙️ Transcrição: {item.transcription}
                  </Typography>
                )}
                {item.content}
                {item.meta && (
                  <Typography style={{ color: "#94a3b8", fontSize: 10, marginTop: 4 }}>
                    {item.meta}
                  </Typography>
                )}
              </Box>
            ))}
            {testSending && (
              <Box style={{ alignSelf: "flex-start", color: "#94a3b8", fontSize: 12 }}>
                <CircularProgress size={12} style={{ marginRight: 6, color: "#94a3b8" }} />
                Aguardando resposta do provedor...
              </Box>
            )}
          </Box>
          {testFile && (
            <Box
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "6px 10px",
                background: "#1e293b",
                borderTop: "1px solid #334155",
              }}
            >
              <Chip
                size="small"
                label={`${kindLabel(testFile.kind)}: ${testFile.name}`}
                onDelete={() => setTestFile(null)}
                style={{ background: "#0f766e", color: "#fff" }}
              />
              <Typography style={{ color: "#94a3b8", fontSize: 11 }}>
                {testFile.kind === "audio"
                  ? "O áudio será transcrito. Escreva uma pergunta para o modelo responder sobre ele (opcional)."
                  : "Escreva uma pergunta sobre o arquivo ou envie sem texto para receber um resumo."}
              </Typography>
              {(testFile.kind === "image" || testFile.kind === "document") && (
                <FormControlLabel
                  style={{ marginLeft: "auto", color: "#e2e8f0", fontSize: 12 }}
                  control={(
                    <Switch
                      size="small"
                      color="primary"
                      checked={useGlobalMediaForFileTest}
                      onChange={event => setUseGlobalMediaForFileTest(event.target.checked)}
                    />
                  )}
                  label="Cadeia global de mídia"
                />
              )}
            </Box>
          )}
          <Box
            style={{
              display: "flex",
              gap: 8,
              padding: 10,
              background: "#1e293b",
              borderRadius: "0 0 10px 10px",
              alignItems: "center",
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={TEST_FILE_ACCEPT}
              style={{ display: "none" }}
              onChange={handlePickTestFile}
            />
            <Tooltip title="Anexar PDF, imagem ou áudio">
              <span>
                <IconButton
                  size="small"
                  style={{ color: "#e2e8f0" }}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={testSending || recording}
                >
                  <AttachFileIcon />
                </IconButton>
              </span>
            </Tooltip>
            {recording ? (
              <Box style={{ display: "flex", alignItems: "center", gap: 6, flex: 1 }}>
                <Tooltip title="Cancelar gravação">
                  <IconButton size="small" style={{ color: "#f87171" }} onClick={handleCancelTestRecording}>
                    <CloseIcon />
                  </IconButton>
                </Tooltip>
                <Typography style={{ color: "#fca5a5", fontWeight: 700, fontSize: 13 }}>
                  ● Gravando {formatSeconds(recordingTime)}
                </Typography>
                <Box style={{ flex: 1 }} />
                <Tooltip title="Parar e enviar o áudio">
                  <span>
                    <IconButton
                      size="small"
                      style={{ color: "#fff", background: "#16a34a" }}
                      onClick={handleStopTestRecording}
                      disabled={recordingBusy}
                    >
                      {recordingBusy ? <CircularProgress size={18} style={{ color: "#fff" }} /> : <StopIcon />}
                    </IconButton>
                  </span>
                </Tooltip>
              </Box>
            ) : (
              <>
                <TextField
                  placeholder={testFile ? "Pergunta sobre o arquivo (opcional)..." : "Digite sua mensagem..."}
                  value={testInput}
                  onChange={e => setTestInput(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSendTestMessage(); } }}
                  variant="outlined"
                  size="small"
                  fullWidth
                  disabled={testSending}
                  style={{ background: "#fff", borderRadius: 6 }}
                />
                <Tooltip title="Gravar áudio para testar a transcrição">
                  <span>
                    <IconButton
                      size="small"
                      style={{ color: "#e2e8f0" }}
                      onClick={handleStartTestRecording}
                      disabled={testSending || recordingBusy || Boolean(testFile)}
                    >
                      {recordingBusy ? <CircularProgress size={18} style={{ color: "#e2e8f0" }} /> : <MicIcon />}
                    </IconButton>
                  </span>
                </Tooltip>
                <Button
                  variant="contained"
                  style={{ background: "#16a34a", color: "#fff" }}
                  onClick={handleSendTestMessage}
                  disabled={testSending || (!testInput.trim() && !testFile)}
                >
                  ➤
                </Button>
              </>
            )}
          </Box>
          <Box style={{ marginTop: 16, padding: 16, border: "1px solid #d7e2e8", borderRadius: 10, background: "#f8fafc" }}>
            <Typography variant="subtitle1" style={{ fontWeight: 700 }}>Testar geração de voz global</Typography>
            <Typography variant="body2" color="textSecondary" style={{ marginBottom: 10 }}>
              Usa a IA de Áudio configurada, incluindo WA Voice Local e contingências. Nenhum áudio é enviado a clientes.
            </Typography>
            <Box display="flex" gridGap={8} alignItems="center" flexWrap="wrap">
              <TextField
                value={speechTestText}
                onChange={event => setSpeechTestText(event.target.value.slice(0, 1200))}
                variant="outlined"
                size="small"
                fullWidth
                multiline
                minRows={2}
                label="Texto para sintetizar"
              />
              <Button variant="contained" color="primary" onClick={handleTestGlobalSpeech} disabled={speechTestBusy || !speechTestText.trim()}>
                {speechTestBusy ? <CircularProgress size={18} /> : "Gerar voz"}
              </Button>
            </Box>
            {speechTestUrl && (
              <Box mt={1}>
                <audio controls src={speechTestUrl} style={{ width: "100%" }} />
                <Typography variant="caption" color="textSecondary">{speechTestMeta}</Typography>
              </Box>
            )}
          </Box>
        </CardContent>
      </Card>

      <Box display="flex" justifyContent="flex-end" mt={2}>
        <Button
          variant="contained"
          color="primary"
          startIcon={saving ? <CircularProgress size={16} /> : <SaveIcon />}
          onClick={handleSave}
          disabled={saving}
        >
          Salvar configuração de IA
        </Button>
      </Box>

      {/* Webhook Geral N8N virou módulo próprio: menu Administração → Webhook
          (/admin/webhook), página GlobalWebhook. */}
    </div>
  );
};

export default GlobalAISettings;
