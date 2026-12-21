import React, { useEffect, useMemo, useState } from "react";
import {
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  IconButton,
  MenuItem,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import CloseIcon from "@material-ui/icons/Close";
import AddIcon from "@material-ui/icons/Add";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import BoltIcon from "@mui/icons-material/Bolt";
import ChatBubbleOutlineIcon from "@material-ui/icons/ChatBubbleOutline";
import SendIcon from "@material-ui/icons/Send";

import { getPlatformInfo } from "../../utils/socialPlatforms";

// Modal de automação da publicação: o funil "comenta AQUI que eu te mando o
// material". Abre de dentro da criação do post, já sabendo em quais contas a
// publicação vai sair — o usuário não precisa ir ao construtor de fluxo, criar
// um fluxo e depois amarrá-lo ao post.
//
// Quem executa é o hub de canais: gatilho (comentário com a palavra-chave) e
// ação (direct + resposta pública) ficam configurados lá e disparam mesmo com
// o AtendZappy fora do ar.

const AUTOMATION_PLATFORMS = ["instagram", "facebook"];

const MATCH_MODES = [
  {
    value: "contains",
    label: "Contém a palavra",
    hint: "Dispara se a palavra aparecer em qualquer lugar do comentário.",
  },
  {
    value: "word",
    label: "Palavra exata no texto",
    hint: "Dispara só quando a palavra aparece sozinha, sem fazer parte de outra.",
  },
  {
    value: "exact",
    label: "Comentário idêntico",
    hint: "Dispara só quando o comentário é exatamente a palavra-chave.",
  },
];

const DELAYS = [
  { value: 0, label: "Responder na hora" },
  { value: 60, label: "Esperar 1 minuto" },
  { value: 300, label: "Esperar 5 minutos" },
  { value: 900, label: "Esperar 15 minutos" },
  { value: 3600, label: "Esperar 1 hora" },
];

export const EMPTY_AUTOMATION = {
  enabled: false,
  keywords: [],
  matchMode: "contains",
  dmMessage: "",
  commentReply: "",
  buttons: [],
  dmDelaySeconds: 0,
  alsoMatchInDms: true,
  typoTolerance: false,
};

const useStyles = makeStyles((theme) => {
  const dark = theme.palette.type === "dark";
  return {
    dialog: {
      "& .MuiDialog-paper": {
        borderRadius: 18,
        width: 720,
        maxWidth: "96vw",
        overflow: "hidden",
      },
    },
    header: {
      background: "linear-gradient(120deg, #4a148c 0%, #7c4dff 60%, #b388ff 100%)",
      color: "#fff",
      padding: "18px 22px",
      display: "flex",
      alignItems: "center",
      gap: 12,
    },
    headerIcon: {
      width: 40,
      height: 40,
      borderRadius: 12,
      background: "rgba(255,255,255,0.18)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    title: { fontSize: 18, fontWeight: 800, lineHeight: 1.2 },
    subtitle: { fontSize: 12.5, opacity: 0.9, marginTop: 2 },
    close: { marginLeft: "auto", color: "#fff" },
    content: { padding: "20px 22px 8px" },
    section: { marginBottom: 20 },
    sectionLabel: {
      fontSize: 11.5,
      fontWeight: 800,
      letterSpacing: 0.6,
      textTransform: "uppercase",
      color: dark ? "rgba(255,255,255,0.6)" : "#667781",
      marginBottom: 8,
      display: "flex",
      alignItems: "center",
      gap: 6,
    },
    hint: {
      fontSize: 12.5,
      color: dark ? "rgba(255,255,255,0.55)" : "#8696a0",
      marginTop: 6,
      lineHeight: 1.45,
    },
    chips: {
      display: "flex",
      flexWrap: "wrap",
      gap: 6,
      marginTop: 8,
    },
    accountChip: { fontWeight: 600 },
    buttonRow: {
      display: "flex",
      gap: 8,
      alignItems: "center",
      marginBottom: 8,
    },
    preview: {
      marginTop: 10,
      borderRadius: 14,
      padding: 12,
      background: dark ? "rgba(0,0,0,0.25)" : "#f0f4f3",
      border: `1px solid ${dark ? "rgba(255,255,255,0.08)" : "#e2e9e7"}`,
    },
    previewBubble: {
      background: dark ? "#0b6b52" : "#dcf8c6",
      color: dark ? "#fff" : "#111b21",
      borderRadius: "12px 12px 12px 4px",
      padding: "9px 12px",
      fontSize: 13.5,
      lineHeight: 1.5,
      whiteSpace: "pre-wrap",
      wordBreak: "break-word",
    },
    previewButton: {
      marginTop: 6,
      background: dark ? "rgba(255,255,255,0.09)" : "#fff",
      border: `1px solid ${dark ? "rgba(255,255,255,0.15)" : "#d7e0dd"}`,
      borderRadius: 9,
      padding: "7px 10px",
      fontSize: 12.5,
      fontWeight: 600,
      textAlign: "center",
      color: "#0a66c2",
    },
    warn: {
      marginTop: 10,
      padding: "10px 12px",
      borderRadius: 10,
      fontSize: 12.5,
      lineHeight: 1.45,
      background: dark ? "rgba(245,166,35,0.14)" : "#fff8e1",
      border: `1px solid ${dark ? "rgba(245,166,35,0.35)" : "#ffe0a3"}`,
      color: dark ? "#ffd48a" : "#8a6100",
    },
    actions: { padding: "12px 22px 18px" },
    saveButton: {
      textTransform: "none",
      fontWeight: 700,
      borderRadius: 10,
      padding: "8px 20px",
      color: "#fff",
      background: "linear-gradient(120deg, #7c4dff 0%, #b388ff 100%)",
      "&:hover": { background: "linear-gradient(120deg, #6c3fff 0%, #a374ff 100%)" },
    },
  };
});

const SocialPostAutomationModal = ({
  open,
  onClose,
  onSave,
  value,
  targetAccounts = [],
}) => {
  const classes = useStyles();
  const [form, setForm] = useState(EMPTY_AUTOMATION);
  const [keywordDraft, setKeywordDraft] = useState("");

  useEffect(() => {
    if (!open) return;
    setForm({ ...EMPTY_AUTOMATION, ...(value || {}), enabled: true });
    setKeywordDraft("");
  }, [open, value]);

  // Contas da publicação que aceitam automação de comentário. As demais redes
  // recebem comentário, mas o direct automático é do Instagram e do Facebook.
  const eligible = useMemo(
    () =>
      targetAccounts.filter((account) =>
        AUTOMATION_PLATFORMS.includes(account.platform)
      ),
    [targetAccounts]
  );
  const ignored = useMemo(
    () =>
      targetAccounts.filter(
        (account) => !AUTOMATION_PLATFORMS.includes(account.platform)
      ),
    [targetAccounts]
  );

  const set = (patch) => setForm((prev) => ({ ...prev, ...patch }));

  const addKeyword = () => {
    const keyword = keywordDraft.trim();
    if (!keyword) return;
    if (form.keywords.some((item) => item.toLowerCase() === keyword.toLowerCase())) {
      setKeywordDraft("");
      return;
    }
    set({ keywords: [...form.keywords, keyword] });
    setKeywordDraft("");
  };

  const addButton = () => {
    if (form.buttons.length >= 3) return;
    set({ buttons: [...form.buttons, { title: "", url: "" }] });
  };

  const setButton = (index, patch) =>
    set({
      buttons: form.buttons.map((button, i) =>
        i === index ? { ...button, ...patch } : button
      ),
    });

  const removeButton = (index) =>
    set({ buttons: form.buttons.filter((_, i) => i !== index) });

  const canSave = Boolean(form.dmMessage.trim()) && eligible.length > 0;

  const handleSave = () => {
    if (!canSave) return;
    onSave?.({
      ...form,
      enabled: true,
      keywords: form.keywords.filter(Boolean),
      buttons: form.buttons.filter(
        (button) => button.title.trim() && button.url.trim()
      ),
      // Tolerância a erro de digitação só existe no modo "palavra exata".
      typoTolerance: form.matchMode === "word" ? form.typoTolerance : false,
    });
    onClose?.();
  };

  const handleRemove = () => {
    onSave?.({ ...EMPTY_AUTOMATION });
    onClose?.();
  };

  const matchHint = MATCH_MODES.find((mode) => mode.value === form.matchMode)?.hint;

  return (
    <Dialog open={open} onClose={onClose} className={classes.dialog} maxWidth={false}>
      <div className={classes.header}>
        <div className={classes.headerIcon}>
          <BoltIcon style={{ fontSize: 22 }} />
        </div>
        <div>
          <Typography className={classes.title}>
            Automação desta publicação
          </Typography>
          <Typography className={classes.subtitle}>
            Quem comentar recebe sua mensagem no direct, automaticamente
          </Typography>
        </div>
        <IconButton className={classes.close} size="small" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </div>

      <DialogContent className={classes.content}>
        <div className={classes.section}>
          <div className={classes.sectionLabel}>
            <ChatBubbleOutlineIcon style={{ fontSize: 15 }} />
            Quando disparar
          </div>

          <TextField
            fullWidth
            size="small"
            variant="outlined"
            label="Palavra-chave do comentário"
            placeholder="Ex.: EU QUERO — e pressione Enter"
            value={keywordDraft}
            onChange={(e) => setKeywordDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addKeyword();
              }
            }}
            onBlur={addKeyword}
          />

          {form.keywords.length ? (
            <div className={classes.chips}>
              {form.keywords.map((keyword) => (
                <Chip
                  key={keyword}
                  size="small"
                  label={keyword}
                  onDelete={() =>
                    set({
                      keywords: form.keywords.filter((item) => item !== keyword),
                    })
                  }
                />
              ))}
            </div>
          ) : (
            <Typography className={classes.hint}>
              Sem palavra-chave, qualquer comentário na publicação dispara a
              automação.
            </Typography>
          )}

          <TextField
            select
            fullWidth
            size="small"
            variant="outlined"
            label="Como comparar"
            value={form.matchMode}
            onChange={(e) => set({ matchMode: e.target.value })}
            style={{ marginTop: 12 }}
          >
            {MATCH_MODES.map((mode) => (
              <MenuItem key={mode.value} value={mode.value}>
                {mode.label}
              </MenuItem>
            ))}
          </TextField>
          <Typography className={classes.hint}>{matchHint}</Typography>

          {form.matchMode === "word" ? (
            <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 4 }}>
              <Switch
                size="small"
                color="primary"
                checked={Boolean(form.typoTolerance)}
                onChange={(e) => set({ typoTolerance: e.target.checked })}
              />
              <Typography style={{ fontSize: 13 }}>
                Aceitar erros de digitação parecidos
              </Typography>
            </div>
          ) : null}

          <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 4 }}>
            <Switch
              size="small"
              color="primary"
              checked={Boolean(form.alsoMatchInDms)}
              onChange={(e) => set({ alsoMatchInDms: e.target.checked })}
              disabled={!form.keywords.length}
            />
            <Typography style={{ fontSize: 13 }}>
              Responder também quem mandar a palavra direto no direct
            </Typography>
          </div>
          {!form.keywords.length ? (
            <Typography className={classes.hint}>
              Só funciona com palavra-chave definida, senão a automação
              responderia qualquer mensagem recebida.
            </Typography>
          ) : null}
        </div>

        <div className={classes.section}>
          <div className={classes.sectionLabel}>
            <SendIcon style={{ fontSize: 15 }} />O que enviar
          </div>

          <TextField
            fullWidth
            multiline
            minRows={3}
            size="small"
            variant="outlined"
            label="Mensagem no direct"
            placeholder="Oi! Aqui está o material que prometi 👇"
            value={form.dmMessage}
            onChange={(e) => set({ dmMessage: e.target.value })}
          />

          {form.buttons.map((button, index) => (
            <div key={index} className={classes.buttonRow} style={{ marginTop: 10 }}>
              <TextField
                size="small"
                variant="outlined"
                label="Texto do botão"
                value={button.title}
                onChange={(e) => setButton(index, { title: e.target.value })}
                style={{ width: 180 }}
                inputProps={{ maxLength: 20 }}
              />
              <TextField
                size="small"
                variant="outlined"
                label="Link (PDF, página, grupo...)"
                placeholder="https://"
                value={button.url}
                onChange={(e) => setButton(index, { url: e.target.value })}
                style={{ flex: 1 }}
              />
              <Tooltip title="Remover botão">
                <IconButton size="small" onClick={() => removeButton(index)}>
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </div>
          ))}

          {form.buttons.length < 3 ? (
            <Button
              size="small"
              startIcon={<AddIcon />}
              onClick={addButton}
              style={{ textTransform: "none", marginTop: 8 }}
            >
              Adicionar botão com link
            </Button>
          ) : null}

          <TextField
            fullWidth
            size="small"
            variant="outlined"
            label="Resposta pública no comentário (opcional)"
            placeholder="Te mandei no direct! 💜"
            value={form.commentReply || ""}
            onChange={(e) => set({ commentReply: e.target.value })}
            style={{ marginTop: 12 }}
          />

          <TextField
            select
            fullWidth
            size="small"
            variant="outlined"
            label="Quando responder"
            value={form.dmDelaySeconds || 0}
            onChange={(e) => set({ dmDelaySeconds: Number(e.target.value) })}
            style={{ marginTop: 12 }}
          >
            {DELAYS.map((delay) => (
              <MenuItem key={delay.value} value={delay.value}>
                {delay.label}
              </MenuItem>
            ))}
          </TextField>

          {form.dmMessage.trim() ? (
            <div className={classes.preview}>
              <Typography className={classes.sectionLabel} style={{ marginBottom: 6 }}>
                Como o cliente vai receber
              </Typography>
              <div className={classes.previewBubble}>{form.dmMessage}</div>
              {form.buttons
                .filter((button) => button.title.trim())
                .map((button, index) => (
                  <div key={index} className={classes.previewButton}>
                    {button.title}
                  </div>
                ))}
            </div>
          ) : null}
        </div>

        <div className={classes.section}>
          <div className={classes.sectionLabel}>Onde vai valer</div>
          {eligible.length ? (
            <div className={classes.chips}>
              {eligible.map((account) => {
                const info = getPlatformInfo(account.platform);
                return (
                  <Chip
                    key={account.id}
                    size="small"
                    className={classes.accountChip}
                    label={`${info.label} · ${account.username || "conta"}`}
                    style={{ background: info.gradient, color: "#fff" }}
                  />
                );
              })}
            </div>
          ) : (
            <Typography className={classes.hint}>
              Selecione uma conta do Instagram ou do Facebook na publicação para
              poder ativar a automação.
            </Typography>
          )}

          {ignored.length ? (
            <div className={classes.warn}>
              A automação por comentário é um recurso do Instagram e do Facebook.
              Estas contas continuam recebendo a publicação normalmente, mas sem
              automação:{" "}
              {ignored
                .map(
                  (account) =>
                    `${getPlatformInfo(account.platform).label} · ${
                      account.username || "conta"
                    }`
                )
                .join(", ")}
              .
            </div>
          ) : null}
        </div>
      </DialogContent>

      <DialogActions className={classes.actions}>
        {value?.enabled ? (
          <Button
            onClick={handleRemove}
            style={{ textTransform: "none", color: "#b91c1c", marginRight: "auto" }}
          >
            Remover automação
          </Button>
        ) : null}
        <Button onClick={onClose} style={{ textTransform: "none" }}>
          Cancelar
        </Button>
        <Button
          className={classes.saveButton}
          onClick={handleSave}
          disabled={!canSave}
        >
          Salvar automação
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default SocialPostAutomationModal;
