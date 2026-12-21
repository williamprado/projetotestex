import React, { useState, useEffect, useRef, useCallback, useContext } from "react";
import { createPortal } from "react-dom";
import {
  Box,
  Paper,
  Typography,
  TextField,
  IconButton,
  Button,
  List,
  ListItem,
  ListItemText,
  CircularProgress,
  Chip,
  Tooltip,
  Menu,
  MenuItem,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import SendIcon from "@material-ui/icons/Send";
import AttachFileIcon from "@material-ui/icons/AttachFile";
import CloseIcon from "@material-ui/icons/Close";
import ComputerIcon from "@mui/icons-material/Computer";
import AddCommentIcon from "@mui/icons-material/AddComment";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import MoreVertIcon from "@material-ui/icons/MoreVert";
import PushPinIcon from "@mui/icons-material/PushPin";
import ArchiveIcon from "@material-ui/icons/Archive";
import UnarchiveIcon from "@material-ui/icons/Unarchive";
import EditIcon from "@material-ui/icons/Edit";
import CheckBoxIcon from "@material-ui/icons/CheckBox";
import CreateNewFolderIcon from "@material-ui/icons/CreateNewFolder";
import FolderIcon from "@material-ui/icons/Folder";
import FolderOpenIcon from "@material-ui/icons/FolderOpen";
import Checkbox from "@material-ui/core/Checkbox";
import PsychologyIcon from "@mui/icons-material/Psychology";
import BuildIcon from "@material-ui/icons/Build";
import PeopleIcon from "@material-ui/icons/People";
import { toast } from "react-toastify";

import ScheduleIcon from "@material-ui/icons/Schedule";
import MemoryIcon from "@material-ui/icons/Memory";
import VolumeUpIcon from "@material-ui/icons/VolumeUp";
import InsertEmoticonIcon from "@material-ui/icons/InsertEmoticon";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import ConfirmationModal from "../../components/ConfirmationModal";
import AiCopilotRoutinesModal from "../../components/AiCopilotRoutinesModal";
import AiCopilotChannelsModal from "../../components/AiCopilotChannelsModal";
import AiCopilotSettingsModal from "../../components/AiCopilotSettingsModal";
import SettingsInputAntennaIcon from "@material-ui/icons/SettingsInputAntenna";
import TuneIcon from "@material-ui/icons/Tune";
import AiCopilotMcpModal from "../../components/AiCopilotMcpModal";
import AiCopilotActionCard from "../../components/AiCopilotActionCard";
import AgentComputerPanel from "../../components/AgentComputerPanel";
import AiCopilotAudioInput from "../../components/AiCopilotAudioInput";
import { AuthContext } from "../../context/Auth/AuthContext";
import { usePlanPermissions } from "../../context/PlanPermissionsContext";

const useStyles = makeStyles((theme) => {
  const dark = theme.palette.type === "dark";
  const surface = dark ? "rgba(255,255,255,0.03)" : "#fff";
  const line = dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.07)";
  const gradient = "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)";
  return {
    root: {
      display: "flex",
      flexDirection: "column",
      // A área reservada pelo layout já desconta cabeçalho, menu superior e
      // barra do celular. Altura fixa em 100vh aqui sobrava e escondia a caixa
      // de digitação atrás da barra inferior.
      height: "100%",
      minHeight: 0,
      padding: theme.spacing(3),
      background: dark ? theme.palette.background.default : "#f6f8f9",
      [theme.breakpoints.down("sm")]: { padding: theme.spacing(1.5) },
    },

    hero: {
      position: "relative",
      overflow: "hidden",
      flexShrink: 0,
      borderRadius: 20,
      padding: "22px 26px",
      color: "#fff",
      marginBottom: 18,
      background:
        "linear-gradient(120deg, #062c22 0%, #0b6b52 42%, #00a884 100%)",
      boxShadow: "0 14px 34px rgba(11,107,82,0.28)",
      display: "flex",
      alignItems: "center",
      gap: 18,
      flexWrap: "wrap",
      [theme.breakpoints.down("sm")]: { padding: "18px", borderRadius: 16 },
    },
    heroGlow: {
      position: "absolute",
      top: -90,
      right: -30,
      width: 260,
      height: 260,
      borderRadius: "50%",
      background: "rgba(255,255,255,0.14)",
      filter: "blur(4px)",
      pointerEvents: "none",
    },
    heroIcon: {
      width: 54,
      height: 54,
      borderRadius: 16,
      flexShrink: 0,
      background: "rgba(255,255,255,0.16)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      backdropFilter: "blur(4px)",
    },
    heroTitle: { fontSize: 24, fontWeight: 800, lineHeight: 1.15 },
    heroSubtitle: { fontSize: 14, opacity: 0.92, marginTop: 4, maxWidth: 560 },
    heroMeta: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 },
    heroPill: {
      height: 24,
      fontSize: 11.5,
      fontWeight: 700,
      color: "#fff",
      background: "rgba(255,255,255,0.16)",
      border: "1px solid rgba(255,255,255,0.28)",
    },
    heroPillOn: {
      background: "rgba(255,255,255,0.92)",
      color: "#0b6b52",
      border: "1px solid transparent",
    },
    heroActions: {
      marginLeft: "auto",
      display: "flex",
      gap: 8,
      flexWrap: "wrap",
      justifyContent: "flex-end",
      zIndex: 1,
    },
    newButton: {
      textTransform: "none",
      fontWeight: 700,
      borderRadius: 12,
      padding: "9px 20px",
      color: "#0b6b52",
      background: "#fff",
      boxShadow: "0 8px 20px rgba(0,0,0,0.18)",
      "&:hover": { background: "#eafff7" },
    },
    ghostButton: {
      textTransform: "none",
      fontWeight: 600,
      borderRadius: 12,
      color: "#fff",
      border: "1px solid rgba(255,255,255,0.45)",
      "&:hover": { background: "rgba(255,255,255,0.12)" },
    },

    workspace: {
      flex: 1,
      minHeight: 0,
      display: "flex",
      gap: 16,
      [theme.breakpoints.down("sm")]: { flexDirection: "column", gap: 10 },
    },

    sidebar: {
      width: 290,
      flexShrink: 0,
      display: "flex",
      flexDirection: "column",
      borderRadius: 18,
      border: `1px solid ${line}`,
      background: surface,
      boxShadow: dark ? "none" : "0 6px 18px rgba(17,27,33,0.06)",
      overflow: "hidden",
      [theme.breakpoints.down("sm")]: { width: "100%", maxHeight: 190 },
    },
    sidebarTitle: {
      padding: "14px 16px 10px",
      fontSize: 11,
      fontWeight: 800,
      letterSpacing: 0.8,
      textTransform: "uppercase",
      color: dark ? "#8696a0" : "#667781",
    },
    conversationList: { flex: 1, overflowY: "auto", padding: "0 8px 10px" },
    sidebarHeader: {
      display: "flex",
      alignItems: "center",
      gap: 2,
      padding: "10px 10px 4px",
    },
    sidebarHeaderTitle: {
      flex: 1,
      fontSize: 11,
      fontWeight: 800,
      letterSpacing: 0.8,
      textTransform: "uppercase",
      color: dark ? "#8696a0" : "#667781",
    },
    sidebarSearch: { padding: "0 10px 8px" },
    sidebarSearchField: {
      "& .MuiOutlinedInput-root": { height: 34, fontSize: 13, borderRadius: 10 },
      "& .MuiOutlinedInput-input": { padding: "8px 10px" },
    },
    bulkBar: {
      display: "flex",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 2,
      padding: "6px 8px 8px",
      borderTop: `1px solid ${line}`,
      borderBottom: `1px solid ${line}`,
      background: dark ? "rgba(0,168,132,0.10)" : "#eef8f4",
    },
    bulkCount: {
      width: "100%",
      fontSize: 11.5,
      fontWeight: 700,
      color: dark ? "#d1f4e8" : "#0b6b52",
      padding: "0 2px 2px",
    },
    bulkButton: {
      fontSize: 11,
      fontWeight: 700,
      textTransform: "none",
      minWidth: 0,
      padding: "3px 6px",
    },
    sectionLabel: {
      display: "flex",
      alignItems: "center",
      gap: 4,
      padding: "8px 8px 4px",
      fontSize: 10.5,
      fontWeight: 800,
      letterSpacing: 0.6,
      textTransform: "uppercase",
      color: dark ? "#8696a0" : "#667781",
      cursor: "pointer",
      userSelect: "none",
    },
    folderRow: {
      display: "flex",
      alignItems: "center",
      gap: 6,
      padding: "5px 4px 5px 8px",
      borderRadius: 10,
      cursor: "pointer",
      color: dark ? "#e9edef" : "#111b21",
      "&:hover": { background: dark ? "rgba(255,255,255,0.05)" : "#f2f6f5" },
    },
    folderName: {
      flex: 1,
      fontSize: 12.5,
      fontWeight: 700,
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },
    folderCount: {
      fontSize: 10.5,
      fontWeight: 700,
      color: dark ? "#8696a0" : "#667781",
      background: dark ? "rgba(255,255,255,0.08)" : "#e9efee",
      borderRadius: 999,
      padding: "1px 7px",
    },
    conversationItem: {
      position: "relative",
      borderRadius: 12,
      marginBottom: 4,
      paddingRight: 108,
      transition: "background .16s ease",
      "&:hover": { background: dark ? "rgba(255,255,255,0.05)" : "#f2f6f5" },
    },
    conversationItemActive: {
      background: dark ? "rgba(0,168,132,0.16)" : "#e6f7f1",
      boxShadow: "inset 3px 0 0 #00a884",
      "&:hover": { background: dark ? "rgba(0,168,132,0.2)" : "#ddf3ec" },
    },
    conversationItemSelected: {
      background: dark ? "rgba(0,168,132,0.24)" : "#d8f3ea",
      "&:hover": { background: dark ? "rgba(0,168,132,0.28)" : "#cdeee2" },
    },
    conversationItemSelecting: { paddingRight: 8 },
    conversationActions: {
      position: "absolute",
      right: 2,
      top: "50%",
      transform: "translateY(-50%)",
      display: "flex",
      alignItems: "center",
    },
    pinBadge: { fontSize: 13, color: "#00a884", marginRight: 3, verticalAlign: "middle" },
    emptyConversations: {
      padding: "18px 16px",
      fontSize: 12.5,
      lineHeight: 1.5,
      color: dark ? "#8696a0" : "#667781",
    },

    chatArea: {
      flex: 1,
      minWidth: 0,
      display: "flex",
      flexDirection: "column",
      borderRadius: 18,
      border: `1px solid ${line}`,
      background: surface,
      boxShadow: dark ? "none" : "0 6px 18px rgba(17,27,33,0.06)",
      overflow: "hidden",
    },
    chatHeader: {
      display: "flex",
      alignItems: "center",
      gap: 8,
      padding: "10px 18px",
      borderBottom: `1px solid ${line}`,
      background: dark ? "rgba(255,255,255,0.02)" : "#fbfdfc",
      flexShrink: 0,
    },
    chatHeaderTitle: {
      fontSize: 13,
      fontWeight: 700,
      color: dark ? "#e9edef" : "#111b21",
    },
    chatHeaderHint: {
      marginLeft: "auto",
      fontSize: 11,
      color: dark ? "#8696a0" : "#667781",
    },
    messages: {
      flex: 1,
      overflowY: "auto",
      padding: theme.spacing(2.5),
      display: "flex",
      flexDirection: "column",
      gap: theme.spacing(1.5),
    },
    bubbleUser: {
      alignSelf: "flex-end",
      maxWidth: "75%",
      padding: "11px 16px",
      borderRadius: "16px 16px 4px 16px",
      background: gradient,
      color: "#fff",
      boxShadow: "0 6px 16px rgba(0,168,132,0.24)",
      whiteSpace: "pre-wrap",
      wordBreak: "break-word",
    },
    bubbleAssistant: {
      alignSelf: "flex-start",
      maxWidth: "85%",
      padding: "11px 16px",
      borderRadius: "16px 16px 16px 4px",
      border: `1px solid ${line}`,
      background: dark ? "rgba(255,255,255,0.05)" : "#f4f7f6",
      color: dark ? "#e9edef" : "#111b21",
      whiteSpace: "pre-wrap",
      wordBreak: "break-word",
    },
    toolChips: { display: "flex", gap: 4, flexWrap: "wrap", marginTop: 8 },
    toolChip: {
      height: 21,
      fontSize: 10.5,
      fontWeight: 600,
      borderRadius: 999,
      borderColor: dark ? "rgba(255,255,255,0.18)" : "rgba(0,0,0,0.14)",
    },

    inputArea: {
      display: "flex",
      gap: 10,
      padding: theme.spacing(1.5, 2, 2),
      borderTop: `1px solid ${line}`,
      alignItems: "flex-end",
    },
    inputField: {
      "& .MuiOutlinedInput-root": {
        borderRadius: 16,
        background: dark ? "rgba(255,255,255,0.05)" : "#f4f7f6",
        "& fieldset": { borderColor: line },
        "&:hover fieldset": { borderColor: "#00a884" },
        "&.Mui-focused fieldset": { borderColor: "#00a884" },
      },
    },
    sendButton: {
      width: 44,
      height: 44,
      flexShrink: 0,
      color: "#fff",
      background: gradient,
      boxShadow: "0 6px 16px rgba(0,168,132,0.3)",
      "&:hover": {
        background: "linear-gradient(120deg, #0a5f49 0%, #009677 100%)",
      },
      "&.Mui-disabled": {
        background: dark ? "rgba(255,255,255,0.08)" : "#e3e8e6",
        color: dark ? "rgba(255,255,255,0.3)" : "#b5bfbb",
        boxShadow: "none",
      },
    },

    emptyState: {
      flex: 1,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      padding: theme.spacing(3),
      textAlign: "center",
      overflowY: "auto",
    },
    emptyHalo: {
      width: 84,
      height: 84,
      borderRadius: "50%",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 6,
      color: "#fff",
      background: gradient,
      boxShadow: "0 12px 30px rgba(0,168,132,0.32)",
    },
    emptyTitle: {
      fontSize: 19,
      fontWeight: 800,
      color: dark ? "#e9edef" : "#111b21",
    },
    emptyText: {
      fontSize: 13.5,
      lineHeight: 1.5,
      maxWidth: 480,
      color: dark ? "#8696a0" : "#667781",
    },
    suggestions: {
      display: "flex",
      gap: 8,
      flexWrap: "wrap",
      justifyContent: "center",
      marginTop: theme.spacing(2),
      maxWidth: 720,
    },
    pill: {
      padding: "7px 16px",
      borderRadius: 999,
      fontSize: 12.5,
      fontWeight: 700,
      cursor: "pointer",
      border: `1px solid ${line}`,
      background: dark ? "rgba(255,255,255,0.04)" : "#fff",
      color: dark ? "#8696a0" : "#667781",
      transition: "all .18s ease",
      "&:hover": { borderColor: "#00a884", color: "#00a884" },
    },
    pillActive: {
      borderColor: "transparent",
      color: "#fff",
      background: gradient,
      boxShadow: "0 6px 16px rgba(0,168,132,0.26)",
      "&:hover": { color: "#fff" },
    },
    pillDisabled: { opacity: 0.5, pointerEvents: "none" },
  };
});

