import React, { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import moment from "moment";

import {
  Dialog,
  DialogContent,
  Button,
  IconButton,
  Typography,
  CircularProgress,
  Tooltip,
  TextField,
  MenuItem,
  Chip,
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import CloseIcon from "@material-ui/icons/Close";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import ImageOutlinedIcon from "@mui/icons-material/ImageOutlined";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import CheckCircleIcon from "@material-ui/icons/CheckCircle";
import BoltIcon from "@mui/icons-material/Bolt";
import ScheduleIcon from "@material-ui/icons/Schedule";
import DraftsOutlinedIcon from "@mui/icons-material/DraftsOutlined";
import LinkOffIcon from "@mui/icons-material/LinkOff";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import SocialPlatformBadge from "../SocialPlatformBadge";
import SocialPostAutomationModal, {
  EMPTY_AUTOMATION,
} from "../SocialPostAutomationModal";
import {
  getPlatformInfo,
  getEffectiveLimit,
  getFormatInfo,
  platformSupportsFormat,
  validateFormatMedia,
  POST_FORMATS,
  TONE_OPTIONS,
} from "../../utils/socialPlatforms";

const useStyles = makeStyles((theme) => {
  const dark = theme.palette.type === "dark";
  return {
    paper: {
      borderRadius: 20,
      overflow: "hidden",
      background: dark ? "#141b20" : "#ffffff",
      backgroundImage: "none",
    },
    header: {
      position: "relative",
      padding: "22px 28px",
      color: "#fff",
      background:
        "linear-gradient(120deg, #0b6b52 0%, #00a884 45%, #25d366 100%)",
      overflow: "hidden",
    },
    headerGlow: {
      position: "absolute",
      top: -70,
      right: -40,
      width: 220,
      height: 220,
      borderRadius: "50%",
      background: "rgba(255,255,255,0.16)",
      filter: "blur(6px)",
      pointerEvents: "none",
    },
    headerTitle: { fontSize: 20, fontWeight: 700, lineHeight: 1.2 },
    headerSubtitle: { fontSize: 13, opacity: 0.9, marginTop: 2 },
    headerClose: { position: "absolute", top: 12, right: 12, color: "#fff" },
    body: {
      padding: 0,
      display: "grid",
      gridTemplateColumns: "minmax(0, 1.15fr) minmax(0, 1fr)",
      [theme.breakpoints.down("sm")]: { gridTemplateColumns: "1fr" },
    },
    column: { padding: 24, display: "flex", flexDirection: "column", gap: 18 },
    columnRight: {
      borderLeft: `1px solid ${dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)"}`,
      background: dark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.015)",
      [theme.breakpoints.down("sm")]: { borderLeft: "none" },
    },
    sectionLabel: {
      fontSize: 12,
      fontWeight: 700,
      letterSpacing: 0.6,
      textTransform: "uppercase",
      color: dark ? "#8696a0" : "#667781",
      marginBottom: 8,
    },
    // Caixa clicável da automação da publicação. Apagada quando não há
    // automação, roxa quando há — o mesmo roxo da IA, que é a cor que o
    // sistema usa para "isso acontece sozinho".
    automationBox: {
      display: "flex",
      alignItems: "center",
      gap: 12,
      padding: "12px 14px",
      borderRadius: 14,
      cursor: "pointer",
      border: `1px dashed ${dark ? "rgba(255,255,255,0.18)" : "#d5dbd9"}`,
      background: dark ? "rgba(255,255,255,0.03)" : "#fafbfb",
      transition: "all .18s ease",
      "&:hover": {
        borderColor: "#7c4dff",
        background: dark ? "rgba(124,77,255,0.12)" : "#f7f4ff",
      },
    },
    automationBoxActive: {
      display: "flex",
      alignItems: "center",
      gap: 12,
      padding: "12px 14px",
      borderRadius: 14,
      cursor: "pointer",
      border: `1px solid ${dark ? "rgba(124,77,255,0.5)" : "#c9b8ff"}`,
      background: dark ? "rgba(124,77,255,0.14)" : "#f7f4ff",
      transition: "all .18s ease",
    },
    automationIcon: {
      width: 34,
      height: 34,
      borderRadius: 10,
      flexShrink: 0,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      color: "#fff",
      background: "linear-gradient(120deg, #7c4dff 0%, #b388ff 100%)",
    },
    automationTitle: {
      fontSize: 13.5,
      fontWeight: 700,
      color: dark ? "#fff" : "#111b21",
    },
    automationHint: {
      fontSize: 12,
      color: dark ? "rgba(255,255,255,0.55)" : "#8696a0",
      marginTop: 2,
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },
    editorWrap: {
      position: "relative",
      borderRadius: 14,
      border: `1px solid ${dark ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.1)"}`,
      background: dark ? "rgba(255,255,255,0.03)" : "#fff",
      transition: "border-color .2s ease, box-shadow .2s ease",
      "&:focus-within": {
        borderColor: "#00a884",
        boxShadow: "0 0 0 3px rgba(0,168,132,0.15)",
      },
    },
    editor: {
      width: "100%",
      minHeight: 170,
      resize: "vertical",
      border: "none",
      outline: "none",
      background: "transparent",
      padding: "14px 16px 8px",
      fontSize: 15,
      lineHeight: 1.5,
      fontFamily: "inherit",
      color: dark ? "#e9edef" : "#111b21",
    },
    editorFooter: {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "6px 12px 10px",
      gap: 8,
    },
    counter: { fontSize: 12, fontWeight: 600 },
    aiButton: {
      textTransform: "none",
      fontWeight: 700,
      borderRadius: 10,
      color: "#fff",
      background: "linear-gradient(120deg, #6d28d9 0%, #9333ea 60%, #c026d3 100%)",
      boxShadow: "0 6px 16px rgba(147,51,234,0.35)",
      "&:hover": {
        background: "linear-gradient(120deg, #5b21b6 0%, #7e22ce 60%, #a21caf 100%)",
      },
      "&.Mui-disabled": { color: "rgba(255,255,255,0.7)", opacity: 0.6 },
    },
    aiPanel: {
      borderRadius: 14,
      padding: 16,
      display: "flex",
      flexDirection: "column",
      gap: 12,
      border: `1px solid ${dark ? "rgba(147,51,234,0.35)" : "rgba(147,51,234,0.25)"}`,
      background: dark
        ? "linear-gradient(135deg, rgba(109,40,217,0.18) 0%, rgba(192,38,211,0.10) 100%)"
        : "linear-gradient(135deg, rgba(109,40,217,0.07) 0%, rgba(192,38,211,0.05) 100%)",
    },
    aiPanelHeader: {
      display: "flex",
      alignItems: "center",
      gap: 8,
      fontWeight: 700,
      fontSize: 14,
      color: dark ? "#e9d5ff" : "#6d28d9",
    },
    creditChip: {
      marginLeft: "auto",
      height: 22,
      fontSize: 11,
      fontWeight: 700,
      background: dark ? "rgba(255,255,255,0.08)" : "rgba(109,40,217,0.1)",
      color: dark ? "#e9d5ff" : "#6d28d9",
    },
    dropzone: {
      borderRadius: 14,
      border: `1.5px dashed ${dark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.16)"}`,
      padding: "18px 16px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      cursor: "pointer",
      color: dark ? "#8696a0" : "#667781",
      fontSize: 14,
      fontWeight: 600,
      transition: "all .2s ease",
      "&:hover": {
        borderColor: "#00a884",
        color: "#00a884",
        background: "rgba(0,168,132,0.06)",
      },
    },
    // Estado de "solte aqui": o usuário precisa ver que a área aceita o
    // arquivo antes de soltar, senão ele solta fora e o navegador abre a
    // imagem numa aba.
    dropzoneActive: {
      borderStyle: "solid",
      borderColor: "#00a884",
      color: "#00a884",
      background: dark ? "rgba(0,168,132,0.16)" : "rgba(0,168,132,0.1)",
      transform: "scale(1.01)",
    },
    mediaGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))",
      gap: 10,
    },
    mediaItem: {
      position: "relative",
      paddingTop: "100%",
      borderRadius: 12,
      overflow: "hidden",
      background: dark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)",
    },
    mediaThumb: {
      position: "absolute",
      inset: 0,
      width: "100%",
      height: "100%",
      objectFit: "cover",
    },
    mediaFile: {
      position: "absolute",
      inset: 0,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: 6,
      fontSize: 11,
      textAlign: "center",
      wordBreak: "break-word",
      color: dark ? "#8696a0" : "#667781",
    },
    mediaRemove: {
      position: "absolute",
      top: 4,
      right: 4,
      padding: 4,
      background: "rgba(0,0,0,0.55)",
      color: "#fff",
      "&:hover": { background: "rgba(0,0,0,0.75)" },
    },
    accountList: {
      display: "flex",
      flexDirection: "column",
      gap: 8,
      maxHeight: 236,
      overflowY: "auto",
      paddingRight: 4,
    },
    accountCard: {
      display: "flex",
      alignItems: "center",
      gap: 12,
      padding: "10px 12px",
      borderRadius: 12,
      cursor: "pointer",
      border: `1px solid ${dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)"}`,
      background: dark ? "rgba(255,255,255,0.03)" : "#fff",
      transition: "all .18s ease",
      "&:hover": { transform: "translateY(-1px)", borderColor: "#00a884" },
    },
    accountCardSelected: {
      borderColor: "#00a884",
      background: dark ? "rgba(0,168,132,0.16)" : "rgba(0,168,132,0.08)",
      boxShadow: "0 6px 18px rgba(0,168,132,0.18)",
    },
    accountName: {
      fontSize: 14,
      fontWeight: 600,
      color: dark ? "#e9edef" : "#111b21",
      lineHeight: 1.2,
    },
    accountPlatform: { fontSize: 12, color: dark ? "#8696a0" : "#667781" },
    accountCheck: { marginLeft: "auto", color: "#00a884" },
    emptyAccounts: {
      borderRadius: 12,
      padding: 18,
      textAlign: "center",
      border: `1px dashed ${dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.14)"}`,
      color: dark ? "#8696a0" : "#667781",
      fontSize: 13,
    },
    formatRow: { display: "flex", gap: 8, flexWrap: "wrap" },
    formatButton: {
      flex: "1 1 0",
      minWidth: 78,
      padding: "8px 6px",
      borderRadius: 12,
      cursor: "pointer",
      fontSize: 12,
      fontWeight: 700,
      textAlign: "center",
      border: `1px solid ${dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)"}`,
      color: dark ? "#8696a0" : "#667781",
      background: dark ? "rgba(255,255,255,0.03)" : "#fff",
      transition: "all .18s ease",
      "&:hover": { borderColor: "#00a884", color: "#00a884" },
    },
    formatButtonActive: {
      borderColor: "transparent",
      color: "#fff",
      background: "linear-gradient(120deg, #6d28d9 0%, #c026d3 100%)",
      boxShadow: "0 6px 18px rgba(147,51,234,0.28)",
      "&:hover": { color: "#fff" },
    },
    formatButtonDisabled: {
      opacity: 0.45,
      cursor: "not-allowed",
      "&:hover": {
        borderColor: dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)",
        color: dark ? "#8696a0" : "#667781",
      },
    },
    formatHint: {
      display: "flex",
      alignItems: "flex-start",
      gap: 6,
      marginTop: 8,
      fontSize: 12,
      lineHeight: 1.4,
      color: dark ? "#8696a0" : "#667781",
    },
    formatWarning: {
      marginTop: 8,
      padding: "8px 10px",
      borderRadius: 10,
      fontSize: 12,
      lineHeight: 1.4,
      color: "#b45309",
      background: "rgba(245,158,11,0.12)",
      border: "1px solid rgba(245,158,11,0.35)",
    },
    modeRow: { display: "flex", gap: 8 },
    modeButton: {
      flex: 1,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: 4,
      padding: "10px 6px",
      borderRadius: 12,
      cursor: "pointer",
      fontSize: 12,
      fontWeight: 700,
      border: `1px solid ${dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)"}`,
      color: dark ? "#8696a0" : "#667781",
      background: dark ? "rgba(255,255,255,0.03)" : "#fff",
      transition: "all .18s ease",
      "&:hover": { borderColor: "#00a884", color: "#00a884" },
    },
    modeButtonActive: {
      borderColor: "#00a884",
      color: "#fff",
      background: "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)",
      boxShadow: "0 6px 18px rgba(0,168,132,0.28)",
      "&:hover": { color: "#fff" },
    },
    preview: {
      borderRadius: 14,
      padding: 14,
      border: `1px solid ${dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)"}`,
      background: dark ? "rgba(255,255,255,0.03)" : "#fff",
    },
    previewText: {
      fontSize: 13,
      lineHeight: 1.5,
      whiteSpace: "pre-wrap",
      wordBreak: "break-word",
      color: dark ? "#e9edef" : "#111b21",
    },
    previewPlaceholder: {
      fontSize: 13,
      fontStyle: "italic",
      color: dark ? "#8696a0" : "#667781",
    },
    footer: {
      display: "flex",
      alignItems: "center",
      gap: 12,
      padding: "14px 24px",
      borderTop: `1px solid ${dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)"}`,
      background: dark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.015)",
    },
    footerHint: { fontSize: 12, color: dark ? "#8696a0" : "#667781" },
    // Aviso do modo "só automação": explica, uma vez e no topo, por que o
    // conteúdo está trancado. Sem ele o usuário tentaria digitar no texto e
    // concluiria que a tela travou.
    lockedNotice: {
      display: "flex",
      alignItems: "flex-start",
      gap: 10,
      padding: "12px 14px",
      borderRadius: 14,
      marginBottom: 16,
      fontSize: 12.5,
      lineHeight: 1.5,
      color: dark ? "#c9d1d9" : "#334155",
      background: dark ? "rgba(94,53,177,0.16)" : "rgba(94,53,177,0.07)",
      border: "1px solid rgba(94,53,177,0.32)",
    },
    lockedNoticeTitle: {
      fontWeight: 700,
      display: "block",
      marginBottom: 2,
      color: dark ? "#e9edef" : "#1e293b",
    },
    // Cartão que substitui o bloco de agendamento quando o post já saiu: o
    // usuário ainda precisa saber quando e onde foi publicado.
    publishedCard: {
      display: "flex",
      alignItems: "center",
      gap: 10,
      padding: "12px 14px",
      borderRadius: 14,
      fontSize: 13,
      fontWeight: 600,
      color: dark ? "#e9edef" : "#111b21",
      background: dark ? "rgba(0,168,132,0.12)" : "rgba(0,168,132,0.08)",
      border: "1px solid rgba(0,168,132,0.32)",
    },
    // Campos apenas de leitura continuam legíveis: o cinza de "desabilitado"
    // do Material some no fundo escuro e deixaria o texto do post ilegível.
    readOnlyBlock: { opacity: 0.72, pointerEvents: "none" },
    cancelButton: { textTransform: "none", fontWeight: 600, borderRadius: 10 },
    submitButton: {
      textTransform: "none",
      fontWeight: 700,
      borderRadius: 10,
      color: "#fff",
      padding: "8px 22px",
      background: "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)",
      boxShadow: "0 6px 18px rgba(0,168,132,0.32)",
      "&:hover": { background: "linear-gradient(120deg, #095843 0%, #00926f 100%)" },
      "&.Mui-disabled": { color: "rgba(255,255,255,0.7)", opacity: 0.55 },
    },
  };
});

