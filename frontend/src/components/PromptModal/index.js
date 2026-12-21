import React, { useState, useEffect, useContext, useMemo, useRef, useCallback } from "react";
import * as Yup from "yup";
import { Formik, Form, Field, useFormikContext } from "formik";
import { toast } from "react-toastify";

import { makeStyles } from "@material-ui/core/styles";
import { green } from "@material-ui/core/colors";
import Button from "@material-ui/core/Button";
import TextField from "@material-ui/core/TextField";
import Dialog from "@material-ui/core/Dialog";
import DialogActions from "@material-ui/core/DialogActions";
import DialogContent from "@material-ui/core/DialogContent";
import CircularProgress from "@material-ui/core/CircularProgress";
import { i18n } from "../../translate/i18n";
import { MenuItem, FormControl, FormControlLabel, FormHelperText, InputLabel, Select, Typography, Box, Checkbox, Chip, Tooltip, Tabs, Tab, Switch, Paper, Grid, ListItemText } from "@material-ui/core";
import { Visibility, VisibilityOff } from "@material-ui/icons";
import { InputAdornment, IconButton } from "@material-ui/core";
import QueueSelectSingle from "../QueueSelectSingle";
import { AuthContext } from "../../context/Auth/AuthContext";

// Ícones modernos
import SaveIcon from '@mui/icons-material/Save';
import CancelIcon from '@mui/icons-material/Cancel';
import PersonIcon from '@mui/icons-material/Person';
import VpnKeyIcon from '@mui/icons-material/VpnKey';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import ModelTrainingIcon from '@mui/icons-material/ModelTraining';
import ThermostatIcon from '@mui/icons-material/Thermostat';
import Filter9PlusIcon from '@mui/icons-material/Filter9Plus';
import ChatIcon from '@mui/icons-material/Chat';
import SettingsInputAntennaIcon from '@mui/icons-material/SettingsInputAntenna';
import CompareArrowsIcon from "@material-ui/icons/CompareArrows";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import AiOrchestrationTab from "../AiOrchestrationTab";
import AgentVoiceTest from "../AgentVoiceTest";
import LocalOfferIcon from "@material-ui/icons/LocalOffer";
import PersonAddIcon from "@material-ui/icons/PersonAdd";
import ShoppingCartIcon from "@material-ui/icons/ShoppingCart";
import ExtensionIcon from "@material-ui/icons/Extension";
import FavoriteBorderIcon from "@material-ui/icons/FavoriteBorder";
import AttachFileIcon from "@material-ui/icons/AttachFile";
import InsertEmoticonIcon from "@material-ui/icons/InsertEmoticon";
import ScheduleIcon from "@material-ui/icons/Schedule";
import EventNoteIcon from "@material-ui/icons/EventNote";
import EventAvailableIcon from "@material-ui/icons/EventAvailable";
import EventBusyIcon from "@material-ui/icons/EventBusy";
import EditIcon from "@material-ui/icons/Edit";
import InfoIcon from "@material-ui/icons/Info";
import GroupWorkIcon from "@material-ui/icons/GroupWork";
import ForumIcon from "@material-ui/icons/Forum";
import FormatQuoteIcon from "@material-ui/icons/FormatQuote";
import CodeIcon from "@material-ui/icons/Code";
import CallSplitIcon from "@material-ui/icons/CallSplit";
import PeopleOutlineIcon from "@material-ui/icons/PeopleOutline";
import BusinessIcon from "@material-ui/icons/Business";
import AssignmentIcon from "@material-ui/icons/Assignment";
import LibraryBooksIcon from "@material-ui/icons/LibraryBooks";
import LinkIcon from "@material-ui/icons/Link";
import ImageIcon from "@material-ui/icons/Image";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import FileCopyIcon from "@material-ui/icons/FileCopy";
import OpenInNewIcon from "@material-ui/icons/OpenInNew";
import SendIcon from "@material-ui/icons/Send";
import MicIcon from "@material-ui/icons/Mic";
import StopIcon from "@material-ui/icons/Stop";
import CallIcon from "@material-ui/icons/Call";

import api from "../../services/api";
import { getBackendUrl } from "../../config";
import toastError from "../../errors/toastError";
import { TOOL_CATALOG, DEFAULT_SENSITIVE_TOOLS } from "../../constants/aiTools";
import { getCompanyAiConfig, updateCompanyAiConfig } from "../../services/companyAiConfig";
import { listAiAgentTemplates } from "../../services/aiAgentTemplates";

const useStyles = makeStyles(theme => ({
    root: {
        display: "flex",
        flexWrap: "wrap",
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    },
    multFieldLine: {
        display: "flex",
        gap: theme.spacing(2),
        "& > *": {
            flex: 1,
        },
        [theme.breakpoints.down('xs')]: {
            flexDirection: 'column',
            gap: theme.spacing(1),
        }
    },
    dialogPaper: {
        borderRadius: "12px",
        overflow: "hidden",
        boxShadow: "0px 16px 24px rgba(0, 0, 0, 0.12), 0px 6px 30px rgba(0, 0, 0, 0.08)",
        fontFamily: "'Inter', sans-serif",
        maxWidth: "1000px",
        width: "98%",
        margin: "auto",
    },
    // Modo página (aba Agente Interno): editor inline, sem modal
    pageShell: {
        borderRadius: "12px",
        overflow: "hidden",
        fontFamily: "'Inter', sans-serif",
        width: "100%",
        marginTop: theme.spacing(1),
    },
    dialogHeader: {
        background: "var(--color-primary)",
        padding: theme.spacing(1.2),
        color: "var(--btn-primary-text, #fff)",
        display: "flex",
        alignItems: "center",
        position: "relative",
        overflow: "hidden",
        "&::before": {
            content: '""',
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "url('data:image/svg+xml,<svg width=\"60\" height=\"60\" viewBox=\"0 0 60 60\" xmlns=\"http://www.w3.org/2000/svg\"><g fill=\"none\" fill-rule=\"evenodd\"><g fill=\"%23ffffff\" fill-opacity=\"0.05\"><circle cx=\"30\" cy=\"30\" r=\"4\"/></g></g></svg>') repeat",
            opacity: 0.3,
        }
    },
    dialogTitle: {
        fontWeight: 600,
        fontSize: "0.875rem",
        flexGrow: 1,
        fontFamily: "'Inter', sans-serif",
        position: "relative",
        zIndex: 1,
    },
    dialogIcon: {
        marginRight: theme.spacing(1),
        fontSize: "1.25rem",
        position: "relative",
        zIndex: 1,
    },
    dialogContent: {
        padding: theme.spacing(1.5),
        backgroundColor: "var(--modal-body-bg, #fafafa)",
        fontFamily: "'Inter', sans-serif",
    },
    sectionTitle: {
        fontSize: "0.875rem",
        fontWeight: 600,
        color: "#374151",
        marginBottom: theme.spacing(0.6),
        marginTop: theme.spacing(1.5),
        fontFamily: "'Inter', sans-serif",
        display: "flex",
        alignItems: "center",
        "&:first-child": {
            marginTop: 0,
        }
    },
    sectionIcon: {
        marginRight: theme.spacing(0.5),
        color: "var(--color-primary)",
        fontSize: "1rem",
    },
    formControl: {
        margin: theme.spacing(0.5, 0),
        "& .MuiOutlinedInput-root": {
            borderRadius: "8px",
            backgroundColor: "white",
            fontFamily: "'Inter', sans-serif",
            fontSize: "0.875rem",
            "&:hover .MuiOutlinedInput-notchedOutline": {
                borderColor: "var(--color-primary)",
            },
            "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
                borderColor: "var(--color-primary)",
                borderWidth: "2px",
            }
        },
        "& .MuiInputLabel-outlined": {
            fontFamily: "'Inter', sans-serif",
            fontWeight: 500,
            fontSize: "0.875rem",
        }
    },
    fieldIcon: {
        color: "#6b7280",
    },
    providerChip: {
        height: 32,
        borderRadius: 16,
        fontFamily: "'Inter', sans-serif",
        fontWeight: 500,
        "& .MuiChip-label": {
            paddingLeft: 12,
            paddingRight: 12,
        }
    },
    openaiChip: {
        backgroundColor: "#10b981",
        color: "white",
        "&:hover": {
            backgroundColor: "#059669",
        }
    },
    geminiChip: {
        backgroundColor: "#3b82f6",
        color: "white",
        "&:hover": {
            backgroundColor: "#2563eb",
        }
    },
    modelSelect: {
        "& .MuiSelect-select": {
            display: 'flex',
            alignItems: 'center',
            fontFamily: "'Inter', sans-serif",
        },
        "& .MuiOutlinedInput-root": {
            borderRadius: "8px",
            backgroundColor: "white",
        }
    },
    freeLabel: {
        fontSize: "0.625rem",
        backgroundColor: "#dcfce7",
        color: "#166534",
        padding: "2px 6px",
        borderRadius: "4px",
        fontWeight: 600,
        marginLeft: theme.spacing(1),
        fontFamily: "'Inter', sans-serif",
    },
    saveButton: {
        background: "var(--btn-primary-bg, var(--color-primary))",
        color: "var(--btn-primary-text, #fff)",
        fontWeight: 600,
        borderRadius: "8px",
        padding: "8px 20px",
        fontSize: "0.8rem",
        textTransform: "none",
        boxShadow: "none",
        fontFamily: "'Inter', sans-serif",
        '&:hover': {
            background: "var(--btn-primary-bg, var(--color-primary))",
            filter: "brightness(0.88)",
            boxShadow: "none",
        },
        transition: "all 0.2s ease-in-out",
    },
    cancelButton: {
        background: "var(--btn-destructive-bg, #ef4444)",
        color: "var(--btn-destructive-text, #fff)",
        fontWeight: 600,
        borderRadius: "8px",
        padding: "8px 20px",
        fontSize: "0.8rem",
        textTransform: "none",
        marginRight: theme.spacing(1.5),
        boxShadow: "none",
        fontFamily: "'Inter', sans-serif",
        '&:hover': {
            background: "var(--btn-destructive-hover-bg, #dc2626)",
            boxShadow: "none",
        },
        transition: "all 0.2s ease-in-out",
    },
    dialogActions: {
        padding: theme.spacing(1.5, 3),
        backgroundColor: "var(--modal-body-bg, #fff)",
        borderTop: "1px solid #e5e7eb",
        justifyContent: "flex-end",
    },
    voiceSection: {
        backgroundColor: "white",
        borderRadius: "8px",
        padding: theme.spacing(1.5),
        border: "1px solid #e5e7eb",
        marginTop: theme.spacing(1),
    },
    configSection: {
        backgroundColor: "white",
        borderRadius: "8px", 
        padding: theme.spacing(1.5),
        border: "1px solid #e5e7eb",
        marginTop: theme.spacing(1),
    },
    usageModeGrid: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        gap: theme.spacing(1.5),
        marginTop: theme.spacing(1.5),
        marginBottom: theme.spacing(1.5),
    },
    usageModeCard: {
        borderRadius: 12,
        border: "1px solid #e5e7eb",
        padding: theme.spacing(1.5),
        cursor: "pointer",
        backgroundColor: "#fff",
        transition: "all 0.2s ease",
        "&.active": {
            borderColor: "var(--color-primary)",
            backgroundColor: "var(--bg-surface, #ecfdf5)",
        }
    },
    usageInfoBox: {
        borderRadius: 12,
        border: "1px solid #e5e7eb",
        backgroundColor: "#f8fafc",
        padding: theme.spacing(1.5),
        marginTop: theme.spacing(1.5),
    },
    inlineMeta: {
        display: "flex",
        flexWrap: "wrap",
        gap: theme.spacing(1),
        marginTop: theme.spacing(1),
    },
    toolGrid: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
        gap: theme.spacing(1.5),
        marginTop: theme.spacing(1.5),
    },
    toolCard: {
        padding: theme.spacing(1.5),
        borderRadius: 12,
        border: "1px solid #e5e7eb",
        display: "flex",
        flexDirection: "column",
        minHeight: 160,
        backgroundColor: "#fff",
    },
    toolHeader: {
        display: "flex",
        alignItems: "center",
        marginBottom: theme.spacing(1),
        gap: theme.spacing(1),
    },
    toolIcon: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: "#eef2ff",
        color: "#4f46e5",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "1.2rem",
    },
    toolDescription: {
        fontSize: "0.8rem",
        color: "#4b5563",
        marginBottom: theme.spacing(1),
    },
    toolInstruction: {
        fontSize: "0.75rem",
        color: "#6b7280",
        fontStyle: "italic",
    },
    toolFooter: {
        marginTop: "auto",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
    },
    knowledgeContainer: {
        backgroundColor: "#fff",
        borderRadius: 12,
        border: "1px dashed #cbd5f5",
        padding: theme.spacing(2),
        marginBottom: theme.spacing(2),
    },
    knowledgeHeader: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: theme.spacing(1),
    },
    knowledgeList: {
        display: "flex",
        flexDirection: "column",
        gap: theme.spacing(1.5),
        width: "100%"
    },
    knowledgeCard: {
        width: "100%",
        borderRadius: 12,
        border: "1px solid #e5e7eb",
        padding: theme.spacing(1.5),
        display: "flex",
        alignItems: "center",
        backgroundColor: "#fff",
        minWidth: 220
    },
    knowledgeThumb: {
        width: 48,
        height: 48,
        borderRadius: 12,
        backgroundColor: "#eef2ff",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        "& img": {
            width: "100%",
            height: "100%",
            objectFit: "cover"
        }
    },
    knowledgeMeta: {
        flexGrow: 1,
        display: "flex",
        flexDirection: "column"
    },
    knowledgeActions: {
        display: "flex",
        flexDirection: "column",
        gap: theme.spacing(0.5),
        alignItems: "flex-end"
    },
    knowledgeEmpty: {
        border: "1px dashed #d1d5db",
        borderRadius: 12,
        padding: theme.spacing(2),
        textAlign: "center",
        color: "#6b7280",
        width: "100%",
        backgroundColor: "#f9fafb"
    },
    fileInput: {
        display: "none",
    },
    uploadButton: {
        marginTop: theme.spacing(1),
        textTransform: "none",
    },
    previewChip: {
        paddingRight: theme.spacing(1),
        "& svg": {
            marginLeft: theme.spacing(0.5),
        },
    },
    testChatGrid: {
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) minmax(300px, 360px)",
        gap: theme.spacing(2),
        [theme.breakpoints.down("sm")]: {
            gridTemplateColumns: "1fr"
        }
    },
    testInfoPanel: {
        borderRadius: 8,
        border: "1px solid #e5e7eb",
        backgroundColor: "#fff",
        padding: theme.spacing(2)
    },
    testPhone: {
        height: 520,
        borderRadius: 8,
        overflow: "hidden",
        border: "1px solid #d1d5db",
        backgroundColor: "#0f172a",
        display: "flex",
        flexDirection: "column",
        boxShadow: "0 14px 28px rgba(15, 23, 42, 0.18)"
    },
    testPhoneHeader: {
        height: 58,
        padding: theme.spacing(1, 1.5),
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        color: "#fff",
        background: "#075e54"
    },
    testAvatar: {
        width: 34,
        height: 34,
        borderRadius: "50%",
        background: "#dbeafe",
        color: "#1d4ed8",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        marginRight: theme.spacing(1)
    },
    testMessages: {
        flex: 1,
        padding: theme.spacing(2),
        overflowY: "auto",
        backgroundColor: "#102027",
        backgroundImage: "radial-gradient(rgba(255,255,255,0.05) 1px, transparent 1px)",
        backgroundSize: "18px 18px"
    },
    testEmpty: {
        minHeight: "100%",
        color: "#e5e7eb",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        fontWeight: 700
    },
    testBubbleRow: {
        display: "flex",
        marginBottom: theme.spacing(1)
    },
    testBubble: {
        maxWidth: "82%",
        borderRadius: 8,
        padding: theme.spacing(1, 1.25),
        fontSize: "0.875rem",
        lineHeight: 1.45,
        whiteSpace: "pre-wrap",
        wordBreak: "break-word"
    },
    testBubbleUser: {
        marginLeft: "auto",
        backgroundColor: "#dcf8c6",
        color: "#111827"
    },
    testBubbleAssistant: {
        marginRight: "auto",
        backgroundColor: "#fff",
        color: "#111827"
    },
    testComposer: {
        display: "flex",
        alignItems: "center",
        gap: theme.spacing(1),
        padding: theme.spacing(1),
        backgroundColor: "#1f2937"
    }
}));

const TOOL_ICONS = {
    send_product: ShoppingCartIcon,
    execute_tool: ExtensionIcon,
    like_message: FavoriteBorderIcon,
    send_contact_file: AttachFileIcon,
    send_emoji: InsertEmoticonIcon,
    get_company_schedule: ScheduleIcon,
    get_contact_schedules: EventNoteIcon,
    create_contact_schedule: EventAvailableIcon,
    update_contact_schedule: EventBusyIcon,
    get_contact_info: InfoIcon,
    update_contact_info: EditIcon,
    get_company_groups: GroupWorkIcon,
    send_group_message: ForumIcon,
    format_message: FormatQuoteIcon,
    execute_command: CodeIcon,
    call_prompt_agent: CallSplitIcon,
    list_professionals: PeopleOutlineIcon,
    get_asaas_second_copy: LocalOfferIcon,
    create_company: BusinessIcon,
    list_plans: AssignmentIcon,
};