const TOOL_LABELS = {
  get_crm_overview: "Visão geral do CRM",
  get_stale_leads: "Leads esfriando",
  get_ticket_stats: "Estatísticas de atendimento",
  get_attendant_performance: "Desempenho de atendentes",
  get_campaign_stats: "Resultados de campanhas",
  search_leads: "Busca de leads",
  get_pipeline_stages: "Estágios do funil",
  get_users: "Usuários da equipe",
  get_open_tickets: "Tickets em aberto",
  get_contact_lists: "Listas de contatos",
  save_memory: "Memória salva",
  search_memory: "Memória consultada",
  propose_move_lead: "Proposta: mover lead",
  propose_add_lead_note: "Proposta: adicionar nota",
  propose_mark_lead_won: "Proposta: marcar ganho",
  propose_mark_lead_lost: "Proposta: marcar perdido",
  propose_create_lead: "Proposta: criar lead",
  propose_create_task: "Proposta: criar tarefa",
  propose_assign_ticket: "Proposta: atribuir ticket",
  propose_create_campaign_draft: "Proposta: rascunho de campanha",
  get_tags: "Etiquetas",
  propose_create_tag: "Proposta: criar etiqueta",
  propose_create_pipeline: "Proposta: criar funil",
  propose_create_automation: "Proposta: criar automação",
  propose_create_campaign_from_stage: "Proposta: campanha do estágio",
  propose_create_routine: "Proposta: criar rotina",
  propose_add_mcp_server: "Proposta: conectar integração",
  get_finance_overview: "Visão financeira",
  get_invoices: "Faturas consultadas",
  search_clients: "Busca de clientes",
  propose_create_invoice: "Proposta: gerar fatura",
  propose_update_invoice_status: "Proposta: status da fatura",
  propose_send_invoice_charge: "Proposta: cobrar pelo WhatsApp",
  propose_create_finance_transaction: "Proposta: lançar receita/despesa",
  propose_create_finance_category: "Proposta: criar categoria",
  propose_create_finance_goal: "Proposta: criar meta",
  propose_create_finance_debt: "Proposta: cadastrar dívida",
};

const toolLabel = (name) =>
  TOOL_LABELS[name] || (name.startsWith("mcp__") ? "Integração externa" : name);

const ACTION_STATUS = {
  pending: { label: "Aguardando aprovação", color: "#ed6c02" },
  executed: { label: "Executada", color: "#2e7d32" },
  rejected: { label: "Rejeitada", color: "#757575" },
  failed: { label: "Falhou", color: "#c62828" },
};

const SUGGESTIONS = [
  "Como está meu funil de vendas hoje?",
  "Quais leads estão esfriando e precisam de follow-up?",
  "Como está o atendimento esta semana?",
  "Qual atendente resolveu mais tickets nos últimos 7 dias?",
  "Como foram minhas últimas campanhas?",
  "Quais faturas estão vencidas? Cobre pelo WhatsApp.",
];

