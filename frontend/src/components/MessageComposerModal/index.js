import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  TextField,
  Tooltip,
  Typography,
  makeStyles,
  useMediaQuery,
  useTheme,
} from "@material-ui/core";
import FormatBoldIcon from "@mui/icons-material/FormatBold";
import FormatItalicIcon from "@mui/icons-material/FormatItalic";
import StrikethroughSIcon from "@mui/icons-material/StrikethroughS";
import CodeIcon from "@mui/icons-material/Code";
import EmojiEmotionsOutlinedIcon from "@mui/icons-material/EmojiEmotionsOutlined";
import AutoFixHighIcon from "@mui/icons-material/AutoFixHigh";
import UndoIcon from "@mui/icons-material/Undo";
import CloseFullscreenIcon from "@mui/icons-material/CloseFullscreen";
import SendIcon from "@mui/icons-material/Send";
import CloseIcon from "@mui/icons-material/Close";
import Picker from "@emoji-mart/react";
import { toast } from "react-toastify";

import api from "../../services/api";
import loadEmojiData from "../../utils/loadEmojiData";

// Limite aceito pelo backend em POST /tickets/:id/copilot (campo draft).
const AI_REWRITE_MAX_CHARS = 4000;

const REWRITE_PRESETS = [
  { key: "improve", label: "Corrigir e melhorar", instruction: "Corrija erros de portugues e melhore a clareza mantendo o sentido e o tom." },
  { key: "formal", label: "Deixar mais formal", instruction: "Reescreva em tom mais formal e profissional, mantendo o sentido." },
  { key: "friendly", label: "Deixar mais amigável", instruction: "Reescreva em tom mais amigavel, humano e acolhedor, mantendo o sentido." },
  { key: "short", label: "Deixar mais curto e direto", instruction: "Reescreva de forma mais curta e direta, mantendo apenas o essencial." },
  { key: "sales", label: "Deixar mais persuasivo", instruction: "Reescreva de forma mais persuasiva para vendas, sem exagerar nem inventar dados, mantendo o sentido." },
  { key: "whatsapp", label: "Organizar para WhatsApp", instruction: "Organize o texto para leitura no WhatsApp: paragrafos curtos, use *negrito* nos pontos principais e emojis com moderacao. Mantenha o sentido." },
];

const useStyles = makeStyles((theme) => ({
  title: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: theme.spacing(1),
  },
  titleText: {
    fontWeight: 600,
  },
  toolbar: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing(0.5),
    marginBottom: theme.spacing(1),
    position: "relative",
  },
  toolbarSpacer: {
    flex: 1,
  },
  toolButton: {
    padding: 6,
  },
  activeTool: {
    color: theme.palette.primary.main,
  },
  emojiBox: {
    position: "absolute",
    zIndex: 5,
    top: 44,
    left: 0,
    boxShadow: theme.shadows[8],
    borderRadius: 8,
    overflow: "hidden",
  },
  editor: {
    "& textarea": {
      fontSize: 15,
      lineHeight: 1.5,
    },
  },
  footerInfo: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing(1),
    marginTop: theme.spacing(1),
  },
  hint: {
    color: theme.palette.text.secondary,
    fontSize: 12,
  },
  aiRow: {
    display: "flex",
    alignItems: "center",
    gap: theme.spacing(1),
    flexWrap: "wrap",
    marginBottom: theme.spacing(1),
  },
  aiInstruction: {
    flex: 1,
    minWidth: 220,
  },
  actions: {
    padding: theme.spacing(1.5, 3),
    gap: theme.spacing(1),
  },
}));

const wrapSelection = (text, start, end, marker) => {
  const selected = text.slice(start, end);
  const before = text.slice(0, start);
  const after = text.slice(end);

  // Remove os marcadores quando o trecho selecionado já os tem (toggle).
  if (
    selected.length >= marker.length * 2 &&
    selected.startsWith(marker) &&
    selected.endsWith(marker)
  ) {
    const inner = selected.slice(marker.length, selected.length - marker.length);
    return {
      text: `${before}${inner}${after}`,
      selectionStart: start,
      selectionEnd: start + inner.length,
    };
  }

  return {
    text: `${before}${marker}${selected}${marker}${after}`,
    selectionStart: start + marker.length,
    selectionEnd: start + marker.length + selected.length,
  };
};