const TOOL_INSTRUCTIONS = {
    send_product: 'Diga: "Use send_product com o código PROD-123".',
    execute_tool: 'Instrua: "Chame execute_tool usando o conector cobrança".',
    like_message: 'Comando simples: "like_message".',
    send_contact_file: 'Peça: "Use send_contact_file enviando o contrato".',
    send_emoji: 'Diga: "send_emoji 😀".',
    get_company_schedule: 'Pergunte: "get_company_schedule".',
    get_contact_schedules: 'No chat, use get_contact_schedules para consultar mensagens programadas.',
    create_contact_schedule: 'No chat, use create_contact_schedule com data, hora e texto para programar uma mensagem. Na voz, pode criar compromisso na agenda.',
    update_contact_schedule: 'No chat, use update_contact_schedule com o ID para alterar uma mensagem programada; não altera compromissos.',
    list_agendas: 'Use list_agendas para descobrir o schedule_id da agenda antes de criar um compromisso.',
    list_appointments: 'Use list_appointments com start_date/end_date (AAAA-MM-DD) para consultar compromissos e evitar conflito de horário.',
    create_appointment: 'Use create_appointment com title, start_datetime (ISO com fuso) e schedule_id quando o cliente CONFIRMAR data e hora; informe client_email para o convite do Meet.',
    get_contact_info: 'Instrua: "get_contact_info".',
    update_contact_info: 'Instrua: "update_contact_info campo=telefone valor=55999999999".',
    get_company_groups: 'Comando: "get_company_groups".',
    send_group_message: 'Diga: "send_group_message para grupo ClientesVIP".',
    format_message: 'Use: "format_message "{{ms}}, {{name}}!"".',
    execute_command: 'Sempre use JSON: #{ "queueId":"5", "userId":"1", "tagId":"14" }.',
    call_prompt_agent: 'Fale: "call_prompt_agent vendedor_pro".',
    list_professionals: 'Comando: "list_professionals".',
    get_asaas_second_copy: 'Instrua: "Use get_asaas_second_copy com o CPF informado pelo cliente".',
    create_company: 'Somente matriz: "create_company" com os dados exigidos.',
    list_plans: 'Apenas matriz: "list_plans".'
};

// Blocos prontos (estilo agente externo/N8N): clicar em "Adicionar" insere a
// instrucao no texto do prompt, com os NOMES REAIS das tools do sistema.
const AGENT_PROMPT_BLOCKS = [
    {
        id: "agenda",
        label: "Agenda / Agendamento",
        text: "\n\n# AGENDA E AGENDAMENTO\nPara compromissos (demonstração, reunião, serviço), use as ferramentas da agenda NESTA ordem:\n1) list_agendas — descubra o schedule_id (se houver só uma agenda ativa, use-a).\n2) list_appointments (start_date/end_date do dia escolhido) — confirme a disponibilidade; NUNCA ofereça horário sem consultar e não agende dois compromissos no mesmo horário.\n3) Confirme com o cliente: data, hora e e-mail (e-mail é obrigatório para o convite).\n4) create_appointment com title, start_datetime (ISO com fuso, ex. 2026-11-14T09:00:00-03:00), duration_minutes, schedule_id, description e client_email.\nSó confirme o agendamento ao cliente DEPOIS do sucesso da ferramenta create_appointment; então informe data/hora e mencione que o link do Meet foi enviado por e-mail.\nNUNCA diga que agendou sem esse sucesso. Não use create_contact_schedule (mensagem programada) para reservar horário."
    },
    {
        id: "rag",
        label: "RAG / Base de Conhecimento",
        text: "\n\n# RAG / BASE DE CONHECIMENTO\nSEMPRE consulte a base de conhecimento antes de responder sobre produtos, serviços, preços ou políticas.\nSe a informação não estiver na base: \"Vou verificar e retorno em breve.\" NUNCA invente."
    },
    {
        id: "horario",
        label: "Horário de Funcionamento",
        text: "\n\n# HORÁRIO DE FUNCIONAMENTO\nInforme horário de funcionamento APENAS consultando a ferramenta get_company_schedule (scope=company).\nSe estiver fechado: \"No momento estamos fora do horário de atendimento. Posso agendar um retorno?\""
    },
    {
        id: "contato",
        label: "Dados do Contato",
        text: "\n\n# DADOS DO CONTATO\nConsulte get_contact_info antes de pedir dados que o cliente já forneceu.\nRegistre o que o cliente informar com update_contact_info (nome, e-mail, cpf, aniversário etc.); não peça duas vezes a mesma informação."
    },
    {
        id: "antialucin",
        label: "Anti-alucinação",
        text: "\n\n# REGRAS ANTI-ALUCINAÇÃO\n- NUNCA invente preços, horários, nomes ou informações não confirmadas.\n- NUNCA diga que agendou, enviou ou transferiu sem o sucesso confirmado da ferramenta.\n- Se não souber: \"Vou verificar e retorno em breve.\""
    },
    {
        id: "humano",
        label: "Atendimento Humano",
        text: "\n\n# TRANSFERÊNCIA PARA HUMANO\nAcione request_human_handoff quando o cliente pedir um atendente, ficar irritado, houver reclamação grave, negociação fora do padrão ou assunto que você não resolve após 2 tentativas.\nDepois, avise que o setor responsável assume e aguarde."
    },
    {
        id: "qualif",
        label: "Qualificação Comercial",
        text: "\n\n# QUALIFICAÇÃO COMERCIAL\nColete com naturalidade, uma pergunta por vez:\n1. Necessidade principal\n2. Canais e tamanho da equipe\n3. Volume de mensagens\n4. Prazo\nNunca interrogue; registre o contexto com as ferramentas e conduza ao próximo passo."
    },
    {
        id: "lgpd",
        label: "LGPD / Dados Sensíveis",
        text: "\n\n# LGPD E DADOS SENSÍVEIS\nNÃO solicite senhas, tokens, códigos de verificação ou dados bancários via conversa.\nPara pagamentos, use o canal oficial e nunca peça dados completos de cartão no chat."
    }
];

const openaiModels = [
    { value: "gpt-3.5-turbo", label: "GPT-3.5 Turbo" },
    { value: "gpt-4", label: "GPT-4" },
    { value: "gpt-4-turbo", label: "GPT-4 Turbo" },
    { value: "gpt-4o", label: "GPT-4o" },
    { value: "gpt-4o-mini", label: "GPT-4o Mini" }
];

