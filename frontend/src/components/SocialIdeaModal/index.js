import React, { useEffect, useMemo, useState } from "react";
import {
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  IconButton,
  MenuItem,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
} from "@material-ui/core";
import { makeStyles, useTheme } from "@material-ui/core/styles";
import CloseIcon from "@material-ui/icons/Close";
import AddLinkIcon from "@material-ui/icons/Link";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import OpenInNewIcon from "@material-ui/icons/OpenInNew";
import EmojiObjectsOutlinedIcon from "@material-ui/icons/EmojiObjectsOutlined";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import {
  SOCIAL_PLATFORMS,
  POST_FORMATS,
  TONE_OPTIONS,
} from "../../utils/socialPlatforms";

// Modal de IDEIA de conteúdo (Postagens > Ideias): o gestor registra um
// trecho da ideia, links de referência (post, vídeo, matéria), plataformas
// e formato, e pede para a IA elaborar o conteúdo. A ideia anda pelas
// etapas (em elaboração, em execução, postada) e pode virar publicação.
// Segurança: links só http(s) (validados aqui e no servidor), nenhum HTML
// é renderizado, tudo é texto; a IA recebe apenas as URLs, nunca as abre.

export const IDEA_STATUSES = [
  { value: "elaboracao", label: "Em elaboração", color: "#f59e0b" },
  { value: "execucao", label: "Em execução", color: "#0a66c2" },
  { value: "postada", label: "Postada", color: "#00a884" },
];

export const getIdeaStatusInfo = (value) =>
  IDEA_STATUSES.find((s) => s.value === value) || IDEA_STATUSES[0];

export const isSafeHttpUrl = (value) => {
  try {
    const url = new URL(String(value || "").trim());
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.includes(".");
  } catch (err) {
    return false;
  }
};

const normalizeUrlInput = (value) => {
  const text = String(value || "").trim();
  if (!text) return "";
  return /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
};