const MessageComposerModal = ({
  open,
  initialText = "",
  ticketId,
  disabled = false,
  isEditing = false,
  onMinimize,
  onSend,
}) => {
  const classes = useStyles();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const textareaRef = useRef(null);
  const pendingSelection = useRef(null);

  const [text, setText] = useState(initialText || "");
  const [undoText, setUndoText] = useState(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [emojiData, setEmojiData] = useState(null);
  const [aiMenuAnchor, setAiMenuAnchor] = useState(null);
  const [aiInstruction, setAiInstruction] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [creditInfo, setCreditInfo] = useState(null);

  useEffect(() => {
    if (open) {
      setText(initialText || "");
      setUndoText(null);
      setShowEmoji(false);
      setAiMenuAnchor(null);
      setAiInstruction("");
    }
  }, [open, initialText]);

  useEffect(() => {
    if (!showEmoji || emojiData) return;
    let mounted = true;
    loadEmojiData()
      .then((dataset) => mounted && setEmojiData(dataset))
      .catch(() => mounted && setEmojiData(null));
    return () => {
      mounted = false;
    };
  }, [showEmoji, emojiData]);

  // Restaura a seleção depois que o React aplica o novo texto.
  useEffect(() => {
    if (!pendingSelection.current || !textareaRef.current) return;
    const { selectionStart, selectionEnd } = pendingSelection.current;
    pendingSelection.current = null;
    const el = textareaRef.current;
    el.focus();
    try {
      el.setSelectionRange(selectionStart, selectionEnd);
    } catch (err) {
      // Alguns navegadores móveis não permitem ajustar a seleção.
    }
  }, [text]);

  const applyFormat = useCallback(
    (marker) => {
      const el = textareaRef.current;
      const start = el ? el.selectionStart : text.length;
      const end = el ? el.selectionEnd : text.length;
      const result = wrapSelection(text, start, end, marker);
      pendingSelection.current = {
        selectionStart: result.selectionStart,
        selectionEnd: result.selectionEnd,
      };
      setText(result.text);
    },
    [text]
  );

  const insertAtCursor = useCallback(
    (snippet) => {
      const el = textareaRef.current;
      const start = el ? el.selectionStart : text.length;
      const end = el ? el.selectionEnd : text.length;
      const next = `${text.slice(0, start)}${snippet}${text.slice(end)}`;
      pendingSelection.current = {
        selectionStart: start + snippet.length,
        selectionEnd: start + snippet.length,
      };
      setText(next);
    },
    [text]
  );

  const handleAddEmoji = (emoji) => {
    insertAtCursor(emoji.native);
  };

  const handleRewrite = async (instruction) => {
    setAiMenuAnchor(null);
    const draft = text.trim();
    if (!draft) {
      toast.warn("Digite um texto antes de reescrever com IA.");
      return;
    }
    if (draft.length > AI_REWRITE_MAX_CHARS) {
      toast.warn(`A reescrita com IA aceita textos de até ${AI_REWRITE_MAX_CHARS} caracteres.`);
      return;
    }
    if (!ticketId) {
      toast.error("Não foi possível identificar o atendimento para a IA.");
      return;
    }

    setAiLoading(true);
    try {
      const { data } = await api.post(`/tickets/${ticketId}/copilot`, {
        action: "rewrite",
        draft,
        message: instruction || "",
      });
      const result = (data?.result || "").trim();
      if (!result) {
        toast.error("A IA não retornou um texto reescrito.");
        return;
      }
      setUndoText(text);
      setText(result);
      pendingSelection.current = {
        selectionStart: result.length,
        selectionEnd: result.length,
      };
      if (data?.creditInfo) setCreditInfo(data.creditInfo);
      toast.success("Texto reescrito. Revise antes de enviar.");
    } catch (err) {
      const errData = err?.response?.data || {};
      if (errData?.creditInfo) setCreditInfo(errData.creditInfo);
      const message =
        err?.response?.status === 402 || errData?.error === "NO_CREDITS"
          ? "Seus créditos de IA acabaram. Adquira um pacote para continuar usando a reescrita."
          : errData?.message || errData?.error || "Não foi possível reescrever o texto com IA.";
      toast.error(message);
    } finally {
      setAiLoading(false);
    }
  };

  const handleUndo = () => {
    if (undoText === null) return;
    setText(undoText);
    setUndoText(null);
  };

  const handleSend = () => {
    if (disabled || aiLoading) return;
    const clean = text.trim();
    if (!clean) return;
    onSend && onSend(clean);
  };

  const handleMinimize = () => {
    onMinimize && onMinimize(text);
  };

  const handleKeyDown = (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key === "Enter") {
      e.preventDefault();
      handleSend();
      return;
    }
    if (mod && !e.shiftKey && (e.key === "b" || e.key === "B")) {
      e.preventDefault();
      applyFormat("*");
      return;
    }
    if (mod && !e.shiftKey && (e.key === "i" || e.key === "I")) {
      e.preventDefault();
      applyFormat("_");
    }
  };

  const creditsLabel = useMemo(() => {
    if (!creditInfo) return null;
    if (creditInfo.allowed === 0) return "Créditos de IA ilimitados";
    if (typeof creditInfo.remaining === "number") {
      return `${creditInfo.remaining} crédito(s) de IA restante(s)`;
    }
    return null;
  }, [creditInfo]);

  const charCount = text.length;

  return (
    <Dialog
      open={open}
      onClose={handleMinimize}
      fullWidth
      maxWidth="md"
      fullScreen={fullScreen}
      aria-labelledby="message-composer-modal-title"
    >
      <DialogTitle disableTypography className={classes.title} id="message-composer-modal-title">
        <Typography variant="h6" className={classes.titleText}>
          {isEditing ? "Editar mensagem" : "Escrever mensagem"}
        </Typography>
        <Tooltip title="Minimizar (o texto volta para o campo de mensagem)">
          <IconButton size="small" onClick={handleMinimize} aria-label="minimizar">
            <CloseFullscreenIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </DialogTitle>
      <Divider />
      <DialogContent>
        <div className={classes.toolbar}>
          <Tooltip title="Negrito (Ctrl+B)">
            <IconButton className={classes.toolButton} onClick={() => applyFormat("*")} aria-label="negrito">
              <FormatBoldIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Itálico (Ctrl+I)">
            <IconButton className={classes.toolButton} onClick={() => applyFormat("_")} aria-label="italico">
              <FormatItalicIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Tachado">
            <IconButton className={classes.toolButton} onClick={() => applyFormat("~")} aria-label="tachado">
              <StrikethroughSIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Monoespaçado">
            <IconButton className={classes.toolButton} onClick={() => applyFormat("```")} aria-label="monoespacado">
              <CodeIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Emoji">
            <IconButton
              className={`${classes.toolButton} ${showEmoji ? classes.activeTool : ""}`}
              onClick={() => setShowEmoji((prev) => !prev)}
              aria-label="emoji"
            >
              <EmojiEmotionsOutlinedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <div className={classes.toolbarSpacer} />
          {undoText !== null && (
            <Tooltip title="Desfazer reescrita da IA">
              <IconButton className={classes.toolButton} onClick={handleUndo} aria-label="desfazer">
                <UndoIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          <Button
            size="small"
            variant="outlined"
            color="primary"
            disabled={aiLoading || disabled || !text.trim()}
            startIcon={aiLoading ? <CircularProgress size={14} /> : <AutoFixHighIcon fontSize="small" />}
            onClick={(e) => setAiMenuAnchor(e.currentTarget)}
          >
            {aiLoading ? "Reescrevendo..." : "Reescrever com IA"}
          </Button>
          <Menu
            anchorEl={aiMenuAnchor}
            open={Boolean(aiMenuAnchor)}
            onClose={() => setAiMenuAnchor(null)}
            keepMounted
          >
            {REWRITE_PRESETS.map((preset) => (
              <MenuItem key={preset.key} onClick={() => handleRewrite(preset.instruction)}>
                {preset.label}
              </MenuItem>
            ))}
          </Menu>
          {showEmoji && emojiData && (
            <div className={classes.emojiBox}>
              <Picker
                data={emojiData}
                locale="pt"
                theme={theme.palette.type === "dark" ? "dark" : "light"}
                previewPosition="none"
                skinTonePosition="none"
                onEmojiSelect={handleAddEmoji}
                onClickOutside={() => setShowEmoji(false)}
              />
            </div>
          )}
        </div>

        <div className={classes.aiRow}>
          <TextField
            className={classes.aiInstruction}
            size="small"
            variant="outlined"
            label="Instrução para a IA (opcional)"
            placeholder="Ex.: responda em tom consultivo e feche com uma pergunta"
            value={aiInstruction}
            onChange={(e) => setAiInstruction(e.target.value)}
            inputProps={{ maxLength: 500 }}
            disabled={aiLoading}
          />
          <Button
            size="small"
            variant="contained"
            color="primary"
            disableElevation
            disabled={aiLoading || disabled || !text.trim() || !aiInstruction.trim()}
            onClick={() => handleRewrite(aiInstruction.trim())}
          >
            Aplicar instrução
          </Button>
        </div>

        <TextField
          className={classes.editor}
          inputRef={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          multiline
          minRows={fullScreen ? 14 : 12}
          maxRows={fullScreen ? 22 : 24}
          fullWidth
          variant="outlined"
          placeholder="Escreva ou cole a mensagem completa aqui..."
          disabled={aiLoading}
          autoFocus
        />

        <div className={classes.footerInfo}>
          <Typography className={classes.hint}>
            Formatação do WhatsApp: *negrito*, _itálico_, ~tachado~, ```mono```. Ctrl+Enter envia.
          </Typography>
          <Typography className={classes.hint}>
            {charCount} caractere(s)
            {creditsLabel ? ` · ${creditsLabel}` : ""}
          </Typography>
        </div>
      </DialogContent>
      <Divider />
      <DialogActions className={classes.actions}>
        <Button onClick={handleMinimize} startIcon={<CloseIcon fontSize="small" />}>
          Minimizar
        </Button>
        <Button
          variant="contained"
          color="primary"
          disableElevation
          onClick={handleSend}
          disabled={disabled || aiLoading || !text.trim()}
          startIcon={<SendIcon fontSize="small" />}
        >
          {isEditing ? "Salvar edição" : "Enviar"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default MessageComposerModal;