// Linhas "📎 url" (anexos do gestor) viram miniatura clicável; o resto do
// texto segue como está.
const ATTACHMENT_LINE = /^📎\s+(https?:\/\/\S+)$/;
const renderMessageContent = (content) => {
  const text = String(content || "");
  if (!text.includes("📎 ")) return text;
  const lines = text.split("\n");
  return lines.map((line, index) => {
    const match = line.match(ATTACHMENT_LINE);
    if (!match) {
      return (
        <React.Fragment key={`l-${index}`}>
          {line}
          {index < lines.length - 1 ? "\n" : ""}
        </React.Fragment>
      );
    }
    const url = match[1];
    const isImage = /\.(png|jpe?g|gif|webp)(\?.*)?$/i.test(url);
    return (
      <div key={`a-${index}`} style={{ marginTop: 6 }}>
        <a href={url} target="_blank" rel="noopener noreferrer">
          {isImage ? (
            <img
              src={url}
              alt="anexo"
              style={{ maxWidth: 220, maxHeight: 220, borderRadius: 8, display: "block" }}
            />
          ) : (
            "📎 anexo"
          )}
        </a>
      </div>
    );
  });
};

const EMOJIS = [
  "😀", "😁", "😂", "🙂", "😉", "😍", "😎", "🤔", "😢", "😡",
  "👍", "👏", "🙏", "💪", "🤝", "🎉", "🔥", "✅", "⚠️", "❤️",
  "📈", "📊", "💰", "📅", "⏰", "📎", "🚀", "💡", "✨", "👀",
];

// No modo inline (aba Copiloto IA do módulo de conversas) a lista de conversas
// do copiloto precisa aparecer na coluna esquerda do Atendimentos, no lugar da
// lista de atendimentos. O portal leva o markup — e todo o estado de busca,
// pastas, fixar, renomear e excluir — para o container daquela coluna.
const PortalHost = ({ host, children }) =>
  host ? createPortal(children, host) : children;