const TIMEZONES = [
  "America/Sao_Paulo",
  "America/Manaus",
  "America/Cuiaba",
  "America/Belem",
  "America/Fortaleza",
  "America/Recife",
  "America/Rio_Branco",
  "America/Noronha",
];

const MAX_MEDIA = 10;

const detectTimezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";
  } catch {
    return "America/Sao_Paulo";
  }
};

const SocialPostModal = ({
  open,
  onClose,
  onSaved,
  accounts = [],
  creditInfo,
  initialScheduledFor = null,
  editingPost = null,
  // Criação a partir de uma IDEIA (Postagens > Ideias): o editor nasce com o
  // conteúdo elaborado e a marca de IA quando a ideia foi elaborada por ela.
  initialContent = "",
  initialAiGenerated = false,
}) => {
  const classes = useStyles();
  const fileInputRef = useRef(null);

  const [content, setContent] = useState("");
  const [mediaItems, setMediaItems] = useState([]);
  const [selectedAccounts, setSelectedAccounts] = useState([]);
  const [contentFormat, setContentFormat] = useState("post");
  const [publishMode, setPublishMode] = useState("schedule");
  const [scheduledFor, setScheduledFor] = useState("");
  const [timezone, setTimezone] = useState(detectTimezone());

  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiTone, setAiTone] = useState("profissional");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiGenerated, setAiGenerated] = useState(false);
  const [credits, setCredits] = useState(creditInfo || null);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Automação de comentário desta publicação ("comenta AQUI que eu te mando").
  // Fica no estado do modal e sobe junto com o post: o hub só consegue amarrar
  // a automação depois que o post existe lá.
  // Arrastar e soltar arquivo na área de mídia. O contador existe porque o
  // navegador dispara dragleave ao passar por cima dos filhos da área: sem
  // contar as entradas e saídas, o destaque some enquanto o arquivo ainda está
  // sobre a área.
  const [dragDepth, setDragDepth] = useState(0);

  const [automation, setAutomation] = useState(EMPTY_AUTOMATION);
  const [automationOpen, setAutomationOpen] = useState(false);

  // Publicação já no ar: o conteúdo não volta atrás (a rede não reescreve o
  // post), mas a automação de comentário é um registro à parte no hub e
  // continua editável. O modal abre no mesmo lugar, com o conteúdo à vista só
  // para contexto e a automação liberada.
  //
  // O escopo vem do servidor; a lista de status fica como reserva para o caso
  // de a publicação ser aberta a partir de um registro antigo, sem o campo.
  const somenteAutomacao = editingPost
    ? editingPost.editScope
      ? editingPost.editScope === "automation"
      : ["published", "publishing"].includes(editingPost.status)
    : false;

  useEffect(() => {
    if (!open) return;

    setAiOpen(false);
    setAiPrompt("");
    setAiTone("profissional");
    setCredits(creditInfo || null);
    setDragDepth(0);

    if (editingPost) {
      // Edição: a tela nasce com o que já está salvo. O modo vem do estado da
      // publicação, e não do padrão, senão um rascunho abriria marcado como
      // agendamento e seria publicado sem querer ao salvar.
      setContent(editingPost.content || "");
      setMediaItems(editingPost.mediaItems || []);
      setSelectedAccounts(
        (editingPost.targets || []).map((target) => target.accountId)
      );
      setContentFormat(editingPost.contentFormat || "post");
      setPublishMode(editingPost.status === "draft" ? "draft" : "schedule");
      setScheduledFor(
        editingPost.scheduledFor
          ? moment(editingPost.scheduledFor).format("YYYY-MM-DDTHH:mm")
          : ""
      );
      setTimezone(editingPost.timezone || detectTimezone());
      setAiGenerated(Boolean(editingPost.aiGenerated));

      const salva = editingPost.automation;
      setAutomation(
        salva
          ? {
              ...EMPTY_AUTOMATION,
              ...salva,
              enabled: true,
              keywords: Array.isArray(salva.keywords) ? salva.keywords : [],
            }
          : EMPTY_AUTOMATION
      );
      setAutomationOpen(Boolean(salva));
      return;
    }

    setContent(initialContent || "");
    setMediaItems([]);
    setSelectedAccounts([]);
    setContentFormat("post");
    setPublishMode("schedule");
    // Quando a criação vem de um dia do planner, o agendamento já chega
    // preenchido com aquela data e horário.
    setScheduledFor(initialScheduledFor || "");
    setTimezone(detectTimezone());
    setAiGenerated(Boolean(initialAiGenerated));
    setAutomation(EMPTY_AUTOMATION);
    setAutomationOpen(false);
  }, [open, creditInfo, initialScheduledFor, editingPost, initialContent, initialAiGenerated]);

  const selectedPlatforms = useMemo(
    () =>
      accounts
        .filter((account) => selectedAccounts.includes(account.id))
        .map((account) => account.platform),
    [accounts, selectedAccounts]
  );

  const charLimit = useMemo(
    () => getEffectiveLimit(selectedPlatforms),
    [selectedPlatforms]
  );
  const overLimit = content.length > charLimit;

  const formatInfo = getFormatInfo(contentFormat);

  // Contas já escolhidas que não aceitam o formato atual.
  const incompatibleAccounts = useMemo(
    () =>
      accounts
        .filter(
          (account) =>
            selectedAccounts.includes(account.id) &&
            !platformSupportsFormat(account.platform, contentFormat)
        )
        .map((account) => account.username || getPlatformInfo(account.platform).label),
    [accounts, selectedAccounts, contentFormat]
  );

  const mediaWarning = useMemo(
    () => (publishMode === "draft" ? null : validateFormatMedia(contentFormat, mediaItems)),
    [contentFormat, mediaItems, publishMode]
  );

  // Publicação no ar não troca de conta: a lista mostra só onde ela saiu, em
  // vez de oferecer todas as contas conectadas como se fosse possível mudar.
  const contasVisiveis = useMemo(
    () =>
      somenteAutomacao
        ? accounts.filter((account) => selectedAccounts.includes(account.id))
        : accounts,
    [accounts, selectedAccounts, somenteAutomacao]
  );

  // Um formato só fica disponível se ao menos uma conta conectada o aceita.
  // Sem contas (caso de rascunho), todos seguem selecionáveis.
  const isFormatAvailable = (value) =>
    !accounts.length ||
    accounts.some((account) => platformSupportsFormat(account.platform, value));

  const handleToggleAccount = (accountId) => {
    setSelectedAccounts((prev) =>
      prev.includes(accountId)
        ? prev.filter((id) => id !== accountId)
        : [...prev, accountId]
    );
  };

  const handleFiles = async (files) => {
    const list = Array.from(files || []);
    if (!list.length) return;

    if (mediaItems.length + list.length > MAX_MEDIA) {
      toast.warn(`Você pode anexar no máximo ${MAX_MEDIA} mídias.`);
      return;
    }

    setUploading(true);
    try {
      for (const file of list) {
        const formData = new FormData();
        formData.append("file", file);
        const { data } = await api.post("/social-posts/media", formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        setMediaItems((prev) => [
          ...prev,
          { ...data, previewUrl: URL.createObjectURL(file) },
        ]);
      }
    } catch (err) {
      toastError(err);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Só imagem e vídeo entram. Arrastar um PDF ou uma pasta não pode virar um
  // upload que a rede social vai recusar depois.
  const isAcceptedMedia = (file) => {
    const type = String(file?.type || "");
    return type.startsWith("image/") || type.startsWith("video/");
  };

  const handleDragEnter = (event) => {
    if (uploading) return;
    // Só reage quando o que vem arrastado é arquivo (e não texto selecionado).
    if (!Array.from(event.dataTransfer?.types || []).includes("Files")) return;
    event.preventDefault();
    setDragDepth((prev) => prev + 1);
  };

  const handleDragOver = (event) => {
    if (uploading) return;
    if (!Array.from(event.dataTransfer?.types || []).includes("Files")) return;
    // Sem isto o navegador abre o arquivo numa aba em vez de entregá-lo aqui.
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    setDragDepth((prev) => Math.max(0, prev - 1));
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragDepth(0);
    if (uploading) return;

    const dropped = Array.from(event.dataTransfer?.files || []);
    if (!dropped.length) return;

    const accepted = dropped.filter(isAcceptedMedia);
    const rejected = dropped.length - accepted.length;

    if (rejected > 0) {
      toast.warn(
        rejected === dropped.length
          ? "Arraste imagens ou vídeos. Outros tipos de arquivo não são aceitos."
          : `${rejected} arquivo(s) ignorado(s): só imagens e vídeos são aceitos.`
      );
    }

    if (accepted.length) handleFiles(accepted);
  };

  const handleRemoveMedia = (index) => {
    setMediaItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleGenerate = async () => {
    if (!aiPrompt.trim()) {
      toast.warn("Descreva o que a IA deve escrever.");
      return;
    }

    setAiLoading(true);
    try {
      const { data } = await api.post("/social-posts/ai", {
        prompt: aiPrompt,
        platforms: selectedPlatforms,
        tone: aiTone,
        currentContent: content,
      });
      setContent(data.content || "");
      setAiGenerated(true);
      if (data.creditInfo) setCredits(data.creditInfo);
      toast.success("Texto gerado pela IA.");
    } catch (err) {
      if (err?.response?.status === 402) {
        toast.error("Seus créditos de IA acabaram. Adquira mais para continuar.");
      } else {
        toastError(err);
      }
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmit = async () => {
    // Publicação no ar: o único campo que vai ao servidor é a automação. Mandar
    // o resto seria pedir uma reescrita que a rede recusa.
    if (somenteAutomacao) {
      setSaving(true);
      try {
        await api.put(`/social-posts/${editingPost.id}`, {
          automation: automation.enabled ? automation : null,
        });
        toast.success(
          automation.enabled
            ? "Automação da publicação atualizada."
            : "Automação removida da publicação."
        );
        onSaved?.();
        onClose?.();
      } catch (err) {
        toastError(err);
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!content.trim() && mediaItems.length === 0) {
      toast.warn("Escreva um texto ou adicione uma mídia.");
      return;
    }

    if (publishMode !== "draft" && selectedAccounts.length === 0) {
      toast.warn("Selecione ao menos uma conta para publicar.");
      return;
    }

    if (publishMode !== "draft") {
      if (incompatibleAccounts.length) {
        toast.warn(
          `${formatInfo.label} não é aceito por: ${incompatibleAccounts.join(", ")}.`
        );
        return;
      }
      if (mediaWarning) {
        toast.warn(mediaWarning);
        return;
      }
    }

    if (publishMode === "schedule") {
      if (!scheduledFor) {
        toast.warn("Informe a data e a hora do agendamento.");
        return;
      }
      if (moment(scheduledFor).valueOf() <= Date.now()) {
        toast.warn("O agendamento precisa ser no futuro.");
        return;
      }
    }

    setSaving(true);
    try {
      const corpo = {
        content,
        mediaItems: mediaItems.map(({ url, type, name, size }) => ({
          url,
          type,
          name,
          size,
        })),
        targets: accounts
          .filter((account) => selectedAccounts.includes(account.id))
          .map((account) => ({
            platform: account.platform,
            accountId: account.id,
            username: account.username,
          })),
        publishMode,
        contentFormat,
        // Horário absoluto em UTC: o fuso escolhido serve para exibição e para
        // converter o que o usuário digitou.
        scheduledFor:
          publishMode === "schedule"
            ? moment(scheduledFor).toISOString()
            : null,
        timezone,
        aiGenerated,
        // Rascunho não vai ao hub, então não há post para a automação seguir.
        automation:
          automation.enabled && publishMode !== "draft" ? automation : null,
      };

      let saved = null;
      if (editingPost) {
        const { data } = await api.put(`/social-posts/${editingPost.id}`, corpo);
        saved = data;
      } else {
        const { data } = await api.post("/social-posts", corpo);
        saved = data;
      }

      toast.success(
        editingPost
          ? "Publicação atualizada."
          : publishMode === "now"
          ? "Publicação enviada."
          : publishMode === "schedule"
          ? "Publicação agendada."
          : "Rascunho salvo."
      );
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const submitLabel = somenteAutomacao
    ? "Salvar automação"
    : editingPost
    ? "Salvar alterações"
    : publishMode === "now"
      ? "Publicar agora"
      : publishMode === "schedule"
      ? "Agendar publicação"
      : "Salvar rascunho";

  const modes = [
    { value: "now", label: "Agora", icon: <BoltIcon fontSize="small" /> },
    { value: "schedule", label: "Agendar", icon: <ScheduleIcon fontSize="small" /> },
    {
      value: "draft",
      label: "Rascunho",
      icon: <DraftsOutlinedIcon fontSize="small" />,
    },
  ];

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      maxWidth="md"
      fullWidth
      classes={{ paper: classes.paper }}
    >
      <div className={classes.header}>
        <div className={classes.headerGlow} />
        <Typography className={classes.headerTitle}>
          {somenteAutomacao
            ? "Automação da publicação"
            : editingPost
            ? "Editar publicação"
            : "Nova publicação"}
        </Typography>
        <Typography className={classes.headerSubtitle}>
          {somenteAutomacao
            ? "A publicação já está no ar: o conteúdo fica como está e a automação continua editável"
            : editingPost
            ? "Altere o texto, a mídia, as contas, o agendamento e a automação"
            : "Escreva, agende e publique nos canais conectados da sua empresa"}
        </Typography>
        <IconButton
          className={classes.headerClose}
          size="small"
          onClick={onClose}
          disabled={saving}
        >
          <CloseIcon />
        </IconButton>
      </div>

      <DialogContent className={classes.body} dividers={false}>
        {/* ── Conteúdo ───────────────────────────────────────────────── */}
        <div className={classes.column}>
          {somenteAutomacao && (
            <div className={classes.lockedNotice}>
              <BoltIcon style={{ fontSize: 19, color: "#5e35b1" }} />
              <span>
                <span className={classes.lockedNoticeTitle}>
                  Esta publicação já está no ar
                </span>
                O texto, a mídia, as contas e o formato ficam como estão: a rede
                social não reescreve uma publicação depois de publicada. A
                automação de comentário fica fora do post e continua editável —
                troque o link, a palavra-chave ou a mensagem quando quiser.
              </span>
            </div>
          )}

          <div className={somenteAutomacao ? classes.readOnlyBlock : undefined}>
            <Typography className={classes.sectionLabel}>Conteúdo</Typography>
            <div className={classes.editorWrap}>
              <textarea
                className={classes.editor}
                placeholder="O que você quer publicar hoje?"
                value={content}
                readOnly={somenteAutomacao}
                onChange={(e) => setContent(e.target.value)}
              />
              <div
                className={classes.editorFooter}
                style={somenteAutomacao ? { justifyContent: "flex-end" } : undefined}
              >
                {!somenteAutomacao && (
                  <Button
                    size="small"
                    className={classes.aiButton}
                    startIcon={
                      aiLoading ? (
                        <CircularProgress size={14} style={{ color: "#fff" }} />
                      ) : (
                        <AutoAwesomeIcon fontSize="small" />
                      )
                    }
                    onClick={() => setAiOpen((prev) => !prev)}
                    disabled={aiLoading}
                  >
                    Escrever com IA
                  </Button>
                )}
                <span
                  className={classes.counter}
                  style={{ color: overLimit ? "#e53935" : undefined }}
                >
                  {content.length} / {charLimit}
                </span>
              </div>
            </div>
          </div>

          {aiOpen && (
            <div className={classes.aiPanel}>
              <div className={classes.aiPanelHeader}>
                <AutoAwesomeIcon fontSize="small" />
                Assistente de conteúdo
                {credits && (
                  <Chip
                    size="small"
                    className={classes.creditChip}
                    label={
                      credits.allowed === 0
                        ? "Créditos ilimitados"
                        : `${credits.remaining} crédito(s)`
                    }
                  />
                )}
              </div>
              <TextField
                variant="outlined"
                size="small"
                fullWidth
                multiline
                minRows={2}
                placeholder="Ex.: post divulgando nossa promoção de setembro para clínicas de estética"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
              />
              <div style={{ display: "flex", gap: 10 }}>
                <TextField
                  select
                  variant="outlined"
                  size="small"
                  label="Tom de voz"
                  value={aiTone}
                  onChange={(e) => setAiTone(e.target.value)}
                  style={{ minWidth: 170 }}
                >
                  {TONE_OPTIONS.map((tone) => (
                    <MenuItem key={tone.value} value={tone.value}>
                      {tone.label}
                    </MenuItem>
                  ))}
                </TextField>
                <Button
                  className={classes.aiButton}
                  onClick={handleGenerate}
                  disabled={aiLoading}
                  startIcon={
                    aiLoading ? (
                      <CircularProgress size={14} style={{ color: "#fff" }} />
                    ) : (
                      <AutoAwesomeIcon fontSize="small" />
                    )
                  }
                >
                  {content.trim() ? "Melhorar texto" : "Gerar texto"}
                </Button>
              </div>
              <Typography className={classes.footerHint}>
                Cada geração consome 1 crédito de IA da sua empresa.
              </Typography>
            </div>
          )}

          {/* Na publicação no ar a mídia aparece só para reconhecer o post: a
              área de envio e o botão de remover saem, porque nenhum dos dois
              teria efeito na rede. */}
          {(!somenteAutomacao || mediaItems.length > 0) && (
            <div>
              <Typography className={classes.sectionLabel}>Mídia</Typography>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                multiple
                hidden
                onChange={(e) => handleFiles(e.target.files)}
              />
              {!somenteAutomacao && (
                <div
                  className={`${classes.dropzone} ${
                    dragDepth > 0 ? classes.dropzoneActive : ""
                  }`}
                  onClick={() => !uploading && fileInputRef.current?.click()}
                  onDragEnter={handleDragEnter}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                >
                  {uploading ? (
                    <>
                      <CircularProgress size={18} />
                      Enviando mídia...
                    </>
                  ) : dragDepth > 0 ? (
                    <>
                      <ImageOutlinedIcon />
                      Solte para enviar
                    </>
                  ) : (
                    <>
                      <ImageOutlinedIcon />
                      Arraste imagens ou vídeos, ou clique para escolher
                    </>
                  )}
                </div>
              )}

              {mediaItems.length > 0 && (
                <div
                  className={classes.mediaGrid}
                  style={{ marginTop: somenteAutomacao ? 0 : 12 }}
                >
                  {mediaItems.map((item, index) => (
                    <div className={classes.mediaItem} key={`${item.url}-${index}`}>
                      {String(item.type || "").startsWith("image") ? (
                        <img
                          className={classes.mediaThumb}
                          src={item.previewUrl || item.url}
                          alt={item.name}
                        />
                      ) : (
                        <span className={classes.mediaFile}>{item.name}</span>
                      )}
                      {!somenteAutomacao && (
                        <IconButton
                          className={classes.mediaRemove}
                          size="small"
                          onClick={() => handleRemoveMedia(index)}
                        >
                          <DeleteOutlineIcon style={{ fontSize: 16 }} />
                        </IconButton>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Automação da publicação ──────────────────────────────── */}
          <div>
            <Typography className={classes.sectionLabel}>Automação</Typography>
            <div
              className={
                automation.enabled
                  ? classes.automationBoxActive
                  : classes.automationBox
              }
              onClick={() => setAutomationOpen(true)}
            >
              <div className={classes.automationIcon}>
                <BoltIcon style={{ fontSize: 19 }} />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className={classes.automationTitle}>
                  {automation.enabled
                    ? "Automação ativa nesta publicação"
                    : "Adicionar automação nesta publicação"}
                </div>
                <div className={classes.automationHint}>
                  {automation.enabled
                    ? `${
                        automation.keywords.length
                          ? `Comentou "${automation.keywords.join('", "')}"`
                          : "Qualquer comentário"
                      } → recebe direct automático`
                    : "Quem comentar a palavra-chave recebe sua mensagem no direct"}
                </div>
              </div>
              {automation.enabled ? (
                <Chip
                  size="small"
                  label="Ativa"
                  style={{
                    background: "#ede7ff",
                    color: "#5e35b1",
                    fontWeight: 700,
                  }}
                />
              ) : null}
            </div>
          </div>
        </div>

        {/* ── Destino e publicação ───────────────────────────────────── */}
        <div className={`${classes.column} ${classes.columnRight}`}>
          <div className={somenteAutomacao ? classes.readOnlyBlock : undefined}>
            <Typography className={classes.sectionLabel}>
              {somenteAutomacao ? "Publicado em" : "Contas conectadas"}
            </Typography>
            {contasVisiveis.length === 0 ? (
              <div className={classes.emptyAccounts}>
                <LinkOffIcon style={{ fontSize: 26, marginBottom: 6 }} />
                <div>
                  {somenteAutomacao ? (
                    <>
                      As contas desta publicação não estão mais conectadas.
                      Reconecte-as na aba
                      <strong> Canais</strong> para mexer na automação.
                    </>
                  ) : (
                    <>
                      Nenhuma rede social conectada. Conecte seus canais na aba
                      <strong> Canais</strong> para publicar.
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className={classes.accountList}>
                {contasVisiveis.map((account) => {
                  const selected = selectedAccounts.includes(account.id);
                  const info = getPlatformInfo(account.platform);
                  return (
                    <div
                      key={account.id}
                      className={`${classes.accountCard} ${
                        selected ? classes.accountCardSelected : ""
                      }`}
                      onClick={() => handleToggleAccount(account.id)}
                    >
                      <SocialPlatformBadge platform={account.platform} size={34} />
                      <div style={{ minWidth: 0 }}>
                        <div className={classes.accountName}>
                          {account.username || info.label}
                        </div>
                        <div className={classes.accountPlatform}>{info.label}</div>
                      </div>
                      {selected && (
                        <CheckCircleIcon className={classes.accountCheck} />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className={somenteAutomacao ? classes.readOnlyBlock : undefined}>
            <Typography className={classes.sectionLabel}>Formato</Typography>
            <div className={classes.formatRow}>
              {POST_FORMATS.map((format) => {
                const available = isFormatAvailable(format.value);
                const active = contentFormat === format.value;
                return (
                  <Tooltip
                    key={format.value}
                    title={
                      available
                        ? format.hint
                        : "Nenhuma conta conectada aceita este formato."
                    }
                    arrow
                  >
                    <div
                      className={`${classes.formatButton} ${
                        active ? classes.formatButtonActive : ""
                      } ${available ? "" : classes.formatButtonDisabled}`}
                      onClick={() => available && setContentFormat(format.value)}
                    >
                      {format.label}
                    </div>
                  </Tooltip>
                );
              })}
            </div>

            <div className={classes.formatHint}>
              <InfoOutlinedIcon style={{ fontSize: 15, marginTop: 1 }} />
              <span>{formatInfo.hint}</span>
            </div>

            {incompatibleAccounts.length > 0 && (
              <div className={classes.formatWarning}>
                {formatInfo.label} não é aceito por:{" "}
                {incompatibleAccounts.join(", ")}. Desmarque essas contas ou
                troque o formato.
              </div>
            )}

            {mediaWarning && (
              <div className={classes.formatWarning}>{mediaWarning}</div>
            )}
          </div>

          {somenteAutomacao ? (
            <div>
              <Typography className={classes.sectionLabel}>Publicação</Typography>
              <div className={classes.publishedCard}>
                <CheckCircleIcon style={{ fontSize: 20, color: "#00a884" }} />
                <span>
                  {editingPost?.status === "publishing"
                    ? "Saindo agora nas redes selecionadas."
                    : `Publicada em ${moment(
                        editingPost?.scheduledFor || editingPost?.updatedAt
                      ).format("DD/MM/YYYY [às] HH:mm")}.`}
                </span>
              </div>
            </div>
          ) : (
          <div>
            <Typography className={classes.sectionLabel}>Publicação</Typography>
            <div className={classes.modeRow}>
              {modes.map((mode) => (
                <div
                  key={mode.value}
                  className={`${classes.modeButton} ${
                    publishMode === mode.value ? classes.modeButtonActive : ""
                  }`}
                  onClick={() => setPublishMode(mode.value)}
                >
                  {mode.icon}
                  {mode.label}
                </div>
              ))}
            </div>

            {publishMode === "schedule" && (
              <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                <TextField
                  type="datetime-local"
                  variant="outlined"
                  size="small"
                  label="Data e hora"
                  InputLabelProps={{ shrink: true }}
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  fullWidth
                />
                <TextField
                  select
                  variant="outlined"
                  size="small"
                  label="Fuso"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  style={{ minWidth: 170 }}
                >
                  {Array.from(new Set([timezone, ...TIMEZONES])).map((zone) => (
                    <MenuItem key={zone} value={zone}>
                      {zone.replace("America/", "").replace("_", " ")}
                    </MenuItem>
                  ))}
                </TextField>
              </div>
            )}
          </div>
          )}

          <div>
            <Typography className={classes.sectionLabel}>Pré-visualização</Typography>
            <div className={classes.preview}>
              <div
                style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}
              >
                {selectedPlatforms.length === 0 ? (
                  <span className={classes.previewPlaceholder}>
                    Selecione uma conta para ver como o post será entregue.
                  </span>
                ) : (
                  Array.from(new Set(selectedPlatforms)).map((platform) => (
                    <SocialPlatformBadge
                      key={platform}
                      platform={platform}
                      size={26}
                    />
                  ))
                )}
              </div>
              {content.trim() ? (
                <div className={classes.previewText}>{content}</div>
              ) : (
                <div className={classes.previewPlaceholder}>
                  O texto da publicação aparece aqui.
                </div>
              )}
            </div>
          </div>
        </div>
      </DialogContent>

      <SocialPostAutomationModal
        open={automationOpen}
        onClose={() => setAutomationOpen(false)}
        onSave={setAutomation}
        value={automation}
        targetAccounts={accounts.filter((account) =>
          selectedAccounts.includes(account.id)
        )}
      />

      <div className={classes.footer}>
        <Typography className={classes.footerHint}>
          {somenteAutomacao
            ? automation.enabled
              ? "Só a automação é salva: a publicação segue no ar como está."
              : "Sem automação: quem comentar não recebe direct automático."
            : publishMode === "draft"
            ? "O rascunho fica salvo aqui e não é enviado às redes."
            : `${selectedAccounts.length} conta(s) selecionada(s)`}
        </Typography>
        <div style={{ marginLeft: "auto", display: "flex", gap: 10 }}>
          <Button
            className={classes.cancelButton}
            onClick={onClose}
            disabled={saving}
          >
            Cancelar
          </Button>
          <Tooltip
            title={
              somenteAutomacao
                ? ""
                : overLimit
                ? "O texto excede o limite da plataforma"
                : publishMode !== "draft" && mediaWarning
                ? mediaWarning
                : publishMode !== "draft" && incompatibleAccounts.length
                ? `${formatInfo.label} não é aceito por: ${incompatibleAccounts.join(", ")}`
                : ""
            }
            arrow
          >
            <span>
              <Button
                className={classes.submitButton}
                onClick={handleSubmit}
                disabled={
                  saving ||
                  // Publicação no ar: nada do conteúdo é reenviado, então
                  // aviso de mídia, de formato ou de limite de texto não tem
                  // por que travar o salvamento da automação.
                  (!somenteAutomacao &&
                    (uploading ||
                      overLimit ||
                      (publishMode !== "draft" &&
                        (Boolean(mediaWarning) ||
                          incompatibleAccounts.length > 0))))
                }
                startIcon={
                  saving ? (
                    <CircularProgress size={16} style={{ color: "#fff" }} />
                  ) : null
                }
              >
                {submitLabel}
              </Button>
            </span>
          </Tooltip>
        </div>
      </div>
    </Dialog>
  );
};

export default SocialPostModal;