const geminiModels = [
    { value: "gemini-2.0-flash", label: "Gemini 2.0 Flash", free: true },
    { value: "gemini-2.0-flash-lite", label: "Gemini 2.0 Flash-Lite", free: false },
    { value: "gemini-1.5-flash", label: "Gemini 1.5 Flash", free: false },
    { value: "gemini-1.5-flash-8b", label: "Gemini 1.5 Flash-8B", free: false },
    { value: "gemini-1.5-pro", label: "Gemini 1.5 Pro", free: false },
    { value: "gemini-2.5-flash", label: "Gemini 2.5 Flash", free: false },
    { value: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite", free: false }
];

const openrouterModels = [
    { value: "deepseek/deepseek-chat-v3.1:free", label: "DeepSeek Chat V3.1 (OpenRouter)", free: true },
    { value: "deepseek/deepseek-chat-v3-0324:free", label: "DeepSeek Chat V3 0324 (OpenRouter)", free: true },
    { value: "google/gemini-2.0-flash-exp:free", label: "Gemini 2.0 Flash Experimental (OpenRouter)", free: true }
];

const providerFallbackModels = {
    openai: openaiModels,
    gemini: geminiModels,
    openrouter: openrouterModels,
    qwen: [{ value: "qwen3.5-2b-instruct", label: "Qwen 3.5 2B Instruct" }],
    groq: [
        { value: "llama-3.1-8b-instant", label: "Llama 3.1 8B Instant (Groq)" },
        { value: "llama-3.3-70b-versatile", label: "Llama 3.3 70B Versatile (Groq)" }
    ]
};

const providerLabels = {
    openai: "OpenAI",
    gemini: "Google Gemini",
    openrouter: "OpenRouter",
    qwen: "Qwen (servidor próprio)",
    groq: "Groq"
};

const providerKeyPayloadFields = {
    openai: "openaiApiKey",
    gemini: "geminiApiKey",
    openrouter: "openrouterApiKey",
    qwen: "qwenApiKey",
    groq: "groqApiKey"
};

const getFallbackModelForProvider = provider =>
    providerFallbackModels[provider]?.[0]?.value || "gpt-4o-mini";

const TOOL_PROMPT_BLOCKS = {
    get_company_schedule: "Use get_company_schedule quando o cliente perguntar horario, disponibilidade ou funcionamento. Nao invente horarios.",
    get_contact_schedules: "No chat, use get_contact_schedules para consultar mensagens programadas para o contato. Nao consulta compromissos.",
    create_contact_schedule: "No chat, create_contact_schedule programa uma mensagem apos confirmar data, horario e texto; nao reserva consulta. Na voz, o agente pode criar compromisso na agenda quando autorizado e os dados estiverem confirmados.",
    update_contact_schedule: "No chat, use update_contact_schedule para alterar uma mensagem programada existente. Nao altera compromissos.",
    get_contact_info: "Use get_contact_info para verificar dados ja cadastrados antes de perguntar novamente.",
    update_contact_info: "Use update_contact_info para registrar nome, email, telefone, endereco, interesse, preferencias e observacoes relevantes.",
    send_product: "Use send_product para enviar produtos, imoveis, planos ou ofertas cadastradas quando forem relevantes ao interesse do cliente.",
    send_contact_file: "Use send_contact_file para enviar documentos, propostas, fichas ou materiais ja vinculados ao contato.",
    execute_tool: "Use execute_tool apenas quando uma integracao externa estiver configurada e o contexto indicar exatamente qual ferramenta usar.",
    format_message: "Use format_message quando precisar aplicar variaveis ou padronizar uma mensagem.",
    execute_command: "Use execute_command para organizar fila, atendente, tag ou encerramento quando houver regra clara.",
    call_prompt_agent: "Use call_prompt_agent para consultar outro agente especializado quando ele estiver configurado e for adequado ao assunto.",
    call_flow_builder: "Use call_flow_builder para iniciar um fluxo automatizado especifico quando fizer sentido.",
    list_professionals: "Use list_professionals para consultar profissionais, corretores, vendedores ou horarios por area/servico.",
    like_message: "Use like_message apenas quando uma reacao discreta combinar com a conversa.",
    send_emoji: "Use send_emoji apenas quando o tom do agente permitir uma resposta curta com emoji.",
    get_crm_context: "Chame get_crm_context antes de qualquer decisao comercial: e como voce descobre em que estagio do funil a pessoa ja esta.",
    move_crm_stage: "Use move_crm_stage quando a conversa avancar de verdade (pediu proposta, aceitou a reuniao, mandou os dados). Mensagem simpatica nao move card.",
    update_crm_opportunity: "Use update_crm_opportunity assim que a pessoa disser o que quer e por quanto. E o que vira previsao de faturamento.",
    set_crm_outcome: "Use set_crm_outcome so com confirmacao clara de compra ou de desistencia. 'Vou pensar' e silencio nao fecham negocio.",
    request_human_handoff: "Use request_human_handoff quando a pessoa pedir gente, ficar irritada ou exigir uma decisao que nao e sua. Depois disso, avise que alguem assume e pare."
};

const DEFAULT_AGENT_FIELDS = {
    agentName: "Agente IA",
    companyName: "sua empresa",
    industry: "Atendimento comercial",
    language: "Portugues brasileiro",
    mainGoal: "Atender, qualificar e conduzir o cliente para o proximo passo",
    communicationTone: "Cordial, objetivo e profissional",
    businessDescription: "Descreva brevemente o negocio, publico e diferenciais.",
    productsOrServices: "Informe os principais produtos ou servicos atendidos.",
    openingHours: "Use os horarios cadastrados no sistema quando disponiveis.",
    address: "Informe endereco, cidade ou regiao de atendimento quando relevante.",
    handoffRules: "Transfira para humano quando o cliente pedir, quando houver negociacao sensivel ou quando faltar informacao segura.",
    qualificationQuestions: "Colete interesse, necessidade, prazo, orcamento e melhor horario de contato.",
    customInstructions: ""
};

const stripStaticToolsBlock = (promptText = "") =>
    promptText.replace(/# Ferramentas disponiveis[\s\S]*?(?=# Regras especificas do nicho)/, "");

const replaceTemplateVariables = (text = "", values = {}) => {
    const variables = { ...DEFAULT_AGENT_FIELDS, ...values };
    return text.replace(/{{\s*([a-zA-Z0-9_]+)\s*}}/g, (_, key) => variables[key] || "");
};

const buildToolsPromptBlock = (toolsEnabled = []) => {
    const enabled = TOOL_CATALOG.filter(tool => toolsEnabled.includes(tool.value));
    if (enabled.length === 0) {
        return "# Ferramentas habilitadas\nNenhuma ferramenta opcional foi habilitada para este agente.";
    }

    const lines = enabled.map(tool => {
        const instruction = TOOL_PROMPT_BLOCKS[tool.value] || `Use ${tool.value} somente quando for necessario e permitido pelo contexto.`;
        return `- ${tool.value}: ${instruction}`;
    });

    return `# Ferramentas habilitadas\n${lines.join("\n")}`;
};

const buildPromptFromTemplate = (template, values = {}, toolsEnabled = []) => {
    const basePrompt = stripStaticToolsBlock(template?.defaultPrompt || values.prompt || "");
    const filledPrompt = replaceTemplateVariables(basePrompt, values);
    return `${filledPrompt.trim()}\n\n${buildToolsPromptBlock(toolsEnabled)}`;
};

// Padrões de conversa de um agente novo.
//
// Antes o agente nascia com tudo desligado: resposta em bloco único, sem
// simular digitação, surdo a áudio e sem avisar ninguém quando pedia humano.
// Cada um desses é um interruptor que o gestor precisava descobrir sozinho,
// escondido numa aba que ele só abre depois que o cliente reclama. O padrão
// certo é o que a maioria quer; quem não quer, desliga.
//
// Os mesmos valores estão no backend (buildDefaultAgentConfig), usados quando
// o agente é gerado pelo assistente: agente gerado não pode sair pior
// configurado que agente montado na mão.
// Mesma mensagem padrao do backend (DEFAULT_HANDOFF_MESSAGE). Variaveis:
// {{saudacao}}, {{nome}}, {{primeiroNome}}, {{resumo}}, {{motivo}}, {{empresa}}.
const DEFAULT_HANDOFF_MESSAGE =
    "{{saudacao}}, {{primeiroNome}}! Aqui é do time da {{empresa}}. " +
    "Recebi a sua conversa com o nosso assistente sobre {{resumo}} e vou continuar " +
    "com você por aqui. Como posso te ajudar?";

const HANDOFF_VARIABLES = [
    { chave: "{{saudacao}}", dica: "Bom dia / Boa tarde / Boa noite" },
    { chave: "{{primeiroNome}}", dica: "Primeiro nome do cliente" },
    { chave: "{{nome}}", dica: "Nome completo do cliente" },
    { chave: "{{resumo}}", dica: "O que a IA resumiu da conversa" },
    { chave: "{{motivo}}", dica: "Por que a IA chamou uma pessoa" },
    { chave: "{{empresa}}", dica: "Nome da empresa" }
];

const buildDefaultAgentConfig = ({ website, email } = {}) => ({
    splitMessagesEnabled: true,
    maxMessagesPerReply: 3,
    maxCharsPerMessage: 300,
    typingSimulationEnabled: true,
    typingDelayMinMs: 800,
    typingDelayMaxMs: 2500,
    audioEnabled: true,
    handoffNotificationEnabled: true,
    handoffNotificationEmail: String(email || "").trim(),
    handoffChannelWhatsappId: "",
    handoffMessage: DEFAULT_HANDOFF_MESSAGE,
    siteUrl: String(website || "").trim()
});

const TemplateAutoApplier = ({ templateKey, templates, onApply }) => {
    const { values, setFieldValue } = useFormikContext();
    const applied = useRef(false);
    useEffect(() => {
        if (applied.current || !templateKey || !templates.length) return;
        const tpl = templates.find(t => t.key === templateKey);
        if (tpl) {
            applied.current = true;
            onApply(tpl, values, setFieldValue);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [templates, templateKey]);
    return null;
};

// Casca do editor: como página embutida (aba Agente Interno, estilo agente
// externo) ou como Dialog (compatibilidade com usos legados)
const EditorShell = ({ asPage, open, onClose, paperClass, pageClass, children }) => {
    if (asPage) {
        if (!open) return null;
        return (
            <Paper variant="outlined" className={pageClass}>
                {children}
            </Paper>
        );
    }
    return (
        <Dialog
            open={open}
            onClose={onClose}
            maxWidth="md"
            scroll="paper"
            fullWidth
            classes={{ paper: paperClass }}
        >
            {children}
        </Dialog>
    );
};


// Canais que aceitam agente de IA e o tipo que o vínculo grava. Um canal do
// hub com plataforma "whatsapp" é o WhatsApp API oficial, que tem tipo próprio
// e não se confunde com a conexão da Baileys.
const CHANNEL_TYPE_LABELS = {
    whatsapp: "WhatsApp",
    whatsapp_official: "WhatsApp API",
    instagram: "Instagram",
    facebook: "Facebook",
    tiktok: "TikTok"
};

const resolveChannelType = (connection) => {
    const channel = String(connection?.channel || "").toLowerCase();
    const isHub =
        connection?.provider === "zernio" || Boolean(connection?.zernioAccountId);

    if (channel === "instagram") return "instagram";
    if (channel === "facebook") return "facebook";
    if (channel === "tiktok") return "tiktok";
    // AstraCalls/WaCalls roda por cima do WhatsApp: o vínculo grava como
    // "whatsapp" e o fluxo de mensagens do wacalls resolve o agente nesse tipo.
    if (channel === "whatsapp_wacalls") return "whatsapp";
    if (channel === "whatsapp_oficial") return "whatsapp_official";
    if (channel === "whatsapp" || !channel) {
        return isHub ? "whatsapp_official" : "whatsapp";
    }
    return null;
};

const connectionOptionLabel = (connection) => {
    const type = resolveChannelType(connection);
    const label = CHANNEL_TYPE_LABELS[type];
    return label ? `${label} · ${connection?.name || "conta"}` : connection?.name;
};

const SUPPORTED_BINDING_TYPES = Object.keys(CHANNEL_TYPE_LABELS);

const PromptModal = ({ open, onClose, promptId, initialTemplateKey, initialPromptText, asPage = false }) => {
    const classes = useStyles();
    const { user } = useContext(AuthContext);
    const [selectedVoice, setSelectedVoice] = useState("texto");
    const [showApiKey, setShowApiKey] = useState(false);
    const [selectedProvider, setSelectedProvider] = useState("openai");
    const [selectedModel, setSelectedModel] = useState("");
    const [activeTab, setActiveTab] = useState(0);
    const [voiceTestOpen, setVoiceTestOpen] = useState(false);
    useEffect(() => { if (activeTab !== 7 || (!asPage && !open)) setVoiceTestOpen(false); }, [activeTab, asPage, open]);

    // Versões do prompt (histórico com restauração, padrão do agente externo)
    const [promptVersions, setPromptVersions] = useState([]);
    const [versionNote, setVersionNote] = useState("");
    const [promptBlocksOpen, setPromptBlocksOpen] = useState(false);
    // Agendas da empresa para configurar o escopo de atuação do agente
    // (Prompt.config.agentScheduleIds / defaultScheduleId).
    const [agentSchedules, setAgentSchedules] = useState([]);
    useEffect(() => {
        api.get("/user-schedules")
            .then(({ data }) => setAgentSchedules(data?.schedules || []))
            .catch(() => setAgentSchedules([]));
    }, [promptId, open, asPage]);
    const [voiceVersionNote, setVoiceVersionNote] = useState("");
    const [restoringVersionId, setRestoringVersionId] = useState(null);

    const loadPromptVersions = useCallback(async () => {
        if (!promptId) {
            setPromptVersions([]);
            return;
        }
        try {
            const { data } = await api.get(`/prompt/${promptId}/versions`);
            setPromptVersions(Array.isArray(data) ? data : []);
        } catch {
            // histórico é opcional — não bloqueia o editor
        }
    }, [promptId]);

    useEffect(() => {
        if (open) loadPromptVersions();
    }, [open, loadPromptVersions]);

    const handleRestoreVersion = async (version, setValues) => {
        setRestoringVersionId(version.id);
        try {
            const { data } = await api.post(`/prompt/${promptId}/versions/${version.id}/restore`);
            const { knowledgeRestore, ...restoredPrompt } = data || {};
            const restoredBindings = (data?.channelBindings || []).filter(binding =>
                SUPPORTED_BINDING_TYPES.includes(binding.channelType) && binding.whatsappId
            );
            const primaryBinding = restoredBindings[0];
            setValues(prev => ({
                ...initialState,
                ...restoredPrompt,
                ...(restoredPrompt.config?.identity || {}),
                prompt: data?.prompt || version.content,
                aiUsageMode: data?.aiUsageMode || "system",
                toolsEnabled: data?.toolsEnabled || [],
                knowledgeSourceMode: data?.knowledgeSourceMode || "private",
                knowledgeBase: data?.knowledgeBase || [],
                config: data?.config || {},
                apiKey: prev.apiKey,
                voiceKey: prev.voiceKey,
                channelBinding: {
                    channelType: primaryBinding?.channelType || "whatsapp",
                    whatsappId: primaryBinding?.whatsappId || "",
                    whatsappIds: restoredBindings.map(binding => String(binding.whatsappId)),
                    isActive: primaryBinding ? Boolean(primaryBinding.isActive) : true,
                    events: primaryBinding?.events || ["message_received"],
                    allowedContacts: Array.isArray(primaryBinding?.allowedContacts)
                        ? primaryBinding.allowedContacts
                        : []
                }
            }));
            setSelectedVoice(data?.voice || "texto");
            setSelectedProvider(data?.provider || "openai");
            setSelectedModel(data?.model || "");
            if (knowledgeRestore?.omitted > 0) {
                toast.success(`Versão ${version.version} restaurada parcialmente: ${knowledgeRestore.restored} de ${knowledgeRestore.requested} fontes privadas ainda disponíveis foram recuperadas.`);
            } else {
                toast.success(`Versão ${version.version} restaurada.`);
            }
            await loadPromptVersions();
        } catch (err) {
            toastError(err);
        } finally {
            setRestoringVersionId(null);
        }
    };
    const [savedPrompts, setSavedPrompts] = useState([]);
    const [selectedSavedPrompt, setSelectedSavedPrompt] = useState("");
    const [knowledgeUploading, setKnowledgeUploading] = useState(false);
    const [companyAiConfig, setCompanyAiConfig] = useState(null);
    const [aiTemplates, setAiTemplates] = useState([]);
    const [companyApiKeyInput, setCompanyApiKeyInput] = useState({ openai: "", gemini: "", openrouter: "", groq: "", qwen: "" });
    const [whatsappOptions, setWhatsappOptions] = useState([]);
    const [testMessages, setTestMessages] = useState([]);
    const [testInput, setTestInput] = useState("");
    const [testAttachment, setTestAttachment] = useState(null);
    const testAttachmentInputRef = useRef(null);
    const recorderRef = useRef(null);
    const recordingStartingRef = useRef(false);
    const recordingTimerRef = useRef(null);
    const recordingMountedRef = useRef(true);
    const recordingAvailableRef = useRef(false);
    const [recordingTest, setRecordingTest] = useState(false);
    useEffect(() => {
        recordingMountedRef.current = true;
        return () => {
            recordingMountedRef.current = false;
            clearTimeout(recordingTimerRef.current);
            const recorder = recorderRef.current;
            if (recorder && recorder.state !== "inactive") recorder.stop();
            recorder?.stream?.getTracks().forEach(track => track.stop());
        };
    }, []);
    useEffect(() => {
        recordingAvailableRef.current = activeTab === 7 && (asPage || open);
        if ((activeTab !== 7 || (!asPage && !open)) && recorderRef.current?.state === "recording") recorderRef.current.stop();
    }, [activeTab, asPage, open]);
    const startTestRecording = async () => {
        if (recordingStartingRef.current || recorderRef.current) return;
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
            toast.error("Gravação indisponível neste navegador."); return;
        }
        recordingStartingRef.current = true;
        let stream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (!recordingMountedRef.current || !recordingAvailableRef.current) { stream.getTracks().forEach(track => track.stop()); return; }
            const recorder = new MediaRecorder(stream);
            const chunks = [];
            recorderRef.current = recorder;
            recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
            recorder.onstop = () => {
                clearTimeout(recordingTimerRef.current);
                stream.getTracks().forEach(track => track.stop());
                recorderRef.current = null;
                if (!recordingMountedRef.current) return;
                setRecordingTest(false);
                const type = recorder.mimeType || chunks[0]?.type || "audio/webm";
                const blob = new Blob(chunks, { type });
                if (!blob.size || blob.size > 5 * 1024 * 1024) { toast.error("Áudio vazio ou acima de 5 MB."); return; }
                const extension = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
                setTestAttachment(new File([blob], `gravacao.${extension}`, { type }));
            };
            recorder.start(); setRecordingTest(true);
            recordingTimerRef.current = setTimeout(() => { if (recorder.state === "recording") recorder.stop(); }, 60000);
        } catch (_) { stream?.getTracks().forEach(track => track.stop()); toast.error("Não foi possível acessar o microfone. Verifique a permissão."); }
        finally { recordingStartingRef.current = false; }
    };
    const [testLoading, setTestLoading] = useState(false);
    const imageInputRef = useRef(null);
    const pdfInputRef = useRef(null);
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

    const handleToggleApiKey = () => {
        setShowApiKey(!showApiKey);
    };

    const handleTabChange = (_event, newValue) => {
        setActiveTab(newValue);
    };

    const initialState = {
        name: "",
        prompt: "",
        voice: "texto",
        voiceKey: "",
        voiceRegion: "",
        // 100 tokens sao ~70 palavras: a resposta cortava no meio da frase.
        maxTokens: 600,
        temperature: 1,
        apiKey: "",
        aiUsageMode: "system",
        queueId: null,
        maxMessages: 10,
        provider: "openai",
        model: "",
        templateKey: "",
        description: "",
        toolsEnabled: [],
        knowledgeSourceMode: "company",
        knowledgeBase: [],
        config: { toolPermissionMode: "explicit" },
        channelBinding: {
            channelType: "whatsapp",
            whatsappId: "",
            whatsappIds: [],
            isActive: true,
            events: ["message_received"],
            allowedContacts: []
        },
        ...DEFAULT_AGENT_FIELDS
    };

    const [prompt, setPrompt] = useState(initialState);
    // Perfil da empresa (Configurações > Perfil da empresa). Chega aqui para
    // que site, nome e dados do negócio já venham preenchidos: são os mesmos
    // dados, e pedir de novo é retrabalho que o usuário não entende.
    // Rascunho do campo "Responder so para": vira item da lista no Enter.
    const [allowedContactDraft, setAllowedContactDraft] = useState("");
    const [companyProfile, setCompanyProfile] = useState(null);
    const [companyKnowledgeItem, setCompanyKnowledgeItem] = useState(null);
    const restrictedTools = useMemo(
        () => new Set(["create_company", "list_plans", "get_company_groups", "send_group_message"]),
        []
    );
    const filteredTools = useMemo(() => {
        return TOOL_CATALOG.filter(tool => {
            if (restrictedTools.has(tool.value)) {
                return user?.companyId === 1;
            }
            return true;
        });
    }, [user, restrictedTools]);

    // Agente novo nasce com TODAS as ferramentas ligadas. O conjunto desligado
    // fazia o agente responder bem e não fazer nada: não consultava agenda,
    // não atualizava contato, não mexia no funil. Quem não quer uma ferramenta
    // desmarca; descobrir que precisava marcar catorze é bem mais caro.
    const defaultToolValues = useMemo(
        () => filteredTools.map(tool => tool.value),
        [filteredTools]
    );

    useEffect(() => {
        const fetchPrompt = async () => {
            if (!promptId) {
                // Agente NOVO ja nasce configurado: ferramentas ligadas,
                // respostas divididas, digitacao simulada, audio entendido,
                // aviso de transbordo no e-mail de quem esta criando e os dados
                // da empresa na base de conhecimento.
                //
                // O texto do assistente de configuracao tambem entra so aqui:
                // sobrescrever o prompt de um agente ja salvo apagaria o que o
                // gestor escreveu, sem ele pedir.
                setPrompt({
                    ...initialState,
                    ...(initialPromptText ? { prompt: initialPromptText } : {}),
                    companyName:
                        companyProfile?.displayName ||
                        user?.company?.name ||
                        initialState.companyName,
                    toolsEnabled: defaultToolValues,
                    knowledgeBase: companyKnowledgeItem ? [companyKnowledgeItem] : [],
                    config: { ...buildDefaultAgentConfig({
                        website: companyProfile?.website,
                        email: user?.email
                    }), toolPermissionMode: "explicit" }
                });
                setSelectedProvider("openai");
                setSelectedModel("");
                return;
            }
            try {
                const { data } = await api.get(`/prompt/${promptId}`);
                setPrompt(prevState => {
                    // Vínculo salvo em qualquer canal suportado, não só WhatsApp.
                    const whatsappBindings = (data.channelBindings || []).filter(binding =>
                        SUPPORTED_BINDING_TYPES.includes(binding.channelType) && binding.whatsappId
                    );
                    const whatsappBinding = whatsappBindings[0];
                    return {
                        ...prevState,
                        ...data,
                        // Identificacao guardada em config.identity volta para os
                        // campos da aba. Sem isto o agente salvo reabre com a
                        // Identificacao em branco.
                        ...(data.config?.identity || {}),
                        aiUsageMode: data.aiUsageMode || "system",
                        toolsEnabled: data.toolsEnabled || [],
                        knowledgeSourceMode: data.knowledgeSourceMode || "private",
                        knowledgeBase: data.knowledgeBase || [],
                        config: data.config || {},
                        channelBinding: {
                            channelType: whatsappBinding?.channelType || "whatsapp",
                            whatsappId: whatsappBinding?.whatsappId || "",
                            whatsappIds: whatsappBindings.map(binding => String(binding.whatsappId)),
                            isActive: whatsappBinding ? Boolean(whatsappBinding.isActive) : true,
                            events: whatsappBinding?.events || ["message_received"],
                            allowedContacts: Array.isArray(whatsappBinding?.allowedContacts)
                                ? whatsappBinding.allowedContacts
                                : []
                        }
                    };
                });
                setSelectedVoice(data.voice);
                setSelectedProvider(data.provider || "openai");
                setSelectedModel(data.model || "");
            } catch (err) {
                toastError(err);
            }
        };

        fetchPrompt();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        promptId,
        open,
        initialPromptText,
        companyProfile,
        companyKnowledgeItem,
        defaultToolValues,
        user
    ]);

    useEffect(() => {
        const fetchAiMeta = async () => {
            if (!open || !user?.companyId) return;
            try {
                const [companyConfig, templates] = await Promise.all([
                    getCompanyAiConfig(user.companyId),
                    listAiAgentTemplates()
                ]);
                setCompanyAiConfig(companyConfig);
                setAiTemplates(Array.isArray(templates) ? templates : []);

                if (!promptId) {
                    const preferredProvider = companyConfig?.preferredProvider || "openai";
                    setSelectedProvider(preferredProvider);
                    const syncedModels = companyConfig?.globalModels?.[preferredProvider] || [];
                    // O primeiro da lista sincronizada e o primeiro em ordem
                    // alfabetica, nao o melhor: no Groq isso e "allam-2-7b", um
                    // modelo arabe de 7B que nao faz function calling. Prefere o
                    // padrao conhecido do provedor quando ele existe na lista.
                    const padraoDoProvedor = providerFallbackModels[preferredProvider]?.[0]?.value || "";
                    const padraoSincronizado = syncedModels.find(model => model.id === padraoDoProvedor);
                    setSelectedModel(
                        padraoSincronizado?.id || syncedModels[0]?.id || padraoDoProvedor || ""
                    );
                }
            } catch (err) {
                toastError(err);
            }
        };

        fetchAiMeta();
    }, [open, promptId, user]);

    useEffect(() => {
        const fetchCompanyProfile = async () => {
            if (!open) return;
            try {
                const { data } = await api.get("/company-profile");
                setCompanyProfile(data?.profile || null);
                setCompanyKnowledgeItem(data?.knowledgeItem || null);
            } catch {
                // Perfil indisponível não pode travar a edição do agente: o
                // formulário segue como era antes desta integração existir.
                setCompanyProfile(null);
                setCompanyKnowledgeItem(null);
            }
        };

        fetchCompanyProfile();
    }, [open]);

    useEffect(() => {
        const fetchSavedPrompts = async () => {
            if (!open) return;
            try {
                const { data } = await api.get("/prompt");
                setSavedPrompts(Array.isArray(data?.prompts) ? data.prompts : []);
            } catch (err) {
                toastError(err);
            }
        };

        fetchSavedPrompts();
    }, [open]);

    useEffect(() => {
        const fetchWhatsapps = async () => {
            if (!open) return;
            try {
                // Espelha as contas do hub antes de listar. A conexão do hub só
                // nascia no primeiro webhook de mensagem, então quem tinha
                // acabado de conectar o Instagram abria esta aba e via apenas o
                // WhatsApp — e concluía que o agente não funcionava nos outros
                // canais. Falhar aqui não impede a listagem do que já existe.
                await api.post("/channel-hub/sync-connections").catch(() => undefined);

                // Todas as conexões, não só as do WhatsApp: os canais do hub
                // (Instagram, Facebook, TikTok, WhatsApp oficial) também podem
                // ter um agente vinculado. Espelhos do hub desconectados não
                // entram: a linha espelha uma conta do hub que foi desconectada
                // e nunca é removida da tabela — era a origem dos canais
                // "fantasmas" desta lista.
                const { data } = await api.get("/whatsapp", {
                    params: { session: 0 }
                });
                setWhatsappOptions(
                    (Array.isArray(data) ? data : []).filter(connection =>
                        Boolean(resolveChannelType(connection)) &&
                        !(
                            (connection?.provider === "zernio" || Boolean(connection?.zernioAccountId)) &&
                            String(connection?.status || "").toUpperCase() !== "CONNECTED"
                        )
                    )
                );
            } catch (err) {
                toastError(err);
            }
        };

        fetchWhatsapps();
    }, [open]);

    const handleClose = (savedPrompt) => {
        setPrompt(initialState);
        setAllowedContactDraft("");
        setSelectedVoice("texto");
        setSelectedProvider("openai");
        setSelectedModel("");
        setActiveTab(0);
        setSelectedSavedPrompt("");
        setCompanyApiKeyInput({ openai: "", gemini: "", openrouter: "", groq: "", qwen: "" });
        setTestMessages([]);
        setTestInput("");
        setTestLoading(false);
        onClose(savedPrompt);
    };

    const handleProviderChange = (e) => {
        const newProvider = e.target.value;
        setSelectedProvider(newProvider);
        setSelectedModel(""); // Reset model when provider changes
    };

    const handleModelChange = (e) => {
        setSelectedModel(e.target.value);
    };

    const getCurrentModels = () => {
        const syncedModels = companyAiConfig?.globalModels?.[selectedProvider] || [];
        if (syncedModels.length > 0) {
            return syncedModels.map(model => ({
                value: model.id,
                label: model.name || model.id,
                free: /:free$/i.test(model.id)
            }));
        }
        return providerFallbackModels[selectedProvider] || openaiModels;
    };

    const getCreditsLabel = useCallback(() => {
        const creditInfo = companyAiConfig?.creditInfo;
        if (!creditInfo) return "...";
        if (creditInfo.allowed === 0) return "Ilimitado";
        return `${creditInfo.remaining} restantes`;
    }, [companyAiConfig]);

    // Escolher um template preenche o agente INTEIRO, nao so o prompt: dados do
    // negocio vindos do perfil da empresa, ferramentas, configuracao de
    // conversa e base de conhecimento. O template existe justamente para quem
    // nao sabe o que preencher; deixar oito campos vazios depois de escolher
    // um devolve o problema para a mesma pessoa.
    const handleApplyTemplate = useCallback((template, values, setFieldValue) => {
        if (!template) return;
        const nextValues = {
            ...values,
            agentName: values.agentName || template.name || DEFAULT_AGENT_FIELDS.agentName,
            companyName: companyProfile?.displayName || values.companyName || user?.company?.name || user?.companyName || DEFAULT_AGENT_FIELDS.companyName,
            industry: companyProfile?.niche || template.name || values.industry || DEFAULT_AGENT_FIELDS.industry,
            language: values.language || DEFAULT_AGENT_FIELDS.language,
            mainGoal: template.objective || values.mainGoal || DEFAULT_AGENT_FIELDS.mainGoal,
            communicationTone: companyProfile?.toneOfVoice || template.defaultTone || values.communicationTone || DEFAULT_AGENT_FIELDS.communicationTone,
            businessDescription: companyProfile?.description || values.businessDescription || DEFAULT_AGENT_FIELDS.businessDescription,
            productsOrServices: companyProfile?.products || values.productsOrServices || DEFAULT_AGENT_FIELDS.productsOrServices,
            openingHours: companyProfile?.businessHours || values.openingHours || DEFAULT_AGENT_FIELDS.openingHours,
            handoffRules: template.handoffRules || values.handoffRules || DEFAULT_AGENT_FIELDS.handoffRules,
            qualificationQuestions: Array.isArray(template.qualificationQuestions)
                ? template.qualificationQuestions.join("\n")
                : values.qualificationQuestions || DEFAULT_AGENT_FIELDS.qualificationQuestions,
            // Todas as ferramentas, e nao so as sugeridas pelo template: o
            // template descreve o nicho, nao o que a empresa pode fazer.
            toolsEnabled: defaultToolValues
        };
        setFieldValue("templateKey", template.key);
        setFieldValue("description", template.description || "");
        setFieldValue("agentName", nextValues.agentName);
        setFieldValue("companyName", nextValues.companyName);
        setFieldValue("industry", nextValues.industry);
        setFieldValue("language", nextValues.language);
        setFieldValue("mainGoal", nextValues.mainGoal);
        setFieldValue("communicationTone", nextValues.communicationTone);
        setFieldValue("businessDescription", nextValues.businessDescription);
        setFieldValue("productsOrServices", nextValues.productsOrServices);
        setFieldValue("openingHours", nextValues.openingHours);
        setFieldValue("handoffRules", nextValues.handoffRules);
        setFieldValue("qualificationQuestions", nextValues.qualificationQuestions);
        setFieldValue("prompt", buildPromptFromTemplate(template, nextValues, nextValues.toolsEnabled));
        setFieldValue("toolsEnabled", nextValues.toolsEnabled);
        setFieldValue("maxTokens", template.suggestedConfiguration?.maxTokens || values.maxTokens);
        setFieldValue("temperature", template.suggestedConfiguration?.temperature || values.temperature);
        // Creditos do sistema por padrao: quem escolhe template quase nunca tem
        // chave propria de provedor cadastrada, e o agente ficaria mudo.
        setFieldValue("aiUsageMode", template.suggestedConfiguration?.usageMode || "system");
        setFieldValue("config", {
            ...buildDefaultAgentConfig({
                website: companyProfile?.website,
                email: user?.email
            }),
            // O que o gestor ja tinha ajustado a mao continua valendo.
            ...(values.config || {})
        });
        if (companyKnowledgeItem && !(values.knowledgeBase || []).some(item => item?.id === companyKnowledgeItem.id)) {
            setFieldValue("knowledgeBase", [
                companyKnowledgeItem,
                ...(values.knowledgeBase || [])
            ]);
        }
        if (!values.name) {
            setFieldValue("name", template.name || "");
        }
        setSelectedProvider(template.suggestedConfiguration?.provider || "openai");
        setSelectedModel(template.suggestedConfiguration?.model || "");
        toast.success("Template aplicado. Identificação, ferramentas e conhecimento já preenchidos.");
    }, [user, companyProfile, companyKnowledgeItem, defaultToolValues]);

    const handleRegeneratePrompt = useCallback((values, setFieldValue, toolsOverride) => {
        const selectedTemplate = aiTemplates.find(template => template.key === values.templateKey);
        if (!selectedTemplate) {
            toast.error("Selecione um template antes de gerar o prompt.");
            return;
        }
        const nextTools = toolsOverride || values.toolsEnabled || [];
        setFieldValue("prompt", buildPromptFromTemplate(selectedTemplate, values, nextTools));
        toast.success("Prompt atualizado com os campos do agente.");
    }, [aiTemplates]);

    const handleCompanyKeyInputChange = useCallback((provider, value) => {
        setCompanyApiKeyInput(prev => ({ ...prev, [provider]: value }));
    }, []);

    const handleSavePrompt = async values => {
        // A typed but unapplied restriction must never be silently discarded:
        // an empty saved list means that the agent responds to everyone.
        if (allowedContactDraft.trim()) {
            toast.error("Adicione os contatos digitados ou limpe o campo antes de salvar o agente.");
            setActiveTab(2);
            return;
        }
        // Dois campos de nome na aba Identificacao: "Nome do Prompt" (name, o
        // que o backend exige) e "Nome do agente" (agentName, a persona). Quem
        // preenche "Gabriela" no segundo e nao repete no primeiro recebia
        // ERR_PROMPT_NAME_INVALID em JSON cru, de outra aba, sem saber qual
        // campo faltou. O nome do agente serve como nome do prompt.
        const nomeDoAgente =
            String(values.name || "").trim() || String(values.agentName || "").trim();
        if (!nomeDoAgente) {
            toastError("Dê um nome ao agente na aba Identificação antes de salvar.");
            setActiveTab(0);
            return;
        }
        if (!String(values.prompt || "").trim()) {
            toastError("O prompt está vazio. Escreva ou gere o prompt na aba Prompt & Fila.");
            setActiveTab(1);
            return;
        }
        const voiceConfig = values.config?.voiceAgent || {};
        if (values.config?.capabilities?.voice === true && voiceConfig.promptMode === "custom" && !String(voiceConfig.prompt || "").trim()) {
            toastError("Informe as instruções específicas de voz ou selecione o prompt principal.");
            setActiveTab(4);
            return;
        }
        if (values.config?.capabilities?.voice === true && voiceConfig.aiUsageMode === "own" &&
            (!String(voiceConfig.model || "").trim() || !companyAiConfig?.hasOwnKeys?.[voiceConfig.provider || companyAiConfig?.preferredProvider])) {
            toastError("Para usar chave própria na voz, cadastre a chave da empresa e informe o modelo do provedor selecionado.");
            setActiveTab(4);
            return;
        }

        const providerKeyField = selectedProvider || "openai";
        const nextUsageMode = values.aiUsageMode || "system";
        const ownKeyInput = (companyApiKeyInput[providerKeyField] || "").trim();
        const normalizedProvider = selectedProvider || companyAiConfig?.preferredProvider || "openai";
        const normalizedModel = selectedModel || getFallbackModelForProvider(normalizedProvider);

        if (nextUsageMode === "own" && !ownKeyInput && !companyAiConfig?.hasOwnKeys?.[providerKeyField]) {
            toastError("Informe uma API key da empresa para usar o modo próprio.");
            return;
        }

        const transientFields = new Set([
            "agentName",
            "channelBinding",
            "companyName",
            "industry",
            "language",
            "mainGoal",
            "communicationTone",
            "businessDescription",
            "productsOrServices",
            "openingHours",
            "address",
            "handoffRules",
            "qualificationQuestions",
            "customInstructions"
        ]);
        const persistedValues = Object.keys(values).reduce((acc, key) => {
            if (!transientFields.has(key)) {
                acc[key] = values[key];
            }
            return acc;
        }, {});

        // Os campos de Identificacao nao tinham coluna e eram simplesmente
        // descartados no salvar: quem preenchia nome do agente, empresa, ramo e
        // objetivo reabria o agente no dia seguinte e encontrava a aba vazia,
        // sem nenhum aviso de que aquilo nunca tinha sido guardado. Vao para
        // config.identity, que ja e um JSONB do proprio agente.
        const identity = Array.from(transientFields).reduce((acc, key) => {
            const valor = values[key];
            if (typeof valor === "string" && valor.trim()) acc[key] = valor;
            return acc;
        }, {});

        const selectedChannelIds = values.channelBinding?.whatsappIds ||
            (values.channelBinding?.whatsappId ? [values.channelBinding.whatsappId] : []);
        const priorChannelBindings = Array.isArray(persistedValues.channelBindings) ? persistedValues.channelBindings : [];
        const primaryChannelId = String(selectedChannelIds[0] || "");
        const sharedContactFilter = Array.isArray(values.channelBinding?.allowedContacts)
            ? values.channelBinding.allowedContacts : [];

        const promptData = {
            ...persistedValues,
            name: nomeDoAgente,
            config: { ...(persistedValues.config || {}), identity },
            versionNote: versionNote || null,
            voiceVersionNote: voiceVersionNote || null,
            voice: selectedVoice,
            provider: normalizedProvider,
            model: normalizedModel,
            aiUsageMode: nextUsageMode,
            apiKey: "",
            queueId: persistedValues.queueId || null,
            toolsEnabled: persistedValues.toolsEnabled || [],
            knowledgeSourceMode: persistedValues.knowledgeSourceMode === "company" ? "company" : "private",
            channelBindings: selectedChannelIds
                .map(id => {
                    const connection = whatsappOptions.find(item => String(item.id) === String(id));
                    if (!connection) return null;
                    const existingBinding = priorChannelBindings.find(binding =>
                        String(binding.whatsappId || "") === String(id) &&
                        (resolveChannelType(connection) || "whatsapp") === binding.channelType
                    );
                    return {
                        channelType: resolveChannelType(connection) || "whatsapp",
                        whatsappId: id,
                        isActive: Boolean(values.channelBinding?.isActive),
                        events: values.channelBinding?.events?.length ? values.channelBinding.events : ["message_received"],
                        // Preserve previously distinct filters unless the user explicitly
                        // edits this list. New channels inherit the visible restriction.
                        allowedContacts: String(id) === primaryChannelId || values.channelBinding?.applyAllowedContactsToAll || !existingBinding
                            ? sharedContactFilter
                            : (Array.isArray(existingBinding.allowedContacts) ? existingBinding.allowedContacts : [])
                    };
                }).filter(Boolean),
            managedChannelTypes: Array.from(new Set([
                // Tipos das conexões visíveis...
                ...whatsappOptions.map(connection => resolveChannelType(connection) || "whatsapp"),
                // ...e dos vínculos já gravados. Um vínculo órfão (canal
                // fantasma que sumiu da lista) precisa do tipo gerenciado para
                // o backend desativá-lo no salvar — senão ele fica ativo e
                // invisível, e o agente "revive" sozinho se o canal voltar.
                ...priorChannelBindings.map(binding => binding?.channelType)
                    .filter(type => SUPPORTED_BINDING_TYPES.includes(type))
            ]))
        };
        if (!normalizedProvider) {
            toastError("Selecione o provedor de IA");
            return;
        }
        if (nextUsageMode === "own" && !normalizedModel) {
            toastError("Selecione o modelo");
            return;
        }
        try {
            const aiConfigPayload = {
                aiUsageMode: nextUsageMode === "own" ? "own" : "system",
                aiPreferredProvider: normalizedProvider
            };

            if (nextUsageMode === "own" && ownKeyInput) {
                aiConfigPayload[providerKeyPayloadFields[providerKeyField] || "openaiApiKey"] = ownKeyInput;
            }

            await updateCompanyAiConfig(user.companyId, aiConfigPayload);

            let savedPrompt;
            if (promptId) {
                const { data } = await api.put(`/prompt/${promptId}`, promptData);
                savedPrompt = data;
            } else {
                const { data } = await api.post("/prompt", promptData);
                savedPrompt = data;
            }
            const refreshedConfig = await getCompanyAiConfig(user.companyId);
            setCompanyAiConfig(refreshedConfig);
            toast.success(promptId ? "Agente atualizado com sucesso" : "Agente criado com sucesso");
            handleClose(savedPrompt);
        } catch (err) {
            toastError(err);
            return;
        }
    };

    const buildTestPayload = useCallback((values, message) => {
        const provider = selectedProvider || companyAiConfig?.preferredProvider || "openai";
        return {
            prompt: values.prompt,
            message,
            provider,
            model: selectedModel || getFallbackModelForProvider(provider),
            temperature: Number(values.temperature || 0.7),
            maxTokens: Number(values.maxTokens || 300),
            aiUsageMode: values.aiUsageMode || "system",
            allowedTools: values.toolsEnabled || [],
            knowledgeSourceMode: values.knowledgeSourceMode || "private",
            knowledgeBase: values.knowledgeBase || [],
            // Orquestração do formulário (habilidades/subagentes ainda não salvos)
            config: values.config || {},
            context: testMessages.filter(item => !item.isError).map(item => ({
                role: item.role,
                content: item.contextContent || item.content
            }))
        };
    }, [companyAiConfig, selectedModel, selectedProvider, testMessages]);

    const handleSendTestMessage = useCallback(async values => {
        if (recordingTest || recordingStartingRef.current) return;
        const message = testInput.trim() || (testAttachment ? "Responda ao conteúdo do anexo." : "");
        if (!message) return;
        if (!values.prompt?.trim()) {
            toastError("Preencha o prompt antes de testar.");
            return;
        }

        const attachmentToSend = testAttachment;
        const userMessage = {
            id: `user-${Date.now()}`,
            role: "user",
            content: attachmentToSend ? `${message}\n📎 ${attachmentToSend.name}` : message
        };
        setTestMessages(prev => [...prev, userMessage]);
        setTestInput("");
        setTestLoading(true);

        try {
            const endpoint = promptId ? `/prompt/${promptId}/test` : "/prompt/test";
            const payload = buildTestPayload(values, message);
            const formData = new FormData();
            formData.append("payload", JSON.stringify(payload));
            if (attachmentToSend) formData.append("attachment", attachmentToSend);
            const { data } = await api.post(endpoint, formData);
            if (attachmentToSend) setTestAttachment(null);
            if (data?.attachmentContext) {
                setTestMessages(prev => prev.map(item => item.id === userMessage.id
                    ? { ...item, contextContent: `${message}\n\n${data.attachmentContext}` }
                    : item));
            }
            setTestMessages(prev => [
                ...prev,
                {
                    id: `assistant-${Date.now()}`,
                    role: "assistant",
                    content: data?.reply || "Nao consegui gerar uma resposta agora.",
                    toolProposals: Array.isArray(data?.toolProposals) ? data.toolProposals : [],
                    toolCoverage: data?.toolCoverage
                }
            ]);
        } catch (err) {
            const message =
                err?.response?.data?.message ||
                err?.response?.data?.error ||
                "Nao foi possivel testar o agente agora.";
            setTestInput(testInput.trim());
            toastError(message);
            setTestMessages(prev => [
                ...prev.filter(item => item.id !== userMessage.id),
                {
                    id: `error-${Date.now()}`,
                    role: "assistant",
                    content: message,
                    isError: true
                }
            ]);
        } finally {
            setTestLoading(false);
        }
    }, [buildTestPayload, promptId, recordingTest, testAttachment, testInput]);

    return (
        <div className={classes.root}>
            <EditorShell
                asPage={asPage}
                open={open}
                onClose={handleClose}
                paperClass={classes.dialogPaper}
                pageClass={classes.pageShell}
            >
                <div className={classes.dialogHeader}>
                    <SmartToyIcon className={classes.dialogIcon} />
                    <Typography variant="h6" className={classes.dialogTitle}>
                        {promptId
                            ? `${i18n.t("promptModal.title.edit")}`
                            : `${i18n.t("promptModal.title.add")}`}
                    </Typography>
                </div>
                
                <DialogContent className={classes.dialogContent}>
                    <Formik
                        initialValues={prompt}
                        enableReinitialize={true}
                        onSubmit={async (values, actions) => {
                            await handleSavePrompt(values);
                            actions.setSubmitting(false);
                        }}
                    >
                        {({ touched, errors, isSubmitting, values, setFieldValue, setValues, submitForm }) => (
                            <Form style={{ width: "100%" }}>
                                {initialTemplateKey && !promptId && (
                                    <TemplateAutoApplier
                                        templateKey={initialTemplateKey}
                                        templates={aiTemplates}
                                        onApply={handleApplyTemplate}
                                    />
                                )}
                                <Tabs
                                    value={activeTab}
                                    onChange={handleTabChange}
                                    indicatorColor="primary"
                                    textColor="primary"
                                    variant="scrollable"
                                    scrollButtons="auto"
                                    style={{
                                        marginBottom: 20,
                                        backgroundColor: "#fff",
                                        borderRadius: 10,
                                        border: "1px solid #e2e8f0",
                                        padding: "4px 8px",
                                    }}
                                >
                                    <Tab icon={<PersonIcon style={{ fontSize: 18, marginBottom: 2 }} />} label="Identificação" style={{ minHeight: 48, fontSize: "0.78rem", fontWeight: 700, textTransform: "none" }} />
                                    <Tab icon={<ForumIcon style={{ fontSize: 18, marginBottom: 2 }} />} label="Prompt & Fila" style={{ minHeight: 48, fontSize: "0.78rem", fontWeight: 700, textTransform: "none" }} />
                                    <Tab icon={<SettingsInputAntennaIcon style={{ fontSize: 18, marginBottom: 2 }} />} label="Canais" style={{ minHeight: 48, fontSize: "0.78rem", fontWeight: 700, textTransform: "none" }} />
                                    <Tab icon={<SmartToyIcon style={{ fontSize: 18, marginBottom: 2 }} />} label="Configuração IA" style={{ minHeight: 48, fontSize: "0.78rem", fontWeight: 700, textTransform: "none" }} />
                                    <Tab value={4} icon={<CallIcon style={{ fontSize: 18, marginBottom: 2 }} />} label="Agente de voz" style={{ minHeight: 48, fontSize: "0.78rem", fontWeight: 700, textTransform: "none" }} />
                                    <Tab value={5} icon={<LibraryBooksIcon style={{ fontSize: 18, marginBottom: 2 }} />} label="Conhecimento" style={{ minHeight: 48, fontSize: "0.78rem", fontWeight: 700, textTransform: "none" }} />
                                    <Tab value={6} icon={<AutoAwesomeIcon style={{ fontSize: 18, marginBottom: 2 }} />} label="Habilidades & Subagentes" style={{ minHeight: 48, fontSize: "0.78rem", fontWeight: 700, textTransform: "none" }} />
                                    <Tab value={7} icon={<ChatIcon style={{ fontSize: 18, marginBottom: 2 }} />} label="Teste do agente" style={{ minHeight: 48, fontSize: "0.78rem", fontWeight: 700, textTransform: "none" }} />
                                </Tabs>

                                {activeTab === 0 && (
                                    <>
                                        {/* A lista de templates NAO se repete aqui. Ela vive na
                                            galeria de "Criar Agente / Templates", que e de onde o
                                            usuario chega: escolher la ja preenche este formulario
                                            pelo TemplateAutoApplier acima. Ter as duas listas
                                            fazia parecer que eram coisas diferentes, e quem
                                            clicasse na de dentro sobrescrevia o que tinha acabado
                                            de escolher na galeria. */}

                                        {/* Etapa 1: Nome */}
                                        <Typography className={classes.sectionTitle}>
                                            <PersonIcon className={classes.sectionIcon} />
                                            Nome do Prompt
                                        </Typography>

                                        <Typography variant="body2" color="textSecondary">
                                            Escolha um nome curto e fácil de identificar para este prompt.
                                        </Typography>

                                        <Field
                                            as={TextField}
                                            label={i18n.t("promptModal.form.name")}
                                            name="name"
                                            error={touched.name && Boolean(errors.name)}
                                            helperText={touched.name && errors.name}
                                            variant="outlined"
                                            margin="dense"
                                            fullWidth
                                            required
                                            className={classes.formControl}
                                            InputProps={{
                                                startAdornment: (
                                                    <InputAdornment position="start">
                                                        <PersonIcon className={classes.fieldIcon} />
                                                    </InputAdornment>
                                                ),
                                            }}
                                        />

                                        <Typography className={classes.sectionTitle}>
                                            <AssignmentIcon className={classes.sectionIcon} />
                                            Perfil do agente
                                        </Typography>

                                        <Typography variant="body2" color="textSecondary">
                                            Preencha dados simples para montar o prompt profissional automaticamente.
                                        </Typography>

                                        <Grid container spacing={1}>
                                            <Grid item xs={12} md={6}>
                                                <Field
                                                    as={TextField}
                                                    label="Nome do agente"
                                                    name="agentName"
                                                    variant="outlined"
                                                    margin="dense"
                                                    fullWidth
                                                    className={classes.formControl}
                                                />
                                            </Grid>
                                            <Grid item xs={12} md={6}>
                                                <Field
                                                    as={TextField}
                                                    label="Nome da empresa"
                                                    name="companyName"
                                                    variant="outlined"
                                                    margin="dense"
                                                    fullWidth
                                                    className={classes.formControl}
                                                />
                                            </Grid>
                                            <Grid item xs={12} md={6}>
                                                <Field
                                                    as={TextField}
                                                    label="Setor / industria"
                                                    name="industry"
                                                    variant="outlined"
                                                    margin="dense"
                                                    fullWidth
                                                    className={classes.formControl}
                                                />
                                            </Grid>
                                            <Grid item xs={12} md={6}>
                                                <Field
                                                    as={TextField}
                                                    label="Idioma"
                                                    name="language"
                                                    variant="outlined"
                                                    margin="dense"
                                                    fullWidth
                                                    className={classes.formControl}
                                                />
                                            </Grid>
                                            <Grid item xs={12} md={6}>
                                                <Field
                                                    as={TextField}
                                                    label="Tom de comunicacao"
                                                    name="communicationTone"
                                                    variant="outlined"
                                                    margin="dense"
                                                    fullWidth
                                                    className={classes.formControl}
                                                />
                                            </Grid>
                                            <Grid item xs={12} md={6}>
                                                <Field
                                                    as={TextField}
                                                    label="Objetivo principal"
                                                    name="mainGoal"
                                                    variant="outlined"
                                                    margin="dense"
                                                    fullWidth
                                                    className={classes.formControl}
                                                />
                                            </Grid>
                                            <Grid item xs={12}>
                                                <Field
                                                    as={TextField}
                                                    label="Descricao comercial"
                                                    name="businessDescription"
                                                    variant="outlined"
                                                    margin="dense"
                                                    fullWidth
                                                    multiline
                                                    rows={2}
                                                    className={classes.formControl}
                                                />
                                            </Grid>
                                            <Grid item xs={12}>
                                                <Field
                                                    as={TextField}
                                                    label="Instrucoes extras"
                                                    name="customInstructions"
                                                    variant="outlined"
                                                    margin="dense"
                                                    fullWidth
                                                    multiline
                                                    rows={3}
                                                    className={classes.formControl}
                                                />
                                            </Grid>
                                        </Grid>
                                    </>
                                )}

                                {activeTab === 1 && (
                                    <>
                                        {/* Etapa 3: Prompt gerado e fila */}
                                        <Typography className={classes.sectionTitle}>
                                            Prompt principal
                                        </Typography>

                                        <Typography variant="body2" color="textSecondary">
                                            Revise, ajuste ou substitua o texto do prompt antes de escolher a fila de atendimento.
                                        </Typography>

                                        <Box display="flex" justifyContent="flex-end" mb={1}>
                                            <Button
                                                variant="outlined"
                                                color="primary"
                                                startIcon={<ModelTrainingIcon />}
                                                onClick={() => handleRegeneratePrompt(values, setFieldValue)}
                                            >
                                                Gerar prompt pelos campos
                                            </Button>
                                        </Box>

                                        {/* Blocos prontos de ferramentas (estilo N8N): insere a instrução no prompt */}
                                        <Box mb={1}>
                                            <Button
                                                size="small"
                                                variant="outlined"
                                                onClick={() => setPromptBlocksOpen(v => !v)}
                                            >
                                                {promptBlocksOpen ? "▲ Ocultar blocos de ferramentas" : "▼ Blocos prontos de ferramentas"}
                                            </Button>
                                            {promptBlocksOpen && (
                                                <Grid container spacing={1} style={{ marginTop: 4 }}>
                                                    {AGENT_PROMPT_BLOCKS.map(block => (
                                                        <Grid item xs={12} sm={6} md={4} key={block.id}>
                                                            <Paper variant="outlined" style={{ padding: 8, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, height: "100%" }}>
                                                                <Typography style={{ fontSize: "0.78rem", fontWeight: 600 }}>{block.label}</Typography>
                                                                <Button
                                                                    size="small"
                                                                    variant="contained"
                                                                    color="primary"
                                                                    style={{ minWidth: 90, whiteSpace: "nowrap" }}
                                                                    onClick={() => {
                                                                        setFieldValue("prompt", `${values.prompt || ""}${block.text}`);
                                                                        toast.success(`Bloco "${block.label}" adicionado ao prompt.`);
                                                                    }}
                                                                >
                                                                    Adicionar
                                                                </Button>
                                                            </Paper>
                                                        </Grid>
                                                    ))}
                                                </Grid>
                                            )}
                                        </Box>

                                        <Grid container spacing={2}>
                                            <Grid item xs={12} md={promptId ? 6 : 8}>
                                                <Field
                                                    as={TextField}
                                                    label={i18n.t("promptModal.form.prompt")}
                                                    name="prompt"
                                                    error={touched.prompt && Boolean(errors.prompt)}
                                                    helperText={touched.prompt && errors.prompt}
                                                    variant="outlined"
                                                    margin="dense"
                                                    fullWidth
                                                    multiline
                                                    rows={18}
                                                    className={classes.formControl}
                                                    InputProps={{
                                                        style: { minHeight: 260 }
                                                    }}
                                                />
                                                <TextField
                                                    label="Nota da alteração (opcional)"
                                                    value={versionNote}
                                                    onChange={(e) => setVersionNote(e.target.value)}
                                                    variant="outlined"
                                                    margin="dense"
                                                    fullWidth
                                                    helperText="Cada salvamento com texto alterado cria uma nova versão do prompt."
                                                />
                                            </Grid>
                                            <Grid item xs={12} md={promptId ? 3 : 4}>
                                                <Paper variant="outlined" style={{ padding: 12, maxHeight: 420, overflowY: "auto" }}>
                                                    <Typography style={{ fontWeight: 700, fontSize: "0.9rem", marginBottom: 8 }}>Ferramentas</Typography>
                                                    <TextField select fullWidth variant="outlined" size="small" label="Permissões" value={values.config?.toolPermissionMode || "legacy"}
                                                        onChange={event => setFieldValue("config", { ...(values.config || {}), toolPermissionMode: event.target.value })}>
                                                        {!values.config?.toolPermissionMode && <MenuItem value="legacy" disabled>Legado — revise</MenuItem>}
                                                        <MenuItem value="explicit">Escolher ferramentas</MenuItem>
                                                        <MenuItem value="inherit">Herdar da empresa</MenuItem>
                                                    </TextField>
                                                    <Typography variant="caption" color="textSecondary" component="div" style={{ marginTop: 8 }}>
                                                        {values.config?.toolPermissionMode === "inherit" ? "A seleção é definida pela empresa." : !values.config?.toolPermissionMode ? "Revise as permissões legadas antes de alterar." : "A seleção autoriza as ferramentas no servidor. O texto manual permanece intacto."}
                                                    </Typography>
                                                    <Typography variant="caption" color="textSecondary" component="div" style={{ marginTop: 8 }}>
                                                        As orientações abaixo são uma prévia. O servidor adiciona instruções às ações permitidas para o canal; elas não alteram o texto manual. Salve o agente para aplicá-las.
                                                    </Typography>
                                                    {(values.toolsEnabled?.includes("create_appointment") || values.toolsEnabled?.includes("list_agendas")) && (
                                                        <Box style={{ marginTop: 12 }}>
                                                            <TextField select fullWidth variant="outlined" size="small"
                                                                label="Agendas de atuação do agente"
                                                                value={values.config?.agentScheduleIds || []}
                                                                SelectProps={{
                                                                    multiple: true,
                                                                    renderValue: sel => (sel || []).map(id => agentSchedules.find(s => s.id === id)?.name || `#${id}`).join(", ") || "(todas)"
                                                                }}
                                                                onChange={event => setFieldValue("config", { ...(values.config || {}), agentScheduleIds: event.target.value })}
                                                            >
                                                                {agentSchedules.map(schedule => (
                                                                    <MenuItem key={schedule.id} value={schedule.id}>
                                                                        <Checkbox checked={(values.config?.agentScheduleIds || []).includes(schedule.id)} />
                                                                        <ListItemText primary={`${schedule.name}${schedule.userGoogleCalendarIntegrationId ? " · Google conectado" : ""}`} />
                                                                    </MenuItem>
                                                                ))}
                                                            </TextField>
                                                            <Typography variant="caption" color="textSecondary" component="div" style={{ marginTop: 4 }}>
                                                                Vazio = o agente pode usar TODAS as agendas da empresa. Selecione para restringir (ex.: agendas com Google conectado).
                                                            </Typography>
                                                            <TextField select fullWidth variant="outlined" size="small" margin="normal"
                                                                label="Agenda padrão (cliente sem profissional citado)"
                                                                value={values.config?.defaultScheduleId || ""}
                                                                onChange={event => setFieldValue("config", { ...(values.config || {}), defaultScheduleId: event.target.value || null })}
                                                            >
                                                                <MenuItem value="">Nenhuma</MenuItem>
                                                                {agentSchedules.map(schedule => (
                                                                    <MenuItem key={schedule.id} value={schedule.id}>{schedule.name}</MenuItem>
                                                                ))}
                                                            </TextField>
                                                        </Box>
                                                    )}
                                                    {values.config?.toolPermissionMode !== "inherit" && filteredTools.map(tool => <Box key={tool.value} display="flex" alignItems="center" justifyContent="space-between" style={{ borderBottom: "1px solid #e2e8f0" }}>
                                                        <Box><Typography variant="body2">{tool.title}{DEFAULT_SENSITIVE_TOOLS.includes(tool.value) ? " · sensível" : ""}</Typography><Typography variant="caption" color="textSecondary">{tool.description}</Typography>{values.toolsEnabled?.includes(tool.value) && <Typography variant="caption" component="div">{TOOL_INSTRUCTIONS[tool.value] || "A ação deve ser usada somente quando autorizada e apropriada ao contexto."}</Typography>}</Box>
                                                        <Switch size="small" color="primary" inputProps={{ "aria-label": tool.title }} checked={Boolean(values.toolsEnabled?.includes(tool.value))} onChange={(_, enabled) => {
                                                            setFieldValue("config", { ...(values.config || {}), toolPermissionMode: "explicit" });
                                                            const current = values.toolsEnabled || [];
                                                            setFieldValue("toolsEnabled", enabled ? [...current, tool.value] : current.filter(name => name !== tool.value));
                                                        }} />
                                                    </Box>)}
                                                </Paper>
                                            </Grid>
                                            {promptId && (
                                                <Grid item xs={12} md={3}>
                                                    <Paper
                                                        variant="outlined"
                                                        style={{ padding: 12, maxHeight: 420, overflowY: "auto" }}
                                                    >
                                                        <Typography style={{ fontWeight: 700, fontSize: "0.9rem", marginBottom: 4 }}>
                                                            Versões do Prompt
                                                        </Typography>
                                                        <Typography variant="body2" color="textSecondary" style={{ marginBottom: 8 }}>
                                                            Restaure uma versão anterior quando precisar voltar o comportamento do agente.
                                                        </Typography>
                                                        {promptVersions.length === 0 && (
                                                            <Typography variant="body2" color="textSecondary">
                                                                Nenhuma versão registrada ainda — salve o agente para criar a primeira.
                                                            </Typography>
                                                        )}
                                                        {promptVersions.map((version, idx) => (
                                                            <Paper
                                                                key={version.id}
                                                                variant="outlined"
                                                                style={{
                                                                    padding: 8,
                                                                    marginBottom: 8,
                                                                    borderColor: idx === 0 ? "var(--color-primary, #22a45d)" : undefined
                                                                }}
                                                            >
                                                                <Typography style={{ fontWeight: 600, fontSize: "0.8rem" }}>
                                                                    Versão {version.version}{idx === 0 ? " (ativa)" : ""}
                                                                </Typography>
                                                                <Typography variant="caption" color="textSecondary" component="div">
                                                                    {new Date(version.createdAt).toLocaleString("pt-BR")}
                                                                    {version.changeNote ? ` — ${version.changeNote}` : ""}
                                                                </Typography>
                                                                <Typography
                                                                    variant="caption"
                                                                    component="div"
                                                                    style={{
                                                                        color: "#64748b",
                                                                        whiteSpace: "nowrap",
                                                                        overflow: "hidden",
                                                                        textOverflow: "ellipsis"
                                                                    }}
                                                                >
                                                                    {String(version.content || "").slice(0, 90)}
                                                                </Typography>
                                                                {idx > 0 && (
                                                                    <Button
                                                                        size="small"
                                                                        variant="outlined"
                                                                        disabled={restoringVersionId === version.id}
                                                                        onClick={() => handleRestoreVersion(version, setValues)}
                                                                        style={{ marginTop: 4, textTransform: "none" }}
                                                                    >
                                                                        {restoringVersionId === version.id ? "Restaurando..." : "Restaurar"}
                                                                    </Button>
                                                                )}
                                                            </Paper>
                                                        ))}
                                                    </Paper>
                                                </Grid>
                                            )}
                                        </Grid>

                                        <Typography className={classes.sectionTitle}>
                                            <AccountTreeIcon className={classes.sectionIcon} />
                                            Fila de atendimento
                                        </Typography>

                                        <Typography variant="body2" color="textSecondary">
                                            Selecione a fila/setor onde este assistente de IA será utilizado.
                                        </Typography>

                                        <QueueSelectSingle 
                                            className={classes.formControl}
                                            InputProps={{
                                                startAdornment: (
                                                    <InputAdornment position="start">
                                                        <AccountTreeIcon className={classes.fieldIcon} />
                                                    </InputAdornment>
                                                ),
                                            }}
                                        />
                                    </>
                                )}

                                {activeTab === 2 && (
                                    <>
                                        <div className={classes.configSection}>
                                            <Typography className={classes.sectionTitle}>
                                                <SettingsInputAntennaIcon className={classes.sectionIcon} />
                                                Canais de atuação
                                            </Typography>
                                            <Typography variant="body2" color="textSecondary" style={{ marginBottom: 12 }}>
                                                Escolha uma ou mais conexões para este agente. As alterações são aplicadas a cada canal selecionado; conexões removidas da seleção ficam inativas para este agente.
                                            </Typography>
                                            <Paper variant="outlined" style={{ padding: 14, borderRadius: 8 }}>
                                                <Grid container spacing={2} alignItems="center">
                                                    <Grid item xs={12} md={5}>
                                                        <FormControl variant="outlined" fullWidth margin="dense" className={classes.formControl}>
                                                            <InputLabel>Canal de atendimento</InputLabel>
                                                            <Select
                                                                multiple
                                                                value={values.channelBinding?.whatsappIds || (values.channelBinding?.whatsappId ? [String(values.channelBinding.whatsappId)] : [])}
                                                                renderValue={selected => selected.map(id => {
                                                                    const connection = whatsappOptions.find(item => String(item.id) === String(id));
                                                                    // Vínculo órfão (canal desconectado/fantasma): rotulo
                                                                    // legível em vez do id cru.
                                                                    return connection ? connectionOptionLabel(connection) : "Canal indisponível";
                                                                }).join(", ")}
                                                                onChange={event => {
                                                                    const selectedIds = event.target.value;
                                                                    const primaryId = selectedIds[0] || "";
                                                                    const connection = whatsappOptions.find(item => String(item.id) === String(primaryId));
                                                                    const savedPrimaryBinding = (values.channelBindings || []).find(binding =>
                                                                        String(binding.whatsappId || "") === String(primaryId) &&
                                                                        (resolveChannelType(connection) || "whatsapp") === binding.channelType
                                                                    );
                                                                    setFieldValue("channelBinding", {
                                                                        ...(values.channelBinding || {}),
                                                                        channelType:
                                                                            resolveChannelType(connection) || "whatsapp",
                                                                        whatsappId: primaryId,
                                                                        whatsappIds: selectedIds.map(String),
                                                                        allowedContacts: values.channelBinding?.applyAllowedContactsToAll || String(values.channelBinding?.whatsappId || "") === String(primaryId)
                                                                            ? (values.channelBinding?.allowedContacts || [])
                                                                            : (Array.isArray(savedPrimaryBinding?.allowedContacts) ? savedPrimaryBinding.allowedContacts : []),
                                                                        applyAllowedContactsToAll: Boolean(values.channelBinding?.applyAllowedContactsToAll)
                                                                    });
                                                                }}
                                                                label="Canais de atendimento"
                                                            >
                                                                {whatsappOptions.map(whatsapp => (
                                                                    <MenuItem key={whatsapp.id} value={String(whatsapp.id)}>
                                                                        <Checkbox checked={(values.channelBinding?.whatsappIds || []).map(String).includes(String(whatsapp.id))} />
                                                                        {connectionOptionLabel(whatsapp)}
                                                                    </MenuItem>
                                                                ))}
                                                            </Select>
                                                        </FormControl>
                                                    </Grid>
                                                    <Grid item xs={12} md={3}>
                                                        <FormControlLabel
                                                            control={
                                                                <Switch
                                                                    color="primary"
                                                                    checked={Boolean(values.channelBinding?.isActive)}
                                                                    onChange={event =>
                                                                        setFieldValue("channelBinding", {
                                                                            ...(values.channelBinding || {}),
                                                                            isActive: event.target.checked
                                                                        })
                                                                    }
                                                                />
                                                            }
                                                            label={values.channelBinding?.isActive ? "Ativo" : "Inativo"}
                                                        />
                                                    </Grid>
                                                    <Grid item xs={12} md={4}>
                                                        <FormControlLabel
                                                            control={
                                                                <Checkbox
                                                                    color="primary"
                                                                    checked={(values.channelBinding?.events || []).includes("message_received")}
                                                                    onChange={event =>
                                                                        setFieldValue("channelBinding", {
                                                                            ...(values.channelBinding || {}),
                                                                            events: event.target.checked ? ["message_received"] : []
                                                                        })
                                                                    }
                                                                />
                                                            }
                                                            label="Mensagem recebida"
                                                        />
                                                    </Grid>
                                                </Grid>
                                            </Paper>

                                            {/* Filtro de contatos, igual ao do Copiloto: com a lista
                                                preenchida o agente so responde a quem esta nela. Vazia,
                                                responde a todos, que e o comportamento de sempre. */}
                                            {values.channelBinding?.whatsappId && (() => {
                                                const lista = values.channelBinding?.allowedContacts || [];
                                                const adicionar = () => {
                                                    const novos = allowedContactDraft.split(/[,\n]+/).map(valor => {
                                                        const bruto = valor.trim().replace(/^@+/, "");
                                                        return /^[\d\s()+.-]+$/.test(bruto) ? bruto.replace(/\D/g, "") : bruto.toLowerCase();
                                                    }).filter(Boolean);
                                                    if (!novos.length) return;
                                                    setFieldValue("channelBinding", {
                                                        ...(values.channelBinding || {}),
                                                        allowedContacts: Array.from(new Set([...lista, ...novos])),
                                                        applyAllowedContactsToAll: true
                                                    });
                                                    setAllowedContactDraft("");
                                                };
                                                return (
                                                    <Paper variant="outlined" style={{ padding: 14, borderRadius: 8, marginTop: 12 }}>
                                                        <Typography variant="subtitle2" style={{ fontWeight: 700 }}>
                                                            Responder só para
                                                        </Typography>
                                                        <Typography variant="body2" color="textSecondary" style={{ marginBottom: 8 }}>
                                                            Informe números com DDI e DDD, IDs ou @usuários, separados por vírgula. Ao editar a lista, ela será aplicada a todos os canais selecionados. Lista vazia permite respostas a todos.
                                                        </Typography>
                                                        {(values.channelBinding?.whatsappIds || []).length > 1 && !values.channelBinding?.applyAllowedContactsToAll && (
                                                            <Typography variant="caption" color="textSecondary" component="div" style={{ marginBottom: 8 }}>
                                                                Esta lista mostra o primeiro canal. Filtros diferentes já salvos nos demais canais são preservados até você editar a lista.
                                                            </Typography>
                                                        )}
                                                        <Box display="flex" style={{ gap: 8 }} alignItems="center">
                                                            <TextField
                                                                variant="outlined"
                                                                size="small"
                                                                fullWidth
                                                                placeholder="5531999998888, @usuario, ID"
                                                                value={allowedContactDraft}
                                                                onChange={e => setAllowedContactDraft(e.target.value)}
                                                                onKeyDown={e => {
                                                                    if (e.key === "Enter") {
                                                                        e.preventDefault();
                                                                        adicionar();
                                                                    }
                                                                }}
                                                            />
                                                            <Button variant="outlined" color="primary" onClick={adicionar}>
                                                                Adicionar
                                                            </Button>
                                                        </Box>
                                                        <Box display="flex" flexWrap="wrap" style={{ gap: 6, marginTop: 10 }}>
                                                            {lista.length === 0 ? (
                                                                <Chip size="small" label="Todos os contatos" variant="outlined" />
                                                            ) : (
                                                                lista.map(item => (
                                                                    <Chip
                                                                        key={item}
                                                                        size="small"
                                                                        color="primary"
                                                                        label={/^\d+$/.test(item) ? item : `@${item}`}
                                                                        onDelete={() =>
                                                                            setFieldValue("channelBinding", {
                                                                                ...(values.channelBinding || {}),
                                                                                allowedContacts: lista.filter(outro => outro !== item),
                                                                                applyAllowedContactsToAll: true
                                                                            })
                                                                        }
                                                                    />
                                                                ))
                                                            )}
                                                        </Box>
                                                    </Paper>
                                                );
                                            })()}
                                        </div>
                                    </>
                                )}

                                {activeTab === 3 && (
                                    <>
                                        {/* Etapa 4: Configuração de IA */}
                                        <Typography className={classes.sectionTitle}>
                                            <SmartToyIcon className={classes.sectionIcon} />
                                            Configuração de IA
                                        </Typography>

                                        <Typography variant="body2" color="textSecondary">
                                            Escolha o provedor, o modelo e como este agente deve consumir IA.
                                        </Typography>

                                        <div className={classes.usageModeGrid}>
                                            <div
                                                className={`${classes.usageModeCard} ${values.aiUsageMode === "system" ? "active" : ""}`}
                                                onClick={() => setFieldValue("aiUsageMode", "system")}
                                            >
                                                <Typography variant="subtitle2" style={{ fontWeight: 700 }}>
                                                    Usar créditos do sistema
                                                </Typography>
                                                <Typography variant="body2" color="textSecondary">
                                                    Usa a chave central do backend e desconta créditos da empresa.
                                                </Typography>
                                            </div>
                                            <div
                                                className={`${classes.usageModeCard} ${values.aiUsageMode === "own" ? "active" : ""}`}
                                                onClick={() => setFieldValue("aiUsageMode", "own")}
                                            >
                                                <Typography variant="subtitle2" style={{ fontWeight: 700 }}>
                                                    Usar minha API key
                                                </Typography>
                                                <Typography variant="body2" color="textSecondary">
                                                    Usa a chave da própria empresa e não consome créditos do sistema.
                                                </Typography>
                                            </div>
                                        </div>

                                        {/* Provedor e modelo: visíveis APENAS quando o usuário usa API key própria */}
                                        {values.aiUsageMode === "own" && (
                                            <div className={classes.multFieldLine}>
                                                <FormControl
                                                    variant="outlined"
                                                    className={classes.formControl}
                                                    margin="dense"
                                                >
                                                    <InputLabel>Provedor de IA</InputLabel>
                                                    <Select
                                                        value={selectedProvider}
                                                        onChange={handleProviderChange}
                                                        label="Provedor de IA"
                                                        className={classes.modelSelect}
                                                    >
                                                        <MenuItem value="openai">OpenAI</MenuItem>
                                                        <MenuItem value="gemini">Google Gemini</MenuItem>
                                                        <MenuItem value="openrouter">OpenRouter</MenuItem>
                                                        <MenuItem value="qwen">Qwen (servidor próprio)</MenuItem>
                                                        <MenuItem value="groq">Groq</MenuItem>
                                                    </Select>
                                                </FormControl>

                                                <FormControl
                                                    variant="outlined"
                                                    className={classes.formControl}
                                                    margin="dense"
                                                >
                                                    <InputLabel>Modelo</InputLabel>
                                                    <Select
                                                        value={selectedModel}
                                                        onChange={handleModelChange}
                                                        label="Modelo"
                                                        className={classes.modelSelect}
                                                    >
                                                        {getCurrentModels().map((model) => (
                                                            <MenuItem key={model.value} value={model.value}>
                                                                <Box display="flex" alignItems="center" width="100%">
                                                                    {model.label}
                                                                    {model.free && (
                                                                        <span className={classes.freeLabel}>
                                                                            Grátis
                                                                        </span>
                                                                    )}
                                                                </Box>
                                                            </MenuItem>
                                                        ))}
                                                    </Select>
                                                </FormControl>
                                            </div>
                                        )}

                                        {values.aiUsageMode === "system" ? (
                                            <div className={classes.usageInfoBox}>
                                                <Typography variant="subtitle2" style={{ fontWeight: 700 }}>
                                                    Créditos disponíveis
                                                </Typography>
                                                <Typography variant="body2" color="textSecondary">
                                                    Saldo atual da empresa: {getCreditsLabel()}
                                                </Typography>
                                                <Typography variant="body2" color="textSecondary" style={{ marginTop: 4 }}>
                                                    Cada resposta do agente consome 1 crédito. O provedor e modelo são gerenciados pelo sistema.
                                                </Typography>
                                                <div className={classes.inlineMeta}>
                                                    <Chip label="Modo protegido via backend" size="small" color="primary" />
                                                </div>
                                            </div>
                                        ) : (
                                            <div className={classes.usageInfoBox}>
                                                <Typography variant="subtitle2" style={{ fontWeight: 700 }}>
                                                    API key da empresa
                                                </Typography>
                                                <Typography variant="body2" color="textSecondary">
                                                    A chave fica armazenada no backend e não é devolvida ao frontend.
                                                </Typography>
                                                <TextField
                                                    label={`${providerLabels[selectedProvider] || "IA"} API Key da empresa`}
                                                    value={companyApiKeyInput[selectedProvider] || ""}
                                                    onChange={event =>
                                                        handleCompanyKeyInputChange(
                                                            selectedProvider,
                                                            event.target.value
                                                        )
                                                    }
                                                    type={showApiKey ? "text" : "password"}
                                                    variant="outlined"
                                                    margin="dense"
                                                    fullWidth
                                                    className={classes.formControl}
                                                    helperText={
                                                        companyAiConfig?.hasOwnKeys?.[selectedProvider]
                                                            ? `Já existe uma chave salva: ${companyAiConfig?.maskedKeys?.[selectedProvider]}`
                                                            : "Nenhuma chave salva ainda para este provedor."
                                                    }
                                                    InputProps={{
                                                        startAdornment: (
                                                            <InputAdornment position="start">
                                                                <VpnKeyIcon className={classes.fieldIcon} />
                                                            </InputAdornment>
                                                        ),
                                                        endAdornment: (
                                                            <InputAdornment position="end">
                                                                <IconButton onClick={handleToggleApiKey}>
                                                                    {showApiKey ? <VisibilityOff style={{ color: "#ef4444" }} /> : <Visibility style={{ color: "#6366f1" }} />}
                                                                </IconButton>
                                                            </InputAdornment>
                                                        ),
                                                    }}
                                                />
                                            </div>
                                        )}
                                        {/* Mensagens Humanizadas */}
                                        <div className={classes.configSection} style={{ marginTop: 24 }}>
                                            <Typography className={classes.sectionTitle}>
                                                <ChatIcon className={classes.sectionIcon} />
                                                Mensagens Humanizadas
                                            </Typography>
                                            <Typography variant="body2" color="textSecondary" style={{ marginBottom: 12 }}>
                                                Divida respostas longas em mensagens menores para simular comportamento humano no WhatsApp.
                                            </Typography>
                                            <FormControlLabel
                                                control={
                                                    <Switch
                                                        checked={Boolean(values.config?.splitMessagesEnabled)}
                                                        onChange={e => setFieldValue("config", { ...values.config, splitMessagesEnabled: e.target.checked })}
                                                        color="primary"
                                                    />
                                                }
                                                label="Dividir respostas longas em mensagens menores"
                                            />
                                            {values.config?.splitMessagesEnabled && (
                                                <Grid container spacing={2} style={{ marginTop: 4 }}>
                                                    <Grid item xs={6}>
                                                        <TextField
                                                            label="Máx. mensagens por resposta"
                                                            type="number"
                                                            variant="outlined"
                                                            size="small"
                                                            fullWidth
                                                            value={values.config?.maxMessagesPerReply ?? 4}
                                                            onChange={e => setFieldValue("config", { ...values.config, maxMessagesPerReply: Number(e.target.value) })}
                                                            inputProps={{ min: 2, max: 8 }}
                                                        />
                                                    </Grid>
                                                    <Grid item xs={6}>
                                                        <TextField
                                                            label="Máx. chars por mensagem"
                                                            type="number"
                                                            variant="outlined"
                                                            size="small"
                                                            fullWidth
                                                            value={values.config?.maxCharsPerMessage ?? 300}
                                                            onChange={e => setFieldValue("config", { ...values.config, maxCharsPerMessage: Number(e.target.value) })}
                                                            inputProps={{ min: 100, max: 1000 }}
                                                        />
                                                    </Grid>
                                                    <Grid item xs={12}>
                                                        <FormControlLabel
                                                            control={
                                                                <Switch
                                                                    checked={Boolean(values.config?.typingSimulationEnabled ?? true)}
                                                                    onChange={e => setFieldValue("config", { ...values.config, typingSimulationEnabled: e.target.checked })}
                                                                    color="primary"
                                                                    size="small"
                                                                />
                                                            }
                                                            label="Simular digitando entre mensagens"
                                                        />
                                                    </Grid>
                                                    {values.config?.typingSimulationEnabled && (
                                                        <>
                                                            <Grid item xs={6}>
                                                                <TextField
                                                                    label="Delay mínimo (ms)"
                                                                    type="number"
                                                                    variant="outlined"
                                                                    size="small"
                                                                    fullWidth
                                                                    value={values.config?.typingDelayMinMs ?? 800}
                                                                    onChange={e => setFieldValue("config", { ...values.config, typingDelayMinMs: Number(e.target.value) })}
                                                                    inputProps={{ min: 200, max: 5000 }}
                                                                />
                                                            </Grid>
                                                            <Grid item xs={6}>
                                                                <TextField
                                                                    label="Delay máximo (ms)"
                                                                    type="number"
                                                                    variant="outlined"
                                                                    size="small"
                                                                    fullWidth
                                                                    value={values.config?.typingDelayMaxMs ?? 2000}
                                                                    onChange={e => setFieldValue("config", { ...values.config, typingDelayMaxMs: Number(e.target.value) })}
                                                                    inputProps={{ min: 500, max: 10000 }}
                                                                />
                                                            </Grid>
                                                        </>
                                                    )}
                                                </Grid>
                                            )}
                                        </div>

                                        {/* Capacidades de Mídia */}
                                        <div className={classes.configSection} style={{ marginTop: 24 }}>
                                            <Typography className={classes.sectionTitle}>
                                                <ImageIcon className={classes.sectionIcon} />
                                                Capacidades de Mídia
                                            </Typography>
                                            <Typography variant="body2" color="textSecondary" style={{ marginBottom: 12 }}>
                                                Configure o que este agente consegue processar e enviar como mídia.
                                            </Typography>
                                            <FormControlLabel
                                                control={<Switch checked={Boolean(values.config?.audioEnabled)} onChange={e => setFieldValue("config", { ...values.config, audioEnabled: e.target.checked })} color="primary" />}
                                                label="Entender áudios (transcrever e compreender)"
                                            />
                                            <br />
                                            <FormControlLabel
                                                control={<Switch
                                                    checked={values.config?.mediaEnabled !== false}
                                                    onChange={event => setFieldValue("config", {
                                                        ...(values.config || {}),
                                                        mediaEnabled: event.target.checked
                                                    })}
                                                    color="primary"
                                                />}
                                                label="Ler imagens e PDFs recebidos (IA global de Mídia)"
                                            />
                                            <Typography variant="caption" color="textSecondary" component="div">
                                                Imagens e PDFs de até 10 MB priorizam a cadeia de Mídia do Super Admin. Sem cadeia global, imagens usam o provedor do agente; PDFs exigem cadeia global. O processamento envia o arquivo ao provedor configurado.
                                            </Typography>
                                        </div>

                                        {/* Transbordo para humano: o que acontece quando o agente
                                            chama request_human_handoff. E-mail para o time e, se
                                            houver um canal escolhido, apresentacao pelo numero de
                                            quem assume (o vendedor, por exemplo). */}
                                        <div className={classes.configSection} style={{ marginTop: 24 }}>
                                            <Typography className={classes.sectionTitle}>
                                                <PeopleOutlineIcon className={classes.sectionIcon} />
                                                Transbordo para uma pessoa
                                            </Typography>
                                            <Typography variant="body2" color="textSecondary" style={{ marginBottom: 12 }}>
                                                Quando o agente decidir que a conversa precisa de gente (pedido de humano, negociação, irritação), ele pausa e aciona o que estiver ligado aqui.
                                            </Typography>
                                            <FormControlLabel
                                                control={<Switch checked={Boolean(values.config?.handoffNotificationEnabled)} onChange={e => setFieldValue("config", { ...values.config, handoffNotificationEnabled: e.target.checked })} color="primary" />}
                                                label="Avisar por e-mail"
                                            />
                                            {values.config?.handoffNotificationEnabled && (
                                                <TextField
                                                    label="E-mail para notificação"
                                                    type="email"
                                                    variant="outlined"
                                                    size="small"
                                                    fullWidth
                                                    style={{ marginTop: 8 }}
                                                    value={values.config?.handoffNotificationEmail || ""}
                                                    onChange={e => setFieldValue("config", { ...values.config, handoffNotificationEmail: e.target.value })}
                                                    placeholder="email@suaempresa.com"
                                                    helperText="Recebe contato, motivo, resumo da conversa e o link do atendimento."
                                                />
                                            )}

                                            <FormControl variant="outlined" size="small" fullWidth style={{ marginTop: 16 }}>
                                                <InputLabel id="handoff-channel-label">Canal que assume a conversa</InputLabel>
                                                <Select
                                                    labelId="handoff-channel-label"
                                                    label="Canal que assume a conversa"
                                                    value={String(values.config?.handoffChannelWhatsappId || "")}
                                                    onChange={e => setFieldValue("config", { ...values.config, handoffChannelWhatsappId: e.target.value })}
                                                >
                                                    <MenuItem value="">Nenhum (só pausar o agente e avisar)</MenuItem>
                                                    {whatsappOptions
                                                        .filter(connection => resolveChannelType(connection) === "whatsapp")
                                                        .map(connection => (
                                                            <MenuItem key={connection.id} value={String(connection.id)}>
                                                                {connection.name}
                                                                {String(connection.id) === String(values.channelBinding?.whatsappId) ? " (mesmo canal do agente)" : ""}
                                                                {connection.status !== "CONNECTED" ? " · desconectado" : ""}
                                                            </MenuItem>
                                                        ))}
                                                </Select>
                                                <FormHelperText>
                                                    O número do vendedor ou do comercial. O cliente recebe a apresentação abaixo por esse número e a conversa continua lá. Só conexões de WhatsApp: Instagram e Facebook não deixam uma conta abrir conversa com quem nunca falou com ela.
                                                </FormHelperText>
                                            </FormControl>

                                            {values.config?.handoffChannelWhatsappId && (
                                                <Box style={{ marginTop: 12 }}>
                                                    <TextField
                                                        label="Mensagem de apresentação enviada por esse canal"
                                                        variant="outlined"
                                                        size="small"
                                                        fullWidth
                                                        multiline
                                                        minRows={3}
                                                        value={values.config?.handoffMessage ?? DEFAULT_HANDOFF_MESSAGE}
                                                        onChange={e => setFieldValue("config", { ...values.config, handoffMessage: e.target.value })}
                                                        inputProps={{ maxLength: 1000 }}
                                                    />
                                                    <Box display="flex" flexWrap="wrap" style={{ gap: 6, marginTop: 8 }}>
                                                        {HANDOFF_VARIABLES.map(item => (
                                                            <Tooltip key={item.chave} title={item.dica}>
                                                                <Chip
                                                                    size="small"
                                                                    label={item.chave}
                                                                    onClick={() =>
                                                                        setFieldValue("config", {
                                                                            ...values.config,
                                                                            handoffMessage: `${values.config?.handoffMessage ?? DEFAULT_HANDOFF_MESSAGE} ${item.chave}`
                                                                        })
                                                                    }
                                                                />
                                                            </Tooltip>
                                                        ))}
                                                    </Box>
                                                </Box>
                                            )}
                                        </div>

                                        {/* Site / Ecommerce */}
                                        <div className={classes.configSection} style={{ marginTop: 24 }}>
                                            <Typography className={classes.sectionTitle}>
                                                <LinkIcon className={classes.sectionIcon} />
                                                Site / Ecommerce
                                            </Typography>
                                            <Typography variant="body2" color="textSecondary" style={{ marginBottom: 12 }}>
                                                Insira o link do seu site ou loja. O sistema poderá mapear produtos, categorias e páginas úteis para alimentar a base de conhecimento do agente.
                                            </Typography>
                                            <Box display="flex" gridGap={8} alignItems="center">
                                                <TextField
                                                    label="URL do site ou loja"
                                                    variant="outlined"
                                                    size="small"
                                                    fullWidth
                                                    value={values.config?.siteUrl || ""}
                                                    onChange={e => setFieldValue("config", { ...values.config, siteUrl: e.target.value })}
                                                    placeholder="https://www.seusite.com.br"
                                                />
                                                <Button
                                                    variant="contained"
                                                    color="primary"
                                                    size="small"
                                                    disabled
                                                    style={{ whiteSpace: "nowrap" }}
                                                >
                                                    Sincronizar Site
                                                </Button>
                                            </Box>
                                            <Typography variant="caption" color="textSecondary" style={{ marginTop: 6, display: "block" }}>
                                                Sincronização de e-commerce e sites — O sistema prioriza páginas de produtos, categorias e conteúdo institucional. Disponível em breve.
                                            </Typography>
                                        </div>
                                    </>
                                )}

                                {activeTab === 4 && (
                                    <div className={classes.configSection}>
                                        <Typography className={classes.sectionTitle}>
                                            <CallIcon className={classes.sectionIcon} />
                                            Configuração do agente de voz
                                        </Typography>
                                        <Typography variant="body2" color="textSecondary" paragraph>
                                            Configure esta identidade para atender chamadas SIP/VoIP e rotas de voz compatíveis. O prompt, as ações e o conhecimento podem ser compartilhados com o agente de chat.
                                        </Typography>
                                        <Paper variant="outlined" style={{ padding: 12, marginBottom: 16 }}>
                                            <FormControlLabel
                                                control={<Switch
                                                    checked={values.config?.capabilities?.voice === true}
                                                    onChange={event => setFieldValue("config", {
                                                        ...(values.config || {}),
                                                        capabilities: { ...(values.config?.capabilities || {}), voice: event.target.checked },
                                                        voiceAgent: { ...(values.config?.voiceAgent || {}), active: values.config?.voiceAgent?.active !== false }
                                                    })}
                                                    color="primary"
                                                />}
                                                label="Habilitar este agente nos canais de voz"
                                            />
                                            <Typography variant="caption" color="textSecondary" component="div">
                                                Salve o agente depois de habilitar. A publicação em números WhatsApp ou rotas SIP continua sendo feita na configuração do canal/telefonia.
                                            </Typography>
                                        </Paper>
                                        {values.config?.capabilities?.voice === true && (() => {
                                            const voiceConfig = values.config?.voiceAgent || {};
                                            const updateVoiceConfig = patch => setFieldValue("config", {
                                                ...(values.config || {}),
                                                voiceAgent: { ...voiceConfig, ...patch }
                                            });
                                            const voiceVersions = Array.isArray(voiceConfig.versions) ? voiceConfig.versions : [];
                                            const voiceProvider = voiceConfig.provider || companyAiConfig?.preferredProvider || "openai";
                                            const hasVoiceProviderKey = Boolean(companyAiConfig?.hasOwnKeys?.[voiceProvider]);
                                            return <>
                                                <Grid container spacing={2}>
                                                    <Grid item xs={12} md={6}>
                                                        <FormControl fullWidth variant="outlined" margin="dense">
                                                            <InputLabel id="voice-prompt-mode">Prompt de voz</InputLabel>
                                                            <Select labelId="voice-prompt-mode" label="Prompt de voz" value={voiceConfig.promptMode || "shared"} onChange={event => updateVoiceConfig({ promptMode: event.target.value })}>
                                                                <MenuItem value="shared">Usar o prompt principal do agente</MenuItem>
                                                                <MenuItem value="custom">Usar instruções próprias para voz</MenuItem>
                                                            </Select>
                                                        </FormControl>
                                                        {voiceConfig.promptMode === "custom" && <>
                                                            <TextField required label="Prompt específico para voz" variant="outlined" margin="dense" fullWidth multiline rows={16} value={voiceConfig.prompt || ""} onChange={event => updateVoiceConfig({ prompt: event.target.value, restoreFromVersion: undefined })} inputProps={{ maxLength: 50000 }} InputProps={{ style: { minHeight: 260 } }} helperText="Defina instruções próprias para chamadas. Não inclua instruções para revelar chamadas internas de ferramentas ao cliente."/>
                                                            <TextField label="Nota da alteração (opcional)" value={voiceVersionNote} onChange={event => setVoiceVersionNote(event.target.value)} variant="outlined" margin="dense" fullWidth helperText="Cada salvamento com texto alterado cria uma nova versão do prompt de voz."/>
                                                        </>}
                                                    </Grid>
                                                    <Grid item xs={12} md={voiceConfig.promptMode === "custom" ? 3 : 6}>
                                                        <Paper variant="outlined" style={{ padding: 12, maxHeight: 420, overflowY: "auto" }}>
                                                            <Typography style={{ fontWeight: 700, fontSize: "0.9rem", marginBottom: 8 }}>Ferramentas</Typography>
                                                            <TextField select fullWidth variant="outlined" size="small" label="Permissões" value={values.config?.toolPermissionMode || "legacy"}
                                                                onChange={event => setFieldValue("config", { ...(values.config || {}), toolPermissionMode: event.target.value })}>
                                                                {!values.config?.toolPermissionMode && <MenuItem value="legacy" disabled>Legado — revise</MenuItem>}
                                                                <MenuItem value="explicit">Escolher ferramentas</MenuItem>
                                                                <MenuItem value="inherit">Herdar da empresa</MenuItem>
                                                            </TextField>
                                                            <Typography variant="caption" color="textSecondary" component="div" style={{ marginTop: 8 }}>
                                                                {values.config?.toolPermissionMode === "inherit" ? "A seleção é definida pela empresa." : !values.config?.toolPermissionMode ? "Revise as permissões legadas antes de alterar." : "A seleção autoriza as ferramentas no servidor. O texto manual permanece intacto."}
                                                            </Typography>
                                                            <Typography variant="caption" color="textSecondary" component="div" style={{ marginTop: 8 }}>
                                                                Vale para chamadas também: a IA só age por voz nas ferramentas autorizadas abaixo. Ajuste aqui salva junto com o agente.
                                                            </Typography>
                                                            {values.config?.toolPermissionMode !== "inherit" && filteredTools.map(tool => <Box key={tool.value} display="flex" alignItems="center" justifyContent="space-between" style={{ borderBottom: "1px solid #e2e8f0" }}>
                                                                <Box><Typography variant="body2">{tool.title}{DEFAULT_SENSITIVE_TOOLS.includes(tool.value) ? " · sensível" : ""}</Typography><Typography variant="caption" color="textSecondary">{tool.description}</Typography>{values.toolsEnabled?.includes(tool.value) && <Typography variant="caption" component="div">{TOOL_INSTRUCTIONS[tool.value] || "A ação deve ser usada somente quando autorizada e apropriada ao contexto."}</Typography>}</Box>
                                                                <Switch size="small" color="primary" inputProps={{ "aria-label": tool.title }} checked={Boolean(values.toolsEnabled?.includes(tool.value))} onChange={(_, enabled) => {
                                                                    setFieldValue("config", { ...(values.config || {}), toolPermissionMode: "explicit" });
                                                                    const current = values.toolsEnabled || [];
                                                                    setFieldValue("toolsEnabled", enabled ? [...current, tool.value] : current.filter(name => name !== tool.value));
                                                                }} />
                                                            </Box>)}
                                                        </Paper>
                                                    </Grid>
                                                    <Grid item xs={12} md={3}>
                                                        {voiceConfig.promptMode === "custom" && (
                                                        <Paper variant="outlined" style={{ padding: 12, maxHeight: 420, overflowY: "auto" }}>
                                                            <Typography style={{ fontWeight: 700, fontSize: "0.9rem", marginBottom: 4 }}>
                                                                Versões do Prompt de voz
                                                            </Typography>
                                                            <Typography variant="body2" color="textSecondary" style={{ marginBottom: 8 }}>
                                                                Restaure uma versão anterior e salve o agente para aplicar o texto.
                                                            </Typography>
                                                            {voiceVersions.length === 0 && (
                                                                <Typography variant="body2" color="textSecondary">
                                                                    Nenhuma versão registrada ainda — salve o agente para criar a primeira.
                                                                </Typography>
                                                            )}
                                                            {voiceVersions.map((version, idx) => (
                                                                <Paper
                                                                    key={version.version || idx}
                                                                    variant="outlined"
                                                                    style={{
                                                                        padding: 8,
                                                                        marginBottom: 8,
                                                                        borderColor: idx === 0 ? "var(--color-primary, #22a45d)" : undefined
                                                                    }}
                                                                >
                                                                    <Typography style={{ fontWeight: 600, fontSize: "0.8rem" }}>
                                                                        Versão {version.version}{idx === 0 ? " (ativa)" : ""}
                                                                    </Typography>
                                                                    <Typography variant="caption" color="textSecondary" component="div">
                                                                        {version.createdAt ? new Date(version.createdAt).toLocaleString("pt-BR") : ""}
                                                                        {version.changeNote ? ` — ${version.changeNote}` : ""}
                                                                    </Typography>
                                                                    <Typography
                                                                        variant="caption"
                                                                        component="div"
                                                                        style={{
                                                                            color: "#64748b",
                                                                            whiteSpace: "nowrap",
                                                                            overflow: "hidden",
                                                                            textOverflow: "ellipsis"
                                                                        }}
                                                                    >
                                                                        {String(version.content || "").slice(0, 90)}
                                                                    </Typography>
                                                                    {idx > 0 && (
                                                                        <Button
                                                                            size="small"
                                                                            variant="outlined"
                                                                            onClick={() => updateVoiceConfig({ promptMode: "custom", prompt: String(version.content || ""), restoreFromVersion: version.version })}
                                                                            style={{ marginTop: 4, textTransform: "none" }}
                                                                        >
                                                                            Restaurar
                                                                        </Button>
                                                                    )}
                                                                </Paper>
                                                            ))}
                                                        </Paper>
                                                        )}
                                                    </Grid>
                                                </Grid>
                                                <Grid container spacing={2}>
                                                    <Grid item xs={12} md={6}>
                                                        <TextField label="Identidade/voz TTS (opcional)" variant="outlined" margin="dense" fullWidth value={selectedVoice === "texto" ? "" : selectedVoice} onChange={event => setSelectedVoice(event.target.value)} helperText="Vazio usa a voz padrão definida pelo provedor global de áudio." inputProps={{ maxLength: 120 }}/>
                                                    </Grid>
                                                    <Grid item xs={12} md={6}>
                                                        <TextField label="Mensagem inicial da chamada" variant="outlined" margin="dense" fullWidth value={voiceConfig.welcome || ""} onChange={event => updateVoiceConfig({ welcome: event.target.value })} inputProps={{ maxLength: 1000 }}/>
                                                    </Grid>
                                                    <Grid item xs={12} md={6}>
                                                        <FormControl fullWidth variant="outlined" margin="dense">
                                                            <InputLabel id="voice-knowledge-mode">Base de conhecimento</InputLabel>
                                                            <Select labelId="voice-knowledge-mode" label="Base de conhecimento" value={voiceConfig.knowledgeSourceMode || values.knowledgeSourceMode || "private"} onChange={event => updateVoiceConfig({ knowledgeSourceMode: event.target.value })}>
                                                                <MenuItem value="company">Base geral da empresa</MenuItem><MenuItem value="private">Base do agente</MenuItem>
                                                            </Select>
                                                        </FormControl>
                                                    </Grid>
                                                    <Grid item xs={12} md={6}>
                                                        <FormControl fullWidth variant="outlined" margin="dense">
                                                            <InputLabel id="voice-ai-usage">Uso da IA de voz</InputLabel>
                                                            <Select labelId="voice-ai-usage" label="Uso da IA de voz" value={voiceConfig.aiUsageMode || "company_default"} onChange={event => updateVoiceConfig({ aiUsageMode: event.target.value, ...(event.target.value === "own" ? { provider: voiceProvider } : {}) })}>
                                                                <MenuItem value="company_default">Herdar provedor da empresa</MenuItem><MenuItem value="system">Usar provedor e créditos do sistema</MenuItem><MenuItem value="own">Usar chave própria já cadastrada</MenuItem>
                                                            </Select>
                                                        </FormControl>
                                                    </Grid>
                                                    {voiceConfig.aiUsageMode === "own" && <>
                                                        <Grid item xs={12} md={3}>
                                                            <FormControl fullWidth variant="outlined" margin="dense">
                                                                <InputLabel id="voice-ai-provider">Provedor de IA de voz</InputLabel>
                                                                <Select labelId="voice-ai-provider" label="Provedor de IA de voz" value={voiceProvider} onChange={event => updateVoiceConfig({ provider: event.target.value, model: "" })}>
                                                                    {["openai", "gemini", "openrouter", "groq", "claude", "nvidia", "qwen"].map(provider => <MenuItem key={provider} value={provider}>{provider}</MenuItem>)}
                                                                </Select>
                                                            </FormControl>
                                                        </Grid>
                                                        <Grid item xs={12} md={3}>
                                                            <TextField label="Modelo" variant="outlined" margin="dense" fullWidth value={voiceConfig.model || ""} onChange={event => updateVoiceConfig({ model: event.target.value })} inputProps={{ maxLength: 160 }}/>
                                                            <Typography variant="caption" color={hasVoiceProviderKey ? "textSecondary" : "error"}>{hasVoiceProviderKey ? "Chave deste provedor cadastrada nas configurações da empresa." : "Cadastre a chave deste provedor em Configuração de IA antes de ativar."}</Typography>
                                                        </Grid>
                                                    </>}
                                                </Grid>
                                            </>;
                                        })()}
                                    </div>
                                )}

                                {activeTab === 5 && (
                                    <>
                                        <Paper elevation={0} style={{ padding: 16, marginBottom: 12, border: "1px solid #dbe3ef", borderRadius: 10 }}>
                                            <Typography variant="subtitle2" style={{ fontWeight: 700, marginBottom: 8 }}>
                                                Fonte de conhecimento deste agente
                                            </Typography>
                                            <Box display="flex" flexWrap="wrap" gridGap={8}>
                                                <Button size="small" variant={values.knowledgeSourceMode === "company" ? "contained" : "outlined"} color="primary" onClick={() => setFieldValue("knowledgeSourceMode", "company")}>
                                                    Base geral da empresa
                                                </Button>
                                                <Button size="small" variant={values.knowledgeSourceMode !== "company" ? "contained" : "outlined"} color="primary" onClick={() => setFieldValue("knowledgeSourceMode", "private")}>
                                                    Base própria do agente
                                                </Button>
                                            </Box>
                                            <Typography variant="caption" color="textSecondary" style={{ display: "block", marginTop: 8 }}>
                                                {values.knowledgeSourceMode === "company"
                                                    ? "O agente consulta o perfil e as fontes gerais ativas da empresa. Acesse a aba Base de conhecimento geral para gerenciá-las."
                                                    : "Este agente mantém seus arquivos e links próprios. Agentes existentes continuam neste modo até você alterar a opção."}
                                            </Typography>
                                        </Paper>
                                        {values.knowledgeSourceMode === "company" ? (
                                            <Paper elevation={0} style={{ padding: 18, border: "1px solid #dbe3ef", borderRadius: 10 }}>
                                                <Typography variant="body2">Fontes compartilhadas ativas e perfil da empresa serão adicionados ao contexto do agente durante as respostas e no teste.</Typography>
                                            </Paper>
                                        ) : (
                                        <div className={classes.configSection}>
                                            <Typography className={classes.sectionTitle}>
                                                <LibraryBooksIcon className={classes.sectionIcon} />
                                                Base de conhecimento
                                            </Typography>
                                            <Typography variant="body2" color="textSecondary" style={{ marginBottom: 16 }}>
                                                Envie PDFs, imagens ou cadastre links para fornecer contexto adicional à IA. Esses materiais serão usados para enriquecer as respostas do agente.
                                            </Typography>

                                            <Grid container spacing={2}>
                                                <Grid item xs={12} md={6}>
                                                    <div className={classes.knowledgeContainer}>
                                                        <div className={classes.knowledgeHeader}>
                                                            <Box display="flex" alignItems="center" gap={8}>
                                                                <ImageIcon color="primary" />
                                                                <Typography variant="subtitle2">Adicionar imagem</Typography>
                                                            </Box>
                                                        </div>
                                                        <Button
                                                            variant="outlined"
                                                            fullWidth
                                                            startIcon={<ImageIcon />}
                                                            className={classes.uploadButton}
                                                            disabled={knowledgeUploading}
                                                            onClick={() => imageInputRef.current?.click()}
                                                        >
                                                            {knowledgeUploading ? "Enviando..." : "Selecionar imagem"}
                                                        </Button>
                                                        <input
                                                            ref={imageInputRef}
                                                            type="file"
                                                            accept="image/*"
                                                            className={classes.fileInput}
                                                            onChange={event => {
                                                                const file = event.target.files?.[0];
                                                                if (file) {
                                                                    handleKnowledgeFileAdd(file, "image", values, setFieldValue);
                                                                }
                                                                event.target.value = null;
                                                            }}
                                                        />
                                                    </div>
                                                </Grid>

                                                <Grid item xs={12} md={6}>
                                                    <div className={classes.knowledgeContainer}>
                                                        <div className={classes.knowledgeHeader}>
                                                            <Box display="flex" alignItems="center" gap={8}>
                                                                <LibraryBooksIcon color="secondary" />
                                                                <Typography variant="subtitle2">Adicionar PDF</Typography>
                                                            </Box>
                                                        </div>
                                                        <Button
                                                            variant="outlined"
                                                            fullWidth
                                                            startIcon={<LibraryBooksIcon />}
                                                            className={classes.uploadButton}
                                                            disabled={knowledgeUploading}
                                                            onClick={() => pdfInputRef.current?.click()}
                                                        >
                                                            {knowledgeUploading ? "Enviando..." : "Selecionar PDF"}
                                                        </Button>
                                                        <input
                                                            ref={pdfInputRef}
                                                            type="file"
                                                            accept="application/pdf,.pdf"
                                                            className={classes.fileInput}
                                                            onChange={event => {
                                                                const file = event.target.files?.[0];
                                                                if (file) {
                                                                    handleKnowledgeFileAdd(file, "pdf", values, setFieldValue);
                                                                }
                                                                event.target.value = null;
                                                            }}
                                                        />
                                                    </div>
                                                </Grid>

                                                <Grid item xs={12}>
                                                    <div className={classes.knowledgeContainer}>
                                                        <div className={classes.knowledgeHeader}>
                                                            <Box display="flex" alignItems="center" gap={8}>
                                                                <LinkIcon color="action" />
                                                                <Typography variant="subtitle2">Adicionar link</Typography>
                                                            </Box>
                                                        </div>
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
                                                    </div>
                                                </Grid>
                                            </Grid>

                                            {/* Agente novo ja nasce com os dados da empresa aqui. Este
                                                botao e para o agente ANTIGO, criado antes de o perfil
                                                existir: incluir sozinho na base dele mudaria o que ele
                                                responde sem ninguem pedir. */}
                                            {companyKnowledgeItem &&
                                                !(values.knowledgeBase || []).some(item => item?.id === companyKnowledgeItem.id) && (
                                                    <Box mt={2}>
                                                        <Button
                                                            variant="outlined"
                                                            color="primary"
                                                            startIcon={<LibraryBooksIcon />}
                                                            onClick={() =>
                                                                setFieldValue("knowledgeBase", [
                                                                    companyKnowledgeItem,
                                                                    ...(values.knowledgeBase || [])
                                                                ])
                                                            }
                                                        >
                                                            Incluir os dados da empresa
                                                        </Button>
                                                        <Typography variant="caption" color="textSecondary" style={{ display: "block", marginTop: 6 }}>
                                                            Nome, ramo, produtos, horario e site cadastrados em
                                                            Configuracoes &gt; Perfil da empresa.
                                                        </Typography>
                                                    </Box>
                                                )}

                                            <Box mt={2}>
                                                <Typography variant="subtitle2" gutterBottom>
                                                    Recursos adicionados
                                                </Typography>
                                                <div className={classes.knowledgeList}>
                                                    {(values.knowledgeBase || []).length === 0 && (
                                                        <div className={classes.knowledgeEmpty}>
                                                            <Typography variant="body2">
                                                                Nenhum conteúdo cadastrado ainda. Adicione arquivos ou links para disponibilizar conhecimento à IA.
                                                            </Typography>
                                                        </div>
                                                    )}

                                                    {(values.knowledgeBase || []).map((item, index) => {
                                                        const type = inferKnowledgeType(item);
                                                        const url = resolveKnowledgeUrl(item);

                                                        const Icon = type === "image" ? ImageIcon : type === "text" ? LibraryBooksIcon : LinkIcon;

                                                        return (
                                                            <div key={item.id || `${type}-${index}`} className={classes.knowledgeCard}>
                                                                <div className={classes.knowledgeThumb}>
                                                                    {type === "image" && url ? (
                                                                        <img src={url} alt={item.title} />
                                                                    ) : (
                                                                        <Icon color={type === "pdf" ? "secondary" : "primary"} />
                                                                    )}
                                                                </div>

                                                                <div style={{ flex: 1, marginLeft: 12 }} className={classes.knowledgeMeta}>
                                                                    <Typography variant="subtitle2" noWrap>
                                                                        {item.title || (type === "link" ? "Link salvo" : "Imagem")}
                                                                    </Typography>
                                                                    <Typography variant="caption" color="textSecondary" noWrap>
                                                                        {/* Texto nao tem URL: mostrar "Sem URL" num item que
                                                                            esta completo faria parecer cadastro quebrado. */}
                                                                        {type === "text"
                                                                            ? (item.content || "").split("\n").filter(Boolean).join(" · ")
                                                                            : item.url || item.path || "Sem URL"}
                                                                    </Typography>
                                                                    <Chip
                                                                        label={
                                                                            type === "image" ? "Imagem" : type === "pdf" ? "PDF" : type === "text" ? "Dados da empresa" : "Link"
                                                                        }
                                                                        size="small"
                                                                        style={{ marginTop: 4, width: "fit-content" }}
                                                                    />
                                                                </div>

                                                                <div className={classes.knowledgeActions}>
                                                                    {url && (
                                                                        <Box display="flex" gap={4}>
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
                                                                        </Box>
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
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </Box>
                                        </div>
                                        )}
                                    </>
                                )}

                                {activeTab === 6 && (
                                    <div className={classes.configSection}>
                                        <Typography className={classes.sectionTitle}>
                                            <AutoAwesomeIcon className={classes.sectionIcon} />
                                            Habilidades e subagentes deste agente
                                        </Typography>
                                        <Typography variant="body2" color="textSecondary" paragraph>
                                            O orquestrador chama subagentes especialistas (agendamento, mídia/catálogo, personalizados) quando o assunto é deles. Idioma e anti-alucinação revisam cada resposta antes do envio. Salve o agente para aplicar.
                                        </Typography>
                                        <AiOrchestrationTab
                                            scope="agent"
                                            value={values.config?.orchestration || {}}
                                            onChange={next => setFieldValue("config", { ...(values.config || {}), orchestration: next })}
                                        />
                                    </div>
                                )}

                                {activeTab === 7 && (
                                    <div className={classes.testChatGrid}>
                                        <div className={classes.testInfoPanel}>
                                            <Typography className={classes.sectionTitle}>
                                                <ChatIcon className={classes.sectionIcon} />
                                                Teste do agente
                                            </Typography>
                                            <Typography variant="body2" color="textSecondary" paragraph>
                                                Modo teste: nenhuma mensagem sera enviada a clientes e nenhum ticket sera criado.
                                            </Typography>
                                            <Typography variant="body2" color="textSecondary" paragraph>
                                                O teste usa o prompt atual do formulario, incluindo template, ferramentas e configuracao de IA.
                                            </Typography>
                                            <Typography variant="caption" color="textSecondary" style={{ display: "block", marginBottom: 12 }}>
                                                No modo sistema, cada solicitação reserva um crédito. Anexos também consomem um crédito com chave própria, pois usam a IA global de mídia. Falhas do provedor também ficam registradas; consulte o consumo antes de repetir.
                                            </Typography>
                                            <div className={classes.inlineMeta}>
                                                <Chip label="Sem canal real" size="small" />
                                                <Chip label="Ferramentas sensiveis simuladas" size="small" />
                                                <Chip label={values.aiUsageMode === "own" ? "API key propria" : "Creditos do sistema"} size="small" color="primary" />
                                            </div>
                                            <Box mt={2}>
                                                <Button variant="outlined" color="primary" disabled={!promptId} onClick={() => setVoiceTestOpen(true)}>
                                                    Testar voz do agente salvo
                                                </Button>
                                                <Typography variant="caption" color="textSecondary" component="div" style={{ marginTop: 4 }}>
                                                    O teste usa a configuração salva e o reconhecimento de fala do navegador. É possível testar sem habilitar o agente nos canais de voz; ative essa opção separadamente para usá-lo em chamadas.
                                                </Typography>
                                                {promptId && <AgentVoiceTest agentId={promptId} open={voiceTestOpen && (asPage || open)} onClose={() => setVoiceTestOpen(false)} />}
                                            </Box>
                                            <Box mt={2}>
                                                <Button
                                                    variant="outlined"
                                                    startIcon={<DeleteOutlineIcon />}
                                                    onClick={() => { setTestMessages([]); setTestAttachment(null); }}
                                                    disabled={testLoading || testMessages.length === 0}
                                                >
                                                    Limpar conversa
                                                </Button>
                                            </Box>
                                        </div>

                                        <div className={classes.testPhone}>
                                            <div className={classes.testPhoneHeader}>
                                                <Box display="flex" alignItems="center" minWidth={0}>
                                                    <div className={classes.testAvatar}>
                                                        <SmartToyIcon fontSize="small" />
                                                    </div>
                                                    <Box minWidth={0}>
                                                        <Typography variant="subtitle2" noWrap style={{ fontWeight: 700 }}>
                                                            {values.agentName || values.name || "Agente IA"}
                                                        </Typography>
                                                        <Typography variant="caption" style={{ color: "#d1fae5" }}>
                                                            Modo teste
                                                        </Typography>
                                                    </Box>
                                                </Box>
                                                <Tooltip title="Limpar conversa">
                                                    <IconButton size="small" onClick={() => setTestMessages([])} style={{ color: "#fff" }}>
                                                        <DeleteOutlineIcon fontSize="small" />
                                                    </IconButton>
                                                </Tooltip>
                                            </div>

                                            <div className={classes.testMessages}>
                                                {testMessages.length === 0 ? (
                                                    <div className={classes.testEmpty}>
                                                        Envie a primeira mensagem
                                                    </div>
                                                ) : (
                                                    testMessages.map(item => (
                                                        <div
                                                            key={item.id}
                                                            className={classes.testBubbleRow}
                                                        >
                                                            <div
                                                                className={`${classes.testBubble} ${
                                                                    item.role === "user"
                                                                        ? classes.testBubbleUser
                                                                        : classes.testBubbleAssistant
                                                                }`}
                                                            >
                                                                {item.content}
                                                                {item.toolCoverage && (
                                                                    <details style={{ marginTop: 10 }}>
                                                                        <summary>{item.toolCoverage.routedToSubagent ? "Ferramentas neste turno de subagente" : `Ferramentas disponíveis neste teste (${item.toolCoverage.included?.length || 0})`}</summary>
                                                                        {item.toolCoverage.routedToSubagent ? <Typography variant="caption" component="div">Um subagente assumiu este turno; a lista de ferramentas do agente principal não foi enviada a ele.</Typography> : <Typography variant="caption" component="div">Incluídas: {item.toolCoverage.included?.join(", ") || "nenhuma"}.</Typography>}
                                                                        {item.toolCoverage.omittedByLimit?.length > 0 && <Typography variant="caption" component="div">Fora do limite de 30: {item.toolCoverage.omittedByLimit.join(", ")}.</Typography>}
                                                                        {item.toolCoverage.unavailable?.length > 0 && <Typography variant="caption" component="div">Indisponíveis para este provedor ou desconhecidas: {item.toolCoverage.unavailable.join(", ")}.</Typography>}
                                                                        <Typography variant="caption" component="div">O teste só propõe ações; elas não são executadas.</Typography>
                                                                    </details>
                                                                )}
                                                                {item.toolProposals?.length > 0 && (
                                                                    <div style={{ marginTop: 10, borderTop: "1px solid rgba(100,116,139,.25)", paddingTop: 8 }}>
                                                                        <Typography variant="caption" style={{ display: "block", fontWeight: 700, color: "#9a6700" }}>
                                                                            Ações propostas — não executadas no teste
                                                                        </Typography>
                                                                        {item.toolProposals.map((proposal, index) => (
                                                                            <div key={`${proposal.name}-${index}`} style={{ marginTop: 6 }}>
                                                                                <Typography variant="caption" style={{ display: "block", fontWeight: 600 }}>
                                                                                    {proposal.name} · não executada
                                                                                </Typography>
                                                                                {Object.keys(proposal.args || {}).length > 0 && (
                                                                                    <Typography component="pre" variant="caption" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: "2px 0 0", fontFamily: "monospace" }}>
                                                                                        {JSON.stringify(proposal.args, null, 2)}
                                                                                    </Typography>
                                                                                )}
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    ))
                                                )}
                                                {testLoading && (
                                                    <div className={classes.testBubbleRow}>
                                                        <div className={`${classes.testBubble} ${classes.testBubbleAssistant}`}>
                                                            Digitando...
                                                        </div>
                                                    </div>
                                                )}
                                            </div>

                                            <div className={classes.testComposer}>
                                                <input
                                                    ref={testAttachmentInputRef}
                                                    type="file"
                                                    accept="application/pdf,image/png,image/jpeg,image/webp,audio/webm,audio/ogg,audio/wav,audio/mp4,audio/mpeg"
                                                    hidden
                                                    onChange={event => {
                                                        const file = event.target.files?.[0];
                                                        if (!file) return;
                                                        if (file.size > 5 * 1024 * 1024) {
                                                            toast.error("O anexo deve ter até 5 MB.");
                                                            event.target.value = "";
                                                            return;
                                                        }
                                                        setTestAttachment(file);
                                                        event.target.value = "";
                                                    }}
                                                />
                                                <Tooltip title="Anexar PDF, imagem ou áudio para este teste">
                                                    <span>
                                                        <IconButton size="small" onClick={() => testAttachmentInputRef.current?.click()} disabled={testLoading || recordingTest} aria-label="Anexar PDF, imagem ou áudio">
                                                            <AttachFileIcon />
                                                        </IconButton>
                                                    </span>
                                                </Tooltip>
                                                <Tooltip title={recordingTest ? "Parar gravação" : "Gravar áudio (até 60 segundos)"}>
                                                    <span><IconButton size="small" disabled={testLoading} aria-label={recordingTest ? "Parar gravação" : "Gravar áudio"} onClick={() => recordingTest ? recorderRef.current?.stop() : startTestRecording()}>{recordingTest ? <StopIcon /> : <MicIcon />}</IconButton></span>
                                                </Tooltip>
                                                {testAttachment && <Chip size="small" label={testAttachment.name} onDelete={() => setTestAttachment(null)} />}
                                                <TextField
                                                    value={testInput}
                                                    onChange={event => setTestInput(event.target.value)}
                                                    onKeyDown={event => {
                                                        if (event.key === "Enter" && !event.shiftKey) {
                                                            event.preventDefault();
                                                            handleSendTestMessage(values);
                                                        }
                                                    }}
                                                    placeholder="Digite sua mensagem..."
                                                    variant="outlined"
                                                    size="small"
                                                    fullWidth
                                                    multiline
                                                    rowsMax={3}
                                                    disabled={testLoading}
                                                    InputProps={{
                                                        style: {
                                                            backgroundColor: "#fff",
                                                            borderRadius: 8
                                                        }
                                                    }}
                                                />
                                                <IconButton
                                                    color="primary"
                                                    onClick={() => handleSendTestMessage(values)}
                                                    disabled={testLoading || recordingTest || (!testInput.trim() && !testAttachment)}
                                                    style={{ backgroundColor: "#22c55e", color: "#fff" }}
                                                >
                                                    {testLoading ? <CircularProgress size={20} /> : <SendIcon />}
                                                </IconButton>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* A aba "Instruções" foi removida. Ela guardava onze blocos de
                                    texto em config.instructionBlocks que NENHUM ponto do backend
                                    lia: o gestor escrevia regra de fechamento, de agendamento e de
                                    transbordo, salvava, e o agente seguia sem ver nada daquilo. Uma
                                    tela que aceita trabalho e o joga fora é pior que a ausência
                                    dela. O lugar dessas regras é o prompt, que o agente lê de
                                    verdade. */}

                                <DialogActions className={classes.dialogActions}>
                                    <Button
                                        startIcon={<CancelIcon />}
                                        onClick={handleClose}
                                        className={classes.cancelButton}
                                        disabled={isSubmitting}
                                        variant="contained"
                                    >
                                        {i18n.t("promptModal.buttons.cancel")}
                                    </Button>

                                    <Button
                                        startIcon={<SaveIcon />}
                                        type="button"
                                        onClick={submitForm}
                                        className={classes.saveButton}
                                        disabled={isSubmitting}
                                        variant="contained"
                                    >
                                        Salvar agente
                                        {isSubmitting && (
                                            <CircularProgress
                                                size={24}
                                                style={{ color: green[500], marginLeft: 15 }}
                                            />
                                        )}
                                    </Button>
                                </DialogActions>
                            </Form>
                        )}
                    </Formik>
                </DialogContent>
            </EditorShell>
        </div>
    );
};

export default PromptModal;