const AiCopilot = ({ inline = false, listHost = null }) => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const { canAccess } = usePlanPermissions();
  const isAdmin = user?.profile === "admin" || user?.profile === "super";
  const [mcpOpen, setMcpOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [autoApprove, setAutoApprove] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [currentConversationId, setCurrentConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [speechLoadingId, setSpeechLoadingId] = useState(null);
  const [speechAudioForId, setSpeechAudioForId] = useState(null);
  const [speechUrl, setSpeechUrl] = useState("");
  const speechUrlRef = useRef(null);
  // Anexos prontos para ir com a próxima mensagem (já enviados ao backend).
  const [attachments, setAttachments] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [emojiAnchor, setEmojiAnchor] = useState(null);
  const fileInputRef = useRef(null);
  const [creditInfo, setCreditInfo] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  // Organização da lista: pastas, fixar/arquivar, seleção em massa (admin).
  const [folders, setFolders] = useState([]);
  const [search, setSearch] = useState("");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [convMenuAnchor, setConvMenuAnchor] = useState(null);
  const [menuConversation, setMenuConversation] = useState(null);
  const [folderMenuAnchor, setFolderMenuAnchor] = useState(null);
  const [folderMenuTarget, setFolderMenuTarget] = useState(null);
  const [renameTarget, setRenameTarget] = useState(null);
  const [renameValue, setRenameValue] = useState("");
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [folderRenameTarget, setFolderRenameTarget] = useState(null);
  const [folderName, setFolderName] = useState("");
  const [moveDialogOpen, setMoveDialogOpen] = useState(false);
  const [moveIds, setMoveIds] = useState([]);
  const [moveFolderId, setMoveFolderId] = useState("none");
  const [deleteFolderTarget, setDeleteFolderTarget] = useState(null);
  const [collapsedFolders, setCollapsedFolders] = useState([]);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [routinesOpen, setRoutinesOpen] = useState(false);
  const [channelsOpen, setChannelsOpen] = useState(false);
  const [agents, setAgents] = useState([]);
  const [selectedAgent, setSelectedAgent] = useState("geral");
  // Fase 2: conversa em grupo — seleção múltipla ao criar, agente por
  // mensagem (ou automático com o Geral conduzindo) e gerenciar membros.
  const [groupMode, setGroupMode] = useState(false);
  const [groupAgentKeys, setGroupAgentKeys] = useState([]);
  const [targetAgentKey, setTargetAgentKey] = useState("auto");
  const [agentsMenuAnchor, setAgentsMenuAnchor] = useState(null);
  const [agentComputerOpen, setAgentComputerOpen] = useState(false);
  const [memoriesOpen, setMemoriesOpen] = useState(false);
  const [memories, setMemories] = useState([]);
  const [memoryFilter, setMemoryFilter] = useState("all");
  const [actions, setActions] = useState([]);
  const [resolvingActionId, setResolvingActionId] = useState(null);
  const messagesEndRef = useRef(null);

  useEffect(() => () => {
    if (speechUrlRef.current) URL.revokeObjectURL(speechUrlRef.current);
  }, []);

  const speakReply = async message => {
    if (speechLoadingId) return;
    setSpeechLoadingId(message.id);
    try {
      const { data } = await api.post("/ai-copilot/speech", { text: String(message.content || "").slice(0, 1200) }, { responseType: "blob", timeout: 120000 });
      const url = URL.createObjectURL(data);
      if (speechUrlRef.current) URL.revokeObjectURL(speechUrlRef.current);
      speechUrlRef.current = url;
      setSpeechUrl(url);
      setSpeechAudioForId(message.id);
    } catch (err) {
      toastError(err);
    } finally {
      setSpeechLoadingId(null);
    }
  };

  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 60);
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const { data } = await api.get("/ai-copilot/conversations");
      setConversations(Array.isArray(data) ? data : []);
    } catch (err) {
      toastError(err);
    }
  }, []);

  const loadFolders = useCallback(async () => {
    try {
      const { data } = await api.get("/ai-copilot/folders");
      setFolders(Array.isArray(data) ? data : []);
    } catch (err) {
      setFolders([]);
    }
  }, []);

  const loadCredits = useCallback(async () => {
    try {
      const { data } = await api.get("/ai-copilot/credits");
      setCreditInfo(data);
    } catch (err) {
      // silencioso — créditos são informativos
    }
  }, []);

  useEffect(() => {
    loadConversations();
    loadFolders();
    loadCredits();
    api
      .get("/ai-copilot/agents")
      .then(({ data }) => setAgents(Array.isArray(data) ? data : []))
      .catch(() => setAgents([]));
    api
      .get("/ai-copilot/auto-approve")
      .then(({ data }) => setAutoApprove(Boolean(data?.autoApprove)))
      .catch(() => {});
  }, [loadConversations, loadFolders, loadCredits]);

  const toggleAutoApprove = async () => {
    const next = !autoApprove;
    try {
      await api.put("/ai-copilot/auto-approve", { autoApprove: next });
      setAutoApprove(next);
      toast.success(
        next
          ? "Modo autônomo ativado: ações de baixo risco (lead, tarefa, etiqueta, nota, rotina) executam sem aprovação."
          : "Modo autônomo desativado: todas as ações exigem aprovação."
      );
    } catch (err) {
      toastError(err);
    }
  };

  const openMemories = async (agentKey) => {
    setMemoriesOpen(true);
    setMemoryFilter(agentKey || "all");
    try {
      const { data } = await api.get("/ai-copilot/memories");
      setMemories(Array.isArray(data) ? data : []);
    } catch (err) {
      toastError(err);
    }
  };

  const handleDeleteMemory = async (memoryId) => {
    try {
      await api.delete(`/ai-copilot/memories/${memoryId}`);
      setMemories((prev) => prev.filter((memory) => memory.id !== memoryId));
    } catch (err) {
      toastError(err);
    }
  };

  const openConversation = async (conversationId) => {
    try {
      const { data } = await api.get(
        `/ai-copilot/conversations/${conversationId}/messages`
      );
      setCurrentConversationId(conversationId);
      setMessages(data.messages || []);
      setActions(data.actions || []);
      setTargetAgentKey("auto");
      if (data.conversation) {
        setConversations((prev) =>
          prev.map((conversation) =>
            conversation.id === conversationId
              ? { ...conversation, ...data.conversation }
              : conversation
          )
        );
      }
      scrollToBottom();
    } catch (err) {
      toastError(err);
    }
  };

  const startNewConversation = () => {
    setCurrentConversationId(null);
    setMessages([]);
    setActions([]);
    setInput("");
    setGroupMode(false);
    setGroupAgentKeys([]);
    setTargetAgentKey("auto");
  };

  const resolveAction = async (actionId, decision, overrides) => {
    setResolvingActionId(actionId);
    try {
      const { data } = await api.post(
        `/ai-copilot/actions/${actionId}/${decision}`,
        decision === "approve" && overrides ? { overrides } : undefined
      );
      setActions((prev) =>
        prev.map((action) => (action.id === actionId ? { ...action, ...data } : action))
      );
      if (decision === "approve") {
        toast.success(
          data.status === "executed"
            ? "Ação aprovada e executada."
            : "Ação aprovada, mas a execução falhou. Veja o detalhe no card."
        );
      }
    } catch (err) {
      toastError(err);
    } finally {
      setResolvingActionId(null);
    }
  };

  const handleDeleteConversation = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/ai-copilot/conversations/${deleteTarget.id}`);
      toast.success("Conversa excluída.");
      if (currentConversationId === deleteTarget.id) {
        startNewConversation();
      }
      setDeleteTarget(null);
      loadConversations();
    } catch (err) {
      toastError(err);
    }
  };

  // ---------------------------------------------------------------------
  // Organização da lista: fixar/renomear/arquivar, pastas e ações em massa.
  // ---------------------------------------------------------------------

  const patchConversation = async (conversation, patch, successMessage) => {
    try {
      const { data } = await api.put(
        `/ai-copilot/conversations/${conversation.id}`,
        patch
      );
      setConversations((prev) =>
        prev.map((item) =>
          item.id === conversation.id ? { ...item, ...data } : item
        )
      );
      if (successMessage) toast.success(successMessage);
      return true;
    } catch (err) {
      toastError(err);
      return false;
    }
  };

  const exitSelection = () => {
    setSelectionMode(false);
    setSelectedIds([]);
  };

  const toggleSelected = (conversationId) => {
    setSelectedIds((prev) =>
      prev.includes(conversationId)
        ? prev.filter((id) => id !== conversationId)
        : [...prev, conversationId]
    );
  };

  const togglePin = async (conversation) => {
    await patchConversation(
      conversation,
      { isPinned: !conversation.isPinned },
      conversation.isPinned ? "Conversa desafixada." : "Conversa fixada."
    );
  };

  const toggleArchive = async (conversation) => {
    await patchConversation(
      conversation,
      { isArchived: !conversation.isArchived },
      conversation.isArchived ? "Conversa desarquivada." : "Conversa arquivada."
    );
  };

  const openConversationMenu = (event, conversation) => {
    event.stopPropagation();
    setConvMenuAnchor(event.currentTarget);
    setMenuConversation(conversation);
  };

  const closeConversationMenu = () => {
    setConvMenuAnchor(null);
    setMenuConversation(null);
  };

  const openRenameDialog = (conversation) => {
    closeConversationMenu();
    setRenameTarget(conversation);
    setRenameValue(conversation.title || "");
  };

  const handleRenameConversation = async () => {
    const title = renameValue.trim();
    if (!renameTarget) return;
    if (!title) {
      toast.error("Informe um nome para a conversa.");
      return;
    }
    const ok = await patchConversation(
      renameTarget,
      { title },
      "Conversa renomeada."
    );
    if (ok) {
      setRenameTarget(null);
      setRenameValue("");
    }
  };

  const openMoveDialog = (ids) => {
    closeConversationMenu();
    const list = Array.isArray(ids) ? ids.filter(Boolean) : [];
    if (!list.length) return;
    const selectedConversation = conversations.find(
      (conversation) => conversation.id === list[0]
    );
    setMoveIds(list);
    setMoveFolderId(
      list.length === 1 && selectedConversation?.folderId
        ? String(selectedConversation.folderId)
        : "none"
    );
    setMoveDialogOpen(true);
  };

  const handleMoveConversations = async () => {
    if (!moveIds.length) return;
    const folderId = moveFolderId === "none" ? null : Number(moveFolderId);
    try {
      if (moveIds.length === 1) {
        const conversation = conversations.find(
          (item) => item.id === moveIds[0]
        );
        if (!conversation) return;
        const ok = await patchConversation(
          conversation,
          { folderId },
          "Conversa movida."
        );
        if (!ok) return;
      } else {
        await api.post("/ai-copilot/conversations/bulk", {
          action: "move",
          conversationIds: moveIds,
          folderId,
        });
        toast.success(`${moveIds.length} conversas movidas.`);
        await loadConversations();
      }
      setMoveDialogOpen(false);
      setMoveIds([]);
      if (selectionMode) exitSelection();
    } catch (err) {
      toastError(err);
    }
  };

  const runBulkAction = async (action) => {
    if (!selectedIds.length) return;
    setBulkBusy(true);
    try {
      await api.post("/ai-copilot/conversations/bulk", {
        action,
        conversationIds: selectedIds,
      });
      const messages = {
        pin: "Conversas fixadas.",
        unpin: "Conversas desafixadas.",
        archive: "Conversas arquivadas.",
        unarchive: "Conversas desarquivadas.",
        delete: "Conversas excluídas.",
      };
      toast.success(messages[action] || "Ação concluída.");
      if (
        action === "delete" &&
        selectedIds.includes(currentConversationId)
      ) {
        startNewConversation();
      }
      exitSelection();
      setBulkDeleteOpen(false);
      await loadConversations();
    } catch (err) {
      toastError(err);
    } finally {
      setBulkBusy(false);
    }
  };

  const openFolderDialog = (folder) => {
    setFolderMenuAnchor(null);
    setFolderMenuTarget(null);
    setFolderRenameTarget(folder || null);
    setFolderName(folder?.name || "");
    setFolderDialogOpen(true);
  };

  const handleSaveFolder = async () => {
    const name = folderName.trim();
    if (!name) {
      toast.error("Informe um nome para a pasta.");
      return;
    }
    try {
      if (folderRenameTarget) {
        await api.put(`/ai-copilot/folders/${folderRenameTarget.id}`, { name });
        toast.success("Pasta renomeada.");
      } else {
        await api.post("/ai-copilot/folders", { name });
        toast.success("Pasta criada.");
      }
      setFolderDialogOpen(false);
      setFolderName("");
      setFolderRenameTarget(null);
      await loadFolders();
    } catch (err) {
      toastError(err);
    }
  };

  const handleDeleteFolder = async () => {
    if (!deleteFolderTarget) return;
    try {
      await api.delete(`/ai-copilot/folders/${deleteFolderTarget.id}`);
      toast.success("Pasta excluída. As conversas voltaram para Recentes.");
      setDeleteFolderTarget(null);
      await Promise.all([loadFolders(), loadConversations()]);
    } catch (err) {
      toastError(err);
    }
  };

  const toggleFolderCollapsed = (folderId) => {
    setCollapsedFolders((prev) =>
      prev.includes(folderId)
        ? prev.filter((id) => id !== folderId)
        : [...prev, folderId]
    );
  };

  const handlePickFile = async (event) => {
    const file = event.target.files && event.target.files[0];
    if (event.target) event.target.value = "";
    if (!file) return;
    if (!/^(image|video)\//i.test(file.type || "") && file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) {
      toast.error("Envie uma imagem, um PDF ou um vídeo.");
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const { data } = await api.post("/ai-copilot/attachments", form, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setAttachments((prev) => [...prev, data]);
    } catch (err) {
      toastError(err);
    } finally {
      setUploading(false);
    }
  };

  const removeAttachment = (url) =>
    setAttachments((prev) => prev.filter((item) => item.url !== url));

  const sendMessage = async (text) => {
    const message = (text ?? input).trim();
    const anexos = text === undefined ? attachments : [];
    if ((!message && anexos.length === 0) || sending) return;

    // Fase 2: criar conversa em grupo (Geral + especialistas escolhidos) e,
    // em grupo já existente, permitir que a mensagem vá direto a um agente.
    const existingConversation = conversations.find(
      (conversation) => conversation.id === currentConversationId
    );
    const groupConversation =
      Array.isArray(existingConversation?.agentKeys) &&
      existingConversation.agentKeys.length > 1;
    const creatingGroup = !currentConversationId && groupMode && groupAgentKeys.length > 0;
    const requestedAgentKeys = creatingGroup
      ? Array.from(new Set(["geral", ...groupAgentKeys]))
      : undefined;

    setInput("");
    setAttachments([]);
    setSending(true);
    setMessages((prev) => [
      ...prev,
      {
        id: `tmp-user-${Date.now()}`,
        role: "user",
        content: anexos.length
          ? `${message}${message ? "\n" : ""}${anexos.map((a) => `📎 ${a.url}`).join("\n")}`
          : message,
      },
    ]);
    scrollToBottom();

    try {
      const { data } = await api.post("/ai-copilot/chat", {
        conversationId: currentConversationId,
        message,
        attachments: anexos,
        agentKey: currentConversationId || creatingGroup ? undefined : selectedAgent,
        agentKeys: requestedAgentKeys,
        targetAgentKey:
          groupConversation && targetAgentKey !== "auto" ? targetAgentKey : undefined,
      });

      setCurrentConversationId(data.conversationId);
      setMessages((prev) => [
        ...prev,
        {
          id: `tmp-assistant-${Date.now()}`,
          role: "assistant",
          content: data.reply,
          toolCalls: data.toolCalls || [],
          agentKey: data.agentKey || "geral",
        },
      ]);
      if (data.creditInfo) setCreditInfo((prev) => ({ ...prev, ...data.creditInfo }));
      if (Array.isArray(data.actions)) setActions(data.actions);
      loadConversations();
    } catch (err) {
      const payload = err?.response?.data;
      const friendly =
        payload?.error === "NO_CREDITS"
          ? "Créditos de IA do dia esgotados. Aguarde o reset diário ou fale com o administrador."
          : payload?.message || payload?.error || "Erro ao enviar mensagem.";
      setMessages((prev) => [
        ...prev,
        {
          id: `tmp-error-${Date.now()}`,
          role: "assistant",
          content: `⚠️ ${friendly}`,
        },
      ]);
    } finally {
      setSending(false);
      scrollToBottom();
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  };

  const creditsLabel = () => {
    if (!creditInfo) return null;
    if (creditInfo.usageMode === "own") return "Usando sua própria chave de IA";
    if (!creditInfo.allowed || creditInfo.allowed <= 0) return null;
    return `Créditos hoje: ${creditInfo.remaining ?? 0}/${creditInfo.allowed}`;
  };

  // Memória por agente: agentKey vazio = memória da empresa (compartilhada).
  const memoryAgentName = (agentKey) => {
    if (!agentKey) return "Empresa";
    return agents.find((agent) => agent.key === agentKey)?.name || agentKey;
  };
  const filteredMemories = memories.filter((memory) => {
    if (memoryFilter === "all") return true;
    if (memoryFilter === "company") return !memory.agentKey;
    return memory.agentKey === memoryFilter;
  });
  const currentConversation = conversations.find(
    (conversation) => conversation.id === currentConversationId
  );
  const activeAgentKey = currentConversation?.agentKey || selectedAgent;
  const activeAgentName =
    agents.find((agent) => agent.key === activeAgentKey)?.name || "Geral";
  const agentDisplayName = (key) => {
    if (!key) return "Geral";
    return agents.find((agent) => agent.key === key)?.name || key;
  };
  const isGroupConversation =
    Array.isArray(currentConversation?.agentKeys) &&
    currentConversation.agentKeys.length > 1;
  const groupMemberKeys = isGroupConversation ? currentConversation.agentKeys : [];
  const groupHeaderLabel = isGroupConversation
    ? `Grupo · ${groupMemberKeys.map(agentDisplayName).join(", ")}`
    : activeAgentName;

  const toggleGroupMember = async (key) => {
    if (!currentConversationId) return;
    const nextKeys = groupMemberKeys.includes(key)
      ? groupMemberKeys.filter((memberKey) => memberKey !== key)
      : [...groupMemberKeys, key];
    if (!nextKeys.length) {
      toast.error("A conversa precisa de ao menos um agente.");
      return;
    }
    try {
      const { data } = await api.put(
        `/ai-copilot/conversations/${currentConversationId}/agents`,
        { agentKeys: nextKeys }
      );
      setConversations((prev) =>
        prev.map((conversation) =>
          conversation.id === currentConversationId
            ? { ...conversation, ...data }
            : conversation
        )
      );
      if (key === targetAgentKey || nextKeys.length < 2) setTargetAgentKey("auto");
      setAgentsMenuAnchor(null);
      toast.success("Agentes do grupo atualizados.");
    } catch (err) {
      toastError(err);
    }
  };

  // Lista agrupada: fixadas, pastas, recentes e arquivadas.
  const normalizedSearch = search.trim().toLowerCase();
  const matchesSearch = (conversation) =>
    !normalizedSearch ||
    String(conversation.title || "")
      .toLowerCase()
      .includes(normalizedSearch);
  const visibleConversations = conversations.filter(
    (conversation) => !conversation.isArchived && matchesSearch(conversation)
  );
  const pinnedConversations = visibleConversations.filter(
    (conversation) => conversation.isPinned
  );
  const archivedConversations = conversations.filter(
    (conversation) => conversation.isArchived && matchesSearch(conversation)
  );
  const folderIds = new Set(folders.map((folder) => folder.id));
  // Se a lista de pastas falhar, as conversas com folderId não podem sumir:
  // elas caem em "Recentes" até a lista de pastas voltar.
  const recentConversations = visibleConversations.filter(
    (conversation) =>
      !conversation.isPinned &&
      (!conversation.folderId || !folderIds.has(conversation.folderId))
  );
  const folderItems = (folderId) =>
    visibleConversations.filter(
      (conversation) =>
        !conversation.isPinned && conversation.folderId === folderId
    );

  const renderConversationItem = (conversation) => {
    const selected = selectedIds.includes(conversation.id);
    const subtitle =
      conversation.agentKeys && conversation.agentKeys.length > 1
        ? `Grupo · ${conversation.agentKeys.map(agentDisplayName).join(", ")}`
        : conversation.agentKey && conversation.agentKey !== "geral"
          ? agentDisplayName(conversation.agentKey)
          : null;

    return (
      <ListItem
        key={conversation.id}
        button
        className={[
          classes.conversationItem,
          conversation.id === currentConversationId
            ? classes.conversationItemActive
            : "",
          selected ? classes.conversationItemSelected : "",
          selectionMode ? classes.conversationItemSelecting : "",
        ]
          .filter(Boolean)
          .join(" ")}
        onClick={() =>
          selectionMode
            ? toggleSelected(conversation.id)
            : openConversation(conversation.id)
        }
      >
        {selectionMode && (
          <Checkbox
            size="small"
            checked={selected}
            onClick={(event) => event.stopPropagation()}
            onChange={() => toggleSelected(conversation.id)}
            style={{ padding: 4, marginLeft: 2 }}
          />
        )}
        <ListItemText
          primary={
            <>
              {conversation.isPinned && (
                <PushPinIcon className={classes.pinBadge} />
              )}
              {conversation.title || "Conversa"}
            </>
          }
          primaryTypographyProps={{ noWrap: true, variant: "body2" }}
          secondary={subtitle}
          secondaryTypographyProps={{ variant: "caption" }}
        />
        {!selectionMode && (
          <div className={classes.conversationActions}>
            <Tooltip title={conversation.isPinned ? "Desafixar" : "Fixar"}>
              <IconButton
                size="small"
                onClick={(event) => {
                  event.stopPropagation();
                  togglePin(conversation);
                }}
              >
                <PushPinIcon
                  fontSize="small"
                  style={{
                    color: conversation.isPinned ? "#00a884" : undefined,
                    opacity: conversation.isPinned ? 1 : 0.55,
                  }}
                />
              </IconButton>
            </Tooltip>
            <IconButton
              size="small"
              onClick={(event) => openConversationMenu(event, conversation)}
            >
              <MoreVertIcon fontSize="small" />
            </IconButton>
            <IconButton
              size="small"
              onClick={(event) => {
                event.stopPropagation();
                setDeleteTarget(conversation);
              }}
            >
              <DeleteOutlineIcon fontSize="small" />
            </IconButton>
          </div>
        )}
      </ListItem>
    );
  };

  return (
    <Box
      className={classes.root}
      style={
        inline
          ? { padding: 0, height: "100%", minHeight: 0, background: "transparent" }
          : undefined
      }
    >
      <AiCopilotChannelsModal
        open={channelsOpen}
        onClose={() => setChannelsOpen(false)}
      />

      <AiCopilotSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />

      <AiCopilotRoutinesModal
        open={routinesOpen}
        onClose={() => setRoutinesOpen(false)}
      />
      <AiCopilotMcpModal open={mcpOpen} onClose={() => setMcpOpen(false)} />
      <Dialog
        open={memoriesOpen}
        onClose={() => setMemoriesOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Memória do Copiloto</DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" color="textSecondary" style={{ marginBottom: 12 }}>
            Cada agente tem memória própria; a memória da empresa é compartilhada
            com todos os agentes e usada como contexto em qualquer conversa.
          </Typography>
          <Box display="flex" alignItems="center" gridGap={6} flexWrap="wrap" marginBottom={1.5}>
            <Chip
              size="small"
              label="Todas"
              clickable
              color={memoryFilter === "all" ? "primary" : "default"}
              onClick={() => setMemoryFilter("all")}
            />
            <Chip
              size="small"
              label="Empresa"
              clickable
              color={memoryFilter === "company" ? "primary" : "default"}
              onClick={() => setMemoryFilter("company")}
            />
            {agents.map((agent) => (
              <Chip
                key={agent.key}
                size="small"
                label={agent.name}
                clickable
                color={memoryFilter === agent.key ? "primary" : "default"}
                onClick={() => setMemoryFilter(agent.key)}
              />
            ))}
          </Box>
          {filteredMemories.length === 0 ? (
            <Typography variant="body2" color="textSecondary">
              Nenhum fato memorizado ainda. Durante as conversas, peça ao
              Copiloto para lembrar decisões, metas e preferências — elas
              aparecem aqui e são usadas como contexto nas conversas.
            </Typography>
          ) : (
            <List dense>
              {filteredMemories.map((memory) => (
                <ListItem key={memory.id} divider>
                  <ListItemText
                    primary={memory.content}
                    secondary={
                      <Box component="span" display="inline-flex" alignItems="center" gridGap={6}>
                        <Chip
                          size="small"
                          label={memoryAgentName(memory.agentKey)}
                          variant={memory.agentKey ? "default" : "outlined"}
                          style={{ height: 18, fontSize: 10 }}
                        />
                        {memory.createdAt
                          ? new Date(memory.createdAt).toLocaleString("pt-BR")
                          : null}
                      </Box>
                    }
                  />
                  <IconButton
                    size="small"
                    edge="end"
                    onClick={() => handleDeleteMemory(memory.id)}
                  >
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </ListItem>
              ))}
            </List>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setMemoriesOpen(false)}>Fechar</Button>
        </DialogActions>
      </Dialog>
      <AgentComputerPanel
        open={agentComputerOpen}
        onClose={() => setAgentComputerOpen(false)}
        onSessionStarted={() => setAgentComputerOpen(false)}
      />
      <ConfirmationModal
        title={deleteTarget ? `Excluir "${deleteTarget.title || "conversa"}"?` : ""}
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConversation}
      >
        Esta ação não pode ser desfeita.
      </ConfirmationModal>
      <ConfirmationModal
        title={
          selectedIds.length
            ? `Excluir ${selectedIds.length} conversa(s)?`
            : "Excluir conversas?"
        }
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={() => runBulkAction("delete")}
      >
        As conversas selecionadas e todo o histórico delas serão removidos. Esta
        ação não pode ser desfeita.
      </ConfirmationModal>
      <ConfirmationModal
        title={
          deleteFolderTarget
            ? `Excluir a pasta "${deleteFolderTarget.name}"?`
            : ""
        }
        open={Boolean(deleteFolderTarget)}
        onClose={() => setDeleteFolderTarget(null)}
        onConfirm={handleDeleteFolder}
      >
        As conversas desta pasta não são excluídas: elas voltam para "Recentes".
      </ConfirmationModal>

      {/* Menu ⋮ de cada conversa */}
      <Menu
        anchorEl={convMenuAnchor}
        open={Boolean(convMenuAnchor)}
        onClose={closeConversationMenu}
        getContentAnchorEl={null}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        <MenuItem
          onClick={() => menuConversation && openRenameDialog(menuConversation)}
        >
          <EditIcon fontSize="small" style={{ marginRight: 10 }} />
          Renomear
        </MenuItem>
        <MenuItem
          onClick={async () => {
            const conversation = menuConversation;
            closeConversationMenu();
            if (conversation) await togglePin(conversation);
          }}
        >
          <PushPinIcon fontSize="small" style={{ marginRight: 10 }} />
          {menuConversation?.isPinned ? "Desafixar" : "Fixar"}
        </MenuItem>
        <MenuItem
          onClick={async () => {
            const conversation = menuConversation;
            closeConversationMenu();
            if (conversation) await toggleArchive(conversation);
          }}
        >
          {menuConversation?.isArchived ? (
            <UnarchiveIcon fontSize="small" style={{ marginRight: 10 }} />
          ) : (
            <ArchiveIcon fontSize="small" style={{ marginRight: 10 }} />
          )}
          {menuConversation?.isArchived ? "Desarquivar" : "Arquivar"}
        </MenuItem>
        <MenuItem
          onClick={() =>
            menuConversation && openMoveDialog([menuConversation.id])
          }
        >
          <FolderIcon fontSize="small" style={{ marginRight: 10 }} />
          Mover para pasta
        </MenuItem>
        <MenuItem
          style={{ color: "#d93025" }}
          onClick={() => {
            const conversation = menuConversation;
            closeConversationMenu();
            if (conversation) setDeleteTarget(conversation);
          }}
        >
          <DeleteOutlineIcon fontSize="small" style={{ marginRight: 10 }} />
          Excluir
        </MenuItem>
      </Menu>

      {/* Menu ⋮ de cada pasta */}
      <Menu
        anchorEl={folderMenuAnchor}
        open={Boolean(folderMenuAnchor)}
        onClose={() => {
          setFolderMenuAnchor(null);
          setFolderMenuTarget(null);
        }}
        getContentAnchorEl={null}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        <MenuItem
          onClick={() => folderMenuTarget && openFolderDialog(folderMenuTarget)}
        >
          <EditIcon fontSize="small" style={{ marginRight: 10 }} />
          Renomear pasta
        </MenuItem>
        <MenuItem
          style={{ color: "#d93025" }}
          onClick={() => {
            const folder = folderMenuTarget;
            setFolderMenuAnchor(null);
            setFolderMenuTarget(null);
            if (folder) setDeleteFolderTarget(folder);
          }}
        >
          <DeleteOutlineIcon fontSize="small" style={{ marginRight: 10 }} />
          Excluir pasta
        </MenuItem>
      </Menu>

      <Dialog
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Renomear conversa</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            variant="outlined"
            label="Nome da conversa"
            value={renameValue}
            onChange={(event) => setRenameValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                handleRenameConversation();
              }
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRenameTarget(null)}>Cancelar</Button>
          <Button
            variant="contained"
            color="primary"
            onClick={handleRenameConversation}
          >
            Salvar
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={folderDialogOpen}
        onClose={() => setFolderDialogOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>
          {folderRenameTarget ? "Renomear pasta" : "Nova pasta"}
        </DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            variant="outlined"
            label="Nome da pasta"
            placeholder="Ex.: Atendimento, Empresa, Projetos"
            value={folderName}
            onChange={(event) => setFolderName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                handleSaveFolder();
              }
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setFolderDialogOpen(false)}>Cancelar</Button>
          <Button variant="contained" color="primary" onClick={handleSaveFolder}>
            Salvar
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={moveDialogOpen}
        onClose={() => setMoveDialogOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>
          {moveIds.length > 1
            ? `Mover ${moveIds.length} conversas`
            : "Mover conversa"}
        </DialogTitle>
        <DialogContent>
          <TextField
            select
            fullWidth
            margin="dense"
            variant="outlined"
            label="Pasta de destino"
            value={moveFolderId}
            onChange={(event) => setMoveFolderId(event.target.value)}
          >
            <MenuItem value="none">Sem pasta (Recentes)</MenuItem>
            {folders.map((folder) => (
              <MenuItem key={folder.id} value={String(folder.id)}>
                {folder.name}
              </MenuItem>
            ))}
          </TextField>
          {isAdmin && folders.length === 0 && (
            <Typography variant="caption" style={{ display: "block", marginTop: 8 }}>
              Nenhuma pasta criada ainda. Use o botão de nova pasta na lista de
              conversas.
            </Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setMoveDialogOpen(false)}>Cancelar</Button>
          <Button
            variant="contained"
            color="primary"
            onClick={handleMoveConversations}
          >
            Mover
          </Button>
        </DialogActions>
      </Dialog>

      <div
        className={classes.hero}
        style={
          inline
            ? {
                borderRadius: 0,
                marginBottom: 0,
                padding: "8px 12px",
                gap: 10,
                boxShadow: "none",
                flexShrink: 0,
              }
            : undefined
        }
      >
        <div className={classes.heroGlow} />
        {!inline && (
          <div className={classes.heroIcon}>
            <PsychologyIcon style={{ fontSize: 28 }} />
          </div>
        )}
        <div>
          {!inline && (
            <>
              <Typography className={classes.heroTitle}>Copiloto IA</Typography>
              <Typography className={classes.heroSubtitle}>
                Seu diretor de operação dentro do sistema: pergunte sobre funil,
                atendimento e campanhas — ele consulta os dados reais antes de
                responder.
              </Typography>
            </>
          )}
          <div className={classes.heroMeta}>
            {creditsLabel() && (
              <Chip
                size="small"
                className={classes.heroPill}
                label={creditsLabel()}
              />
            )}
            {isAdmin && (
              <Tooltip title="Com o modo autônomo ativo, ações de baixo risco (criar lead, tarefa, etiqueta, nota, rotina) são executadas sem aprovação. Ações estruturais (campanhas, automações, funis, tickets, integrações) sempre exigem aprovação.">
                <Chip
                  size="small"
                  clickable
                  className={`${classes.heroPill} ${
                    autoApprove ? classes.heroPillOn : ""
                  }`}
                  label={autoApprove ? "Autônomo: ON" : "Autônomo: OFF"}
                  onClick={toggleAutoApprove}
                />
              </Tooltip>
            )}
          </div>
        </div>
        <div className={classes.heroActions}>
          {isAdmin && (
            <Button
              className={classes.ghostButton}
              startIcon={<BuildIcon />}
              onClick={() => setMcpOpen(true)}
            >
              Integrações
            </Button>
          )}
          <Button
            className={classes.ghostButton}
            startIcon={<MemoryIcon />}
            onClick={() => openMemories()}
          >
            Memória
          </Button>
          <Button
            className={classes.ghostButton}
            startIcon={<ScheduleIcon />}
            onClick={() => setRoutinesOpen(true)}
          >
            Rotinas
          </Button>
          <Button
            className={classes.ghostButton}
            startIcon={<SettingsInputAntennaIcon />}
            onClick={() => setChannelsOpen(true)}
          >
            Canais
          </Button>
          <Button
            className={classes.ghostButton}
            startIcon={<TuneIcon />}
            onClick={() => setSettingsOpen(true)}
          >
            Configuração
          </Button>
          <Button
            className={classes.newButton}
            startIcon={<AddCommentIcon />}
            onClick={startNewConversation}
          >
            Nova conversa
          </Button>
          {canAccess("agentComputer") && (
            <Button
              className={classes.ghostButton}
              startIcon={<ComputerIcon />}
              onClick={() => setAgentComputerOpen(true)}
            >
              Computador do Agente
            </Button>
          )}
        </div>
      </div>

      <div
        className={classes.workspace}
        style={inline ? { gap: 0 } : undefined}
      >
      <PortalHost host={inline ? listHost : null}>
      <div
        className={classes.sidebar}
        style={
          inline
            ? {
                width: "100%",
                height: "100%",
                border: 0,
                borderRadius: 0,
                background: "transparent",
                boxShadow: "none",
              }
            : undefined
        }
      >
        <div className={classes.sidebarHeader}>
          <Typography className={classes.sidebarHeaderTitle}>Conversas</Typography>
          {isAdmin && (
            <Tooltip
              title={
                selectionMode
                  ? "Cancelar seleção"
                  : "Selecionar conversas (ações em massa)"
              }
            >
              <IconButton
                size="small"
                onClick={() =>
                  selectionMode ? exitSelection() : setSelectionMode(true)
                }
              >
                <CheckBoxIcon
                  fontSize="small"
                  style={{ color: selectionMode ? "#00a884" : undefined }}
                />
              </IconButton>
            </Tooltip>
          )}
          {isAdmin && (
            <Tooltip title="Criar pasta">
              <IconButton size="small" onClick={() => openFolderDialog(null)}>
                <CreateNewFolderIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </div>

        <div className={classes.sidebarSearch}>
          <TextField
            fullWidth
            variant="outlined"
            size="small"
            placeholder="Buscar conversa..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className={classes.sidebarSearchField}
          />
        </div>

        {selectionMode && (
          <div className={classes.bulkBar}>
            <span className={classes.bulkCount}>
              {selectedIds.length} selecionada(s)
            </span>
            <Button
              size="small"
              className={classes.bulkButton}
              startIcon={<PushPinIcon style={{ fontSize: 14 }} />}
              disabled={!selectedIds.length || bulkBusy}
              onClick={() => runBulkAction("pin")}
            >
              Fixar
            </Button>
            <Button
              size="small"
              className={classes.bulkButton}
              disabled={!selectedIds.length || bulkBusy}
              onClick={() => runBulkAction("unpin")}
            >
              Desafixar
            </Button>
            <Button
              size="small"
              className={classes.bulkButton}
              startIcon={<ArchiveIcon style={{ fontSize: 14 }} />}
              disabled={!selectedIds.length || bulkBusy}
              onClick={() => runBulkAction("archive")}
            >
              Arquivar
            </Button>
            <Button
              size="small"
              className={classes.bulkButton}
              startIcon={<UnarchiveIcon style={{ fontSize: 14 }} />}
              disabled={!selectedIds.length || bulkBusy}
              onClick={() => runBulkAction("unarchive")}
            >
              Desarquivar
            </Button>
            <Button
              size="small"
              className={classes.bulkButton}
              startIcon={<FolderIcon style={{ fontSize: 14 }} />}
              disabled={!selectedIds.length || bulkBusy}
              onClick={() => openMoveDialog(selectedIds)}
            >
              Mover
            </Button>
            <Button
              size="small"
              className={classes.bulkButton}
              style={{ color: "#d93025" }}
              startIcon={<DeleteOutlineIcon style={{ fontSize: 14 }} />}
              disabled={!selectedIds.length || bulkBusy}
              onClick={() => setBulkDeleteOpen(true)}
            >
              Excluir
            </Button>
            <Button
              size="small"
              className={classes.bulkButton}
              disabled={bulkBusy}
              onClick={() => {
                const allIds = visibleConversations.map(
                  (conversation) => conversation.id
                );
                setSelectedIds((prev) =>
                  prev.length === allIds.length ? [] : allIds
                );
              }}
            >
              Todos
            </Button>
            <Button
              size="small"
              className={classes.bulkButton}
              disabled={bulkBusy}
              onClick={exitSelection}
            >
              Cancelar
            </Button>
          </div>
        )}

        {conversations.length === 0 ? (
          <Typography className={classes.emptyConversations}>
            Nenhuma conversa ainda. Comece em "Nova conversa" — cada assunto
            guarda o próprio histórico.
          </Typography>
        ) : (
          <List dense className={classes.conversationList}>
            {pinnedConversations.length > 0 && (
              <>
                <div className={classes.sectionLabel}>
                  <PushPinIcon style={{ fontSize: 13 }} />
                  Fixadas
                </div>
                {pinnedConversations.map(renderConversationItem)}
              </>
            )}

            {folders.map((folder) => {
              const items = folderItems(folder.id);
              const collapsed = collapsedFolders.includes(folder.id);
              return (
                <React.Fragment key={`folder-${folder.id}`}>
                  <div
                    className={classes.folderRow}
                    onClick={() => toggleFolderCollapsed(folder.id)}
                  >
                    {collapsed ? (
                      <FolderIcon style={{ fontSize: 16 }} />
                    ) : (
                      <FolderOpenIcon style={{ fontSize: 16 }} />
                    )}
                    <span className={classes.folderName}>{folder.name}</span>
                    <span className={classes.folderCount}>{items.length}</span>
                    {isAdmin && (
                      <IconButton
                        size="small"
                        onClick={(event) => {
                          event.stopPropagation();
                          setFolderMenuAnchor(event.currentTarget);
                          setFolderMenuTarget(folder);
                        }}
                      >
                        <MoreVertIcon style={{ fontSize: 16 }} />
                      </IconButton>
                    )}
                  </div>
                  {!collapsed && (
                    <>
                      {items.length === 0 ? (
                        <Typography
                          className={classes.emptyConversations}
                          style={{ padding: "4px 14px 8px", fontSize: 11.5 }}
                        >
                          Nenhuma conversa nesta pasta. Use ⋮ → "Mover para
                          pasta".
                        </Typography>
                      ) : (
                        items.map(renderConversationItem)
                      )}
                    </>
                  )}
                </React.Fragment>
              );
            })}

            {recentConversations.length > 0 && (
              <>
                <div className={classes.sectionLabel}>
                  <ScheduleIcon style={{ fontSize: 13 }} />
                  Recentes
                </div>
                {recentConversations.map(renderConversationItem)}
              </>
            )}

            {archivedConversations.length > 0 && (
              <>
                <div
                  className={classes.sectionLabel}
                  onClick={() => setArchivedOpen((current) => !current)}
                >
                  <ArchiveIcon style={{ fontSize: 13 }} />
                  Arquivadas ({archivedConversations.length})
                </div>
                {archivedOpen &&
                  archivedConversations.map(renderConversationItem)}
              </>
            )}

            {pinnedConversations.length === 0 &&
              recentConversations.length === 0 &&
              folders.every((folder) => folderItems(folder.id).length === 0) &&
              archivedConversations.length === 0 && (
                <Typography
                  className={classes.emptyConversations}
                  style={{ fontSize: 12 }}
                >
                  Nenhuma conversa encontrada para a busca.
                </Typography>
              )}
          </List>
        )}
      </div>
      </PortalHost>

      <div
        className={classes.chatArea}
        style={
          inline ? { border: 0, borderRadius: 0, boxShadow: "none" } : undefined
        }
      >
        {!inline && (
          <div className={classes.chatHeader}>
            <PsychologyIcon fontSize="small" />
            <Typography className={classes.chatHeaderTitle}>
              {groupHeaderLabel}
            </Typography>
            <Tooltip title="Ver as memórias deste agente">
              <Typography
                className={classes.chatHeaderHint}
                style={{ cursor: "pointer" }}
                onClick={() =>
                  openMemories(
                    activeAgentKey === "geral" ? "all" : activeAgentKey
                  )
                }
              >
                memória própria + memória da empresa
              </Typography>
            </Tooltip>
          </div>
        )}
        {messages.length === 0 ? (
          <Box className={classes.emptyState}>
            <div className={classes.emptyHalo}>
              <PsychologyIcon style={{ fontSize: 42 }} />
            </div>
            <Typography className={classes.emptyTitle}>
              Seu copiloto de gestão
            </Typography>
            <Typography className={classes.emptyText}>
              Pergunte sobre vendas, atendimento e campanhas — eu consulto os
              dados reais da sua operação antes de responder.
            </Typography>
            {agents.length > 0 && (
              <Box className={classes.suggestions}>
                <Tooltip title="Conversa em grupo: vários agentes no mesmo chat, com o Geral conduzindo">
                  <div
                    className={`${classes.pill} ${groupMode ? classes.pillActive : ""}`}
                    onClick={() => setGroupMode((current) => !current)}
                  >
                    <PeopleIcon style={{ fontSize: 14, marginRight: 4, verticalAlign: "middle" }} />
                    Grupo de agentes
                  </div>
                </Tooltip>
                {groupMode && (
                  <div className={classes.pill} style={{ cursor: "default", opacity: 0.85 }}>
                    Geral conduz · escolha os especialistas
                  </div>
                )}
              </Box>
            )}
            {agents.length > 0 && (
              <Box className={classes.suggestions}>
                {agents
                  .filter((agent) => !groupMode || agent.key !== "geral")
                  .map((agent) => {
                    const active = groupMode
                      ? groupAgentKeys.includes(agent.key)
                      : selectedAgent === agent.key;
                    return (
                      <Tooltip key={agent.key} title={agent.description || ""}>
                        <div
                          className={`${classes.pill} ${
                            active ? classes.pillActive : ""
                          }`}
                          onClick={() =>
                            groupMode
                              ? setGroupAgentKeys((current) =>
                                  current.includes(agent.key)
                                    ? current.filter((key) => key !== agent.key)
                                    : [...current, agent.key]
                                )
                              : setSelectedAgent(agent.key)
                          }
                        >
                          {agent.name}
                        </div>
                      </Tooltip>
                    );
                  })}
              </Box>
            )}
            <Box className={classes.suggestions}>
              {SUGGESTIONS.map((suggestion) => (
                <div
                  key={suggestion}
                  className={`${classes.pill} ${
                    sending ? classes.pillDisabled : ""
                  }`}
                  onClick={() => sendMessage(suggestion)}
                >
                  {suggestion}
                </div>
              ))}
            </Box>
          </Box>
        ) : (
          <Box className={classes.messages}>
            {messages.map((message) => (
              <Box
                key={message.id}
                className={
                  message.role === "user"
                    ? classes.bubbleUser
                    : classes.bubbleAssistant
                }
              >
                {message.role === "assistant" && message.agentKey && (
                  <Chip
                    size="small"
                    label={agentDisplayName(message.agentKey)}
                    variant="outlined"
                    icon={<PsychologyIcon style={{ fontSize: 12 }} />}
                    style={{ height: 20, fontSize: 10, marginBottom: 6 }}
                  />
                )}
                <Typography variant="body2" component="div">
                  {renderMessageContent(message.content)}
                </Typography>
                {message.role === "assistant" && message.content && (
                  <Box display="flex" alignItems="center" gridGap={6} marginTop={0.5}>
                    <Tooltip title="Ouvir resposta pela cadeia global de voz">
                      <span>
                        <IconButton size="small" onClick={() => speakReply(message)} disabled={Boolean(speechLoadingId)}>
                          {speechLoadingId === message.id ? <CircularProgress size={16} /> : <VolumeUpIcon fontSize="small" />}
                        </IconButton>
                      </span>
                    </Tooltip>
                    {speechUrl && speechAudioForId === message.id && <audio controls src={speechUrl} style={{ maxWidth: 220, height: 32 }} />}
                  </Box>
                )}
                {Array.isArray(message.toolCalls) && message.toolCalls.length > 0 && (
                  <Box className={classes.toolChips}>
                    {message.toolCalls.map((toolCall, index) => (
                      <Tooltip
                        key={`${message.id}-tool-${index}`}
                        title="Dado consultado em tempo real no sistema"
                      >
                        <Chip
                          size="small"
                          className={classes.toolChip}
                          icon={<BuildIcon style={{ fontSize: 12 }} />}
                          label={toolLabel(toolCall.name)}
                          variant="outlined"
                        />
                      </Tooltip>
                    ))}
                  </Box>
                )}
              </Box>
            ))}
            {actions.length > 0 && (
              <Box display="flex" flexDirection="column" gridGap={8}>
                {actions.map((action) => {
                  const isCampaign =
                    action.type === "create_campaign_draft" ||
                    action.type === "create_campaign_from_stage";
                  if (action.status === "pending" && isCampaign) {
                    return (
                      <Box
                        key={`action-${action.id}`}
                        style={{ alignSelf: "flex-start", maxWidth: "85%" }}
                      >
                        <AiCopilotActionCard
                          action={action}
                          busy={resolvingActionId === action.id}
                          onApprove={(a, overrides) =>
                            resolveAction(a.id, "approve", overrides)
                          }
                          onReject={(a) => resolveAction(a.id, "reject")}
                        />
                      </Box>
                    );
                  }
                  const statusInfo =
                    ACTION_STATUS[action.status] || ACTION_STATUS.pending;
                  return (
                    <Paper
                      key={`action-${action.id}`}
                      variant="outlined"
                      style={{
                        padding: "12px 14px",
                        borderRadius: 14,
                        borderLeft: `4px solid ${statusInfo.color}`,
                        alignSelf: "flex-start",
                        maxWidth: "85%",
                      }}
                    >
                      <Typography variant="body2" style={{ fontWeight: 600 }}>
                        {action.summary}
                      </Typography>
                      <Box
                        display="flex"
                        alignItems="center"
                        gridGap={8}
                        marginTop={1}
                      >
                        <Chip
                          size="small"
                          label={statusInfo.label}
                          style={{ color: statusInfo.color }}
                          variant="outlined"
                        />
                        {action.status === "pending" && (
                          <>
                            <Button
                              size="small"
                              variant="contained"
                              color="primary"
                              disabled={resolvingActionId === action.id}
                              onClick={() => resolveAction(action.id, "approve")}
                            >
                              Aprovar
                            </Button>
                            <Button
                              size="small"
                              disabled={resolvingActionId === action.id}
                              onClick={() => resolveAction(action.id, "reject")}
                            >
                              Rejeitar
                            </Button>
                          </>
                        )}
                        {action.status === "failed" && action.result?.error && (
                          <Typography variant="caption" color="error">
                            {action.result.error}
                          </Typography>
                        )}
                      </Box>
                    </Paper>
                  );
                })}
              </Box>
            )}
            {sending && (
              <Box className={classes.bubbleAssistant}>
                <Box display="flex" alignItems="center" gridGap={8}>
                  <CircularProgress size={16} />
                  <Typography variant="body2">
                    Consultando dados e analisando...
                  </Typography>
                </Box>
              </Box>
            )}
            <div ref={messagesEndRef} />
          </Box>
        )}

        {isGroupConversation && (
          <Box
            display="flex"
            alignItems="center"
            gridGap={8}
            flexWrap="wrap"
            style={{ padding: "8px 16px 0" }}
          >
            <Typography variant="caption" style={{ color: "#667781" }}>
              Respondendo:
            </Typography>
            <TextField
              select
              size="small"
              variant="outlined"
              value={targetAgentKey}
              onChange={(event) => setTargetAgentKey(event.target.value)}
              style={{ minWidth: 180 }}
            >
              <MenuItem value="auto">Auto (Geral conduz)</MenuItem>
              {groupMemberKeys
                .filter((key) => key !== "geral")
                .map((key) => (
                  <MenuItem key={key} value={key}>
                    {agentDisplayName(key)}
                  </MenuItem>
                ))}
            </TextField>
            <Tooltip title="Adicionar ou remover agentes desta conversa">
              <Button
                size="small"
                startIcon={<PeopleIcon />}
                onClick={(event) => setAgentsMenuAnchor(event.currentTarget)}
              >
                Agentes do grupo
              </Button>
            </Tooltip>
            <Menu
              anchorEl={agentsMenuAnchor}
              open={Boolean(agentsMenuAnchor)}
              onClose={() => setAgentsMenuAnchor(null)}
            >
              {agents.map((agent) => (
                <MenuItem
                  key={agent.key}
                  onClick={() => toggleGroupMember(agent.key)}
                >
                  {groupMemberKeys.includes(agent.key) ? "✓ " : ""}
                  {agent.name}
                </MenuItem>
              ))}
            </Menu>
          </Box>
        )}

        {attachments.length > 0 && (
          <Box style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: "0 16px 8px" }}>
            {attachments.map((item) => (
              <Chip
                key={item.url}
                size="small"
                label={item.name}
                onDelete={() => removeAttachment(item.url)}
                deleteIcon={<CloseIcon style={{ fontSize: 14 }} />}
                avatar={
                  /^image\//.test(item.mimetype || "") ? (
                    <img src={item.url} alt="" style={{ width: 24, height: 24, borderRadius: 12, objectFit: "cover" }} />
                  ) : undefined
                }
              />
            ))}
          </Box>
        )}
        <Box className={classes.inputArea}>
          <Tooltip title="Emojis">
            <span>
              <IconButton
                size="small"
                onClick={(event) => setEmojiAnchor(event.currentTarget)}
                disabled={sending}
              >
                <InsertEmoticonIcon style={{ fontSize: 20 }} />
              </IconButton>
            </span>
          </Tooltip>
          <Menu
            anchorEl={emojiAnchor}
            open={Boolean(emojiAnchor)}
            onClose={() => setEmojiAnchor(null)}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(10, 34px)",
                padding: 8,
                gap: 2,
              }}
            >
              {EMOJIS.map((emoji) => (
                <IconButton
                  key={emoji}
                  size="small"
                  onClick={() => {
                    setInput((previous) => `${previous}${emoji}`);
                    setEmojiAnchor(null);
                  }}
                >
                  <span style={{ fontSize: 18 }}>{emoji}</span>
                </IconButton>
              ))}
            </div>
          </Menu>
          <AiCopilotAudioInput disabled={sending || uploading} onText={text => setInput(previous => [previous.trim(), text].filter(Boolean).join(" "))} />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*,.pdf,application/pdf"
            style={{ display: "none" }}
            onChange={handlePickFile}
          />
          <Tooltip title="Anexar imagem ou PDF para análise, ou vídeo para publicação">
            <span>
              <IconButton
                onClick={() => fileInputRef.current && fileInputRef.current.click()}
                disabled={sending || uploading}
                size="small"
              >
                {uploading ? <CircularProgress size={18} /> : <AttachFileIcon style={{ fontSize: 20 }} />}
              </IconButton>
            </span>
          </Tooltip>
          <TextField
            fullWidth
            multiline
            maxRows={4}
            variant="outlined"
            size="small"
            className={classes.inputField}
            placeholder={
              attachments.length
                ? "O que faço com esse anexo? (ex.: crie um post para o Instagram)"
                : "Pergunte algo sobre sua operação..."
            }
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            disabled={sending}
          />
          <IconButton
            className={classes.sendButton}
            onClick={() => sendMessage()}
            disabled={sending || (!input.trim() && attachments.length === 0)}
          >
            <SendIcon style={{ fontSize: 20 }} />
          </IconButton>
        </Box>
      </div>
      </div>
    </Box>
  );
};

export default AiCopilot;