const MAX_LINKS = 10;
const MAX_TAGS = 10;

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
      background: "linear-gradient(120deg, #0b6b52 0%, #00a884 45%, #25d366 100%)",
      overflow: "hidden",
      display: "flex",
      alignItems: "center",
      gap: 14,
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
    headerIcon: {
      width: 46,
      height: 46,
      borderRadius: 14,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "rgba(255,255,255,0.18)",
      flexShrink: 0,
    },
    headerTitle: { fontSize: 20, fontWeight: 700, lineHeight: 1.2 },
    headerSubtitle: { fontSize: 13, opacity: 0.9, marginTop: 2 },
    headerClose: { position: "absolute", top: 12, right: 12, color: "#fff" },
    body: {
      padding: 0,
      display: "grid",
      gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.1fr)",
      [theme.breakpoints.down("sm")]: { gridTemplateColumns: "1fr" },
    },
    column: {
      padding: 22,
      display: "flex",
      flexDirection: "column",
      gap: 14,
      [theme.breakpoints.down("sm")]: { padding: 16 },
    },
    columnRight: {
      borderLeft: `1px solid ${dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)"}`,
      background: dark ? "rgba(255,255,255,0.02)" : "#f8faf9",
      [theme.breakpoints.down("sm")]: { borderLeft: "none", borderTop: `1px solid ${dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)"}` },
    },
    sectionLabel: {
      fontSize: 11.5,
      fontWeight: 800,
      letterSpacing: 0.4,
      textTransform: "uppercase",
      color: dark ? "#8696a0" : "#667781",
    },
    chips: { display: "flex", flexWrap: "wrap", gap: 6 },
    platformChip: {
      cursor: "pointer",
      fontWeight: 700,
      fontSize: 12,
      borderWidth: 1.5,
      borderStyle: "solid",
      transition: "all .15s ease",
    },
    formatChip: {
      cursor: "pointer",
      fontWeight: 700,
      fontSize: 12,
    },
    statusRow: { display: "flex", gap: 6, flexWrap: "wrap" },
    statusChip: {
      cursor: "pointer",
      fontWeight: 800,
      fontSize: 11.5,
      color: "#fff",
    },
    linkRow: {
      display: "flex",
      gap: 8,
      alignItems: "flex-start",
      padding: 10,
      borderRadius: 12,
      border: `1px solid ${dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.07)"}`,
      background: dark ? "rgba(255,255,255,0.03)" : "#fff",
    },
    linkFields: { flex: 1, display: "flex", flexDirection: "column", gap: 6, minWidth: 0 },
    linkUrl: {
      fontSize: 12,
      color: "#0a66c2",
      wordBreak: "break-all",
      display: "flex",
      alignItems: "center",
      gap: 4,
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
    aiButton: {
      color: "#fff",
      fontWeight: 700,
      textTransform: "none",
      borderRadius: 12,
      background: "linear-gradient(120deg, #6d28d9 0%, #9333ea 60%, #c026d3 100%)",
      boxShadow: "0 6px 16px rgba(147,51,234,0.35)",
      "&:hover": {
        background: "linear-gradient(120deg, #5b21b6 0%, #7e22ce 60%, #a21caf 100%)",
      },
      "&.Mui-disabled": { color: "rgba(255,255,255,0.7)", opacity: 0.6 },
    },
    creditChip: {
      marginLeft: "auto",
      height: 22,
      fontSize: 11,
      fontWeight: 700,
    },
    counter: {
      fontSize: 11.5,
      color: dark ? "#8696a0" : "#667781",
      textAlign: "right",
    },
    footer: {
      display: "flex",
      justifyContent: "flex-end",
      gap: 10,
      padding: "14px 22px",
      borderTop: `1px solid ${dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)"}`,
      background: dark ? "#141b20" : "#fff",
      position: "sticky",
      bottom: 0,
    },
    saveButton: {
      color: "#fff",
      fontWeight: 700,
      textTransform: "none",
      borderRadius: 12,
      padding: "8px 20px",
      background: "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)",
      "&.Mui-disabled": { color: "rgba(255,255,255,0.7)", opacity: 0.6 },
    },
    field: {
      "& .MuiOutlinedInput-root": {
        borderRadius: 12,
        background: dark ? "rgba(255,255,255,0.04)" : "#fff",
      },
    },
  };
});

const EMPTY = {
  title: "",
  summary: "",
  content: "",
  platforms: [],
  contentFormat: "post",
  status: "elaboracao",
  links: [],
  tags: [],
  aiGenerated: false,
};

const SocialIdeaModal = ({ open, onClose, onSaved, idea = null, creditInfo = null, defaultStatus = "elaboracao" }) => {
  const classes = useStyles();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));

  const [form, setForm] = useState(EMPTY);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [tone, setTone] = useState("profissional");
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [credits, setCredits] = useState(creditInfo);

  const isEdit = Boolean(idea?.id);

  useEffect(() => {
    if (!open) return;
    setCredits(creditInfo || null);
    setLinkUrl("");
    setLinkLabel("");
    setTagInput("");
    setTone("profissional");
    if (idea) {
      setForm({
        title: idea.title || "",
        summary: idea.summary || "",
        content: idea.content || "",
        platforms: Array.isArray(idea.platforms) ? idea.platforms : [],
        contentFormat: idea.contentFormat || "post",
        status: idea.status || "elaboracao",
        links: Array.isArray(idea.links) ? idea.links : [],
        tags: Array.isArray(idea.tags) ? idea.tags : [],
        aiGenerated: Boolean(idea.aiGenerated),
      });
    } else {
      setForm({ ...EMPTY, status: defaultStatus || "elaboracao" });
    }
  }, [open, idea, creditInfo, defaultStatus]);

  const set = (field, value) => setForm((prev) => ({ ...prev, [field]: value }));

  const togglePlatform = (key) =>
    set(
      "platforms",
      form.platforms.includes(key) ? form.platforms.filter((p) => p !== key) : [...form.platforms, key]
    );

  const addLink = () => {
    const url = normalizeUrlInput(linkUrl);
    if (!url) return;
    if (!isSafeHttpUrl(url)) {
      toast.error("Informe um link válido, começando com http:// ou https://.");
      return;
    }
    if (form.links.length >= MAX_LINKS) {
      toast.error(`No máximo ${MAX_LINKS} links de referência.`);
      return;
    }
    if (form.links.some((link) => link.url === url)) {
      toast.info("Esse link já está na lista.");
      return;
    }
    set("links", [...form.links, { url, label: linkLabel.trim().slice(0, 120) }]);
    setLinkUrl("");
    setLinkLabel("");
  };

  const removeLink = (index) => set("links", form.links.filter((_, i) => i !== index));

  const addTag = () => {
    const tag = tagInput.trim().toLowerCase().replace(/^#/, "").slice(0, 40);
    if (!tag) return;
    if (form.tags.length >= MAX_TAGS || form.tags.includes(tag)) {
      setTagInput("");
      return;
    }
    set("tags", [...form.tags, tag]);
    setTagInput("");
  };

  const handleGenerate = async () => {
    if (!form.summary.trim()) {
      toast.error("Escreva um trecho da ideia para a IA elaborar.");
      return;
    }
    setGenerating(true);
    try {
      const { data } = await api.post("/social-ideas/generate", {
        title: form.title,
        summary: form.summary,
        currentContent: form.content,
        platforms: form.platforms,
        contentFormat: form.contentFormat,
        tone,
        links: form.links,
      });
      setForm((prev) => ({ ...prev, content: data.content || prev.content, aiGenerated: true }));
      if (data.creditInfo) setCredits(data.creditInfo);
      toast.success("Conteúdo elaborado pela IA. Revise e ajuste como quiser.");
    } catch (err) {
      if (err?.response?.status === 402) {
        toast.error("Seus créditos de IA acabaram. Compre mais créditos ou configure sua própria chave.");
      } else {
        toastError(err);
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (form.title.trim().length < 2) {
      toast.error("Dê um título à ideia.");
      return;
    }
    if (!form.summary.trim() && !form.content.trim()) {
      toast.error("Escreva pelo menos o trecho da ideia.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        summary: form.summary,
        content: form.content,
        platforms: form.platforms,
        contentFormat: form.contentFormat,
        status: form.status,
        links: form.links,
        tags: form.tags,
        aiGenerated: form.aiGenerated,
      };
      const { data } = isEdit
        ? await api.put(`/social-ideas/${idea.id}`, payload)
        : await api.post("/social-ideas", payload);
      toast.success(isEdit ? "Ideia atualizada." : "Ideia salva.");
      if (onSaved) onSaved(data, !isEdit);
      onClose();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const platformEntries = useMemo(() => Object.entries(SOCIAL_PLATFORMS), []);
  const creditsLabel = credits
    ? credits.unlimited
      ? "Créditos ilimitados"
      : `${credits.remaining ?? credits.credits ?? 0} crédito(s) de IA`
    : null;

  return (
    <Dialog
      open={open}
      onClose={saving || generating ? undefined : onClose}
      maxWidth="lg"
      fullWidth
      fullScreen={fullScreen}
      classes={{ paper: classes.paper }}
    >
      <div className={classes.header}>
        <div className={classes.headerGlow} />
        <div className={classes.headerIcon}>
          <EmojiObjectsOutlinedIcon style={{ fontSize: 26 }} />
        </div>
        <div>
          <Typography className={classes.headerTitle}>{isEdit ? "Editar ideia" : "Nova ideia de conteúdo"}</Typography>
          <Typography className={classes.headerSubtitle}>
            Anote o trecho, junte referências e deixe a IA elaborar o conteúdo. Depois é só transformar em publicação.
          </Typography>
        </div>
        <IconButton className={classes.headerClose} onClick={onClose} disabled={saving || generating} size="small">
          <CloseIcon />
        </IconButton>
      </div>

      <DialogContent className={classes.body}>
        <div className={classes.column}>
          <TextField
            className={classes.field}
            variant="outlined"
            size="small"
            label="Título da ideia"
            placeholder="Ex.: Bastidores do atendimento em 3 passos"
            value={form.title}
            onChange={(e) => set("title", e.target.value.slice(0, 200))}
            inputProps={{ maxLength: 200 }}
            fullWidth
          />

          <TextField
            className={classes.field}
            variant="outlined"
            label="Trecho da ideia"
            placeholder="Escreva a ideia do seu jeito: o que quer comunicar, para quem, com qual gancho..."
            value={form.summary}
            onChange={(e) => set("summary", e.target.value.slice(0, 5000))}
            multiline
            minRows={4}
            maxRows={10}
            fullWidth
          />

          <div>
            <Typography className={classes.sectionLabel}>Plataformas</Typography>
            <div className={classes.chips} style={{ marginTop: 6 }}>
              {platformEntries.map(([key, info]) => {
                const active = form.platforms.includes(key);
                return (
                  <Chip
                    key={key}
                    label={info.label}
                    size="small"
                    onClick={() => togglePlatform(key)}
                    className={classes.platformChip}
                    style={{
                      borderColor: info.color,
                      color: active ? "#fff" : info.color,
                      background: active ? info.gradient || info.color : "transparent",
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div>
            <Typography className={classes.sectionLabel}>Formato</Typography>
            <div className={classes.chips} style={{ marginTop: 6 }}>
              {POST_FORMATS.map((format) => {
                const active = form.contentFormat === format.value;
                return (
                  <Tooltip key={format.value} title={format.hint || ""}>
                    <Chip
                      label={format.label}
                      size="small"
                      onClick={() => set("contentFormat", format.value)}
                      className={classes.formatChip}
                      color={active ? "primary" : "default"}
                      variant={active ? "default" : "outlined"}
                    />
                  </Tooltip>
                );
              })}
            </div>
          </div>

          <div>
            <Typography className={classes.sectionLabel}>Etapa</Typography>
            <div className={classes.statusRow} style={{ marginTop: 6 }}>
              {IDEA_STATUSES.map((status) => {
                const active = form.status === status.value;
                return (
                  <Chip
                    key={status.value}
                    label={status.label}
                    size="small"
                    onClick={() => set("status", status.value)}
                    className={classes.statusChip}
                    style={{
                      background: active ? status.color : "transparent",
                      color: active ? "#fff" : status.color,
                      border: `1.5px solid ${status.color}`,
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div>
            <Typography className={classes.sectionLabel}>Links de referência</Typography>
            <Typography style={{ fontSize: 12, opacity: 0.75, marginTop: 2 }}>
              Posts, vídeos ou matérias que inspiram esta ideia. Só links http(s).
            </Typography>
            <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
              <TextField
                className={classes.field}
                variant="outlined"
                size="small"
                placeholder="https://..."
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addLink();
                  }
                }}
                style={{ flex: 2, minWidth: 180 }}
                inputProps={{ maxLength: 2048 }}
              />
              <TextField
                className={classes.field}
                variant="outlined"
                size="small"
                placeholder="Rótulo (opcional)"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addLink();
                  }
                }}
                style={{ flex: 1, minWidth: 120 }}
                inputProps={{ maxLength: 120 }}
              />
              <Button variant="outlined" size="small" startIcon={<AddLinkIcon />} onClick={addLink} disabled={!linkUrl.trim()}>
                Adicionar
              </Button>
            </div>
            {form.links.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
                {form.links.map((link, index) => (
                  <div key={`${link.url}-${index}`} className={classes.linkRow}>
                    <div className={classes.linkFields}>
                      {link.label && <Typography style={{ fontSize: 13, fontWeight: 700 }}>{link.label}</Typography>}
                      {isSafeHttpUrl(link.url) ? (
                        <a className={classes.linkUrl} href={link.url} target="_blank" rel="noopener noreferrer">
                          <OpenInNewIcon style={{ fontSize: 13 }} />
                          {link.url}
                        </a>
                      ) : (
                        <span className={classes.linkUrl} style={{ color: "#e53935" }}>{link.url}</span>
                      )}
                    </div>
                    <IconButton size="small" onClick={() => removeLink(index)} title="Remover link">
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <Typography className={classes.sectionLabel}>Tags</Typography>
            <div style={{ display: "flex", gap: 8, marginTop: 6, alignItems: "center", flexWrap: "wrap" }}>
              <TextField
                className={classes.field}
                variant="outlined"
                size="small"
                placeholder="Digite e pressione Enter"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    addTag();
                  }
                }}
                style={{ minWidth: 200 }}
                inputProps={{ maxLength: 40 }}
              />
              {form.tags.map((tag) => (
                <Chip key={tag} label={`#${tag}`} size="small" onDelete={() => set("tags", form.tags.filter((t) => t !== tag))} />
              ))}
            </div>
          </div>
        </div>

        <div className={`${classes.column} ${classes.columnRight}`}>
          <div className={classes.aiPanel}>
            <div className={classes.aiPanelHeader}>
              <AutoAwesomeIcon style={{ fontSize: 18 }} />
              Elaborar com IA
              {creditsLabel && <Chip size="small" label={creditsLabel} className={classes.creditChip} />}
            </div>
            <Typography style={{ fontSize: 12.5, opacity: 0.85 }}>
              A IA usa o título, o trecho, as plataformas, o formato e os links como inspiração e escreve o conteúdo
              pronto. Se já houver texto abaixo, ela melhora e completa.
            </Typography>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <TextField
                className={classes.field}
                select
                variant="outlined"
                size="small"
                label="Tom de voz"
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                style={{ minWidth: 180 }}
              >
                {TONE_OPTIONS.map((option) => (
                  <MenuItem key={option.value} value={option.value}>
                    {option.label}
                  </MenuItem>
                ))}
              </TextField>
              <Button
                className={classes.aiButton}
                onClick={handleGenerate}
                disabled={generating || !form.summary.trim()}
                startIcon={generating ? <CircularProgress size={16} style={{ color: "#fff" }} /> : <AutoAwesomeIcon />}
              >
                {generating ? "Elaborando..." : form.content ? "Melhorar com IA" : "Elaborar ideia"}
              </Button>
            </div>
          </div>

          <TextField
            className={classes.field}
            variant="outlined"
            label="Conteúdo elaborado"
            placeholder="O texto pronto para publicar aparece aqui. Você pode escrever direto ou pedir para a IA elaborar."
            value={form.content}
            onChange={(e) => set("content", e.target.value.slice(0, 20000))}
            multiline
            minRows={14}
            maxRows={26}
            fullWidth
          />
          <Typography className={classes.counter}>
            {form.content.length.toLocaleString("pt-BR")} caracteres
            {form.aiGenerated ? " · elaborado com IA" : ""}
          </Typography>
        </div>
      </DialogContent>

      <div className={classes.footer}>
        <Button onClick={onClose} disabled={saving || generating} style={{ textTransform: "none", borderRadius: 12 }}>
          Cancelar
        </Button>
        <Button className={classes.saveButton} onClick={handleSave} disabled={saving || generating}>
          {saving ? "Salvando..." : isEdit ? "Salvar alterações" : "Salvar ideia"}
        </Button>
      </div>
    </Dialog>
  );
};

export default SocialIdeaModal;
