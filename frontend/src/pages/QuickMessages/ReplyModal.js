import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  TextField,
  Tooltip,
  Typography,
} from "@material-ui/core";
import AttachFileIcon from "@material-ui/icons/AttachFile";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import FolderOpenIcon from "@material-ui/icons/FolderOpen";
import ImageIcon from "@material-ui/icons/Image";
import LibraryMusicIcon from "@material-ui/icons/LibraryMusic";
import MovieIcon from "@material-ui/icons/Movie";
import DescriptionIcon from "@material-ui/icons/Description";
import { toast } from "react-toastify";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import MediaDrivePickerModal from "../../components/MediaDrivePickerModal";
import ClassificationFields, { LOOSE, validClassification } from "./ClassificationFields";
import InteractiveConfigEditor, { DEFAULT_TEMPLATES, mapButtonPayload, normalizeCardHeader } from "./InteractiveConfigEditor";

const INTERACTIVE_TYPES = [
  { value: "text", label: "Texto / Midia" },
  { value: "buttons", label: "Botoes" },
  { value: "list", label: "Lista" },
  { value: "carousel", label: "Carrossel" },
  { value: "poll", label: "Enquete" },
];

const normalizeInteractiveConfig = (type, config) => {
  if (type === "text" || !type) return null;
  let parsed = null;
  if (config && typeof config === "object") {
    parsed = JSON.parse(JSON.stringify(config));
  } else if (typeof config === "string" && config.trim()) {
    try {
      parsed = JSON.parse(config);
    } catch (_) {}
  }

  if (!parsed) {
    return DEFAULT_TEMPLATES[type] ? JSON.parse(JSON.stringify(DEFAULT_TEMPLATES[type])) : null;
  }

  // Normalize buttons
  if (type === "buttons") {
    return {
      text: parsed.text || "",
      footer: parsed.footer || "",
      buttons: (Array.isArray(parsed.buttons) ? parsed.buttons : []).map(mapButtonPayload),
    };
  }

  // Normalize carousel
  if (type === "carousel") {
    return {
      cards: (Array.isArray(parsed.cards) ? parsed.cards : []).map(normalizeCardHeader),
    };
  }

  // Normalize list
  if (type === "list") {
    return {
      title: parsed.title || "",
      text: parsed.text || "",
      buttonText: parsed.buttonText || "Ver opções",
      footer: parsed.footer || "",
      sections: Array.isArray(parsed.sections) ? parsed.sections : [],
    };
  }

  // Normalize poll
  if (type === "poll") {
    return {
      name: parsed.name || "",
      options: Array.isArray(parsed.options) ? parsed.options : [],
      selectableCount: parsed.selectableCount ?? 1,
    };
  }

  return parsed;
};

const getMediaKind = (mimeType = "") => {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("audio/")) return "audio";
  return "document";
};

const getMediaIcon = (mimeType = "") => {
  switch (getMediaKind(mimeType)) {
    case "image":
      return <ImageIcon color="primary" />;
    case "video":
      return <MovieIcon color="primary" />;
    case "audio":
      return <LibraryMusicIcon color="primary" />;
    default:
      return <DescriptionIcon color="primary" />;
  }
};

const REPLY_VARIABLES = [
  { token: "{{ms}}", label: "Saudação" },
  { token: "{{firstName}}", label: "Primeiro nome" },
  { token: "{{name}}", label: "Nome completo" },
  { token: "{{number}}", label: "Número" },
  { token: "{{email}}", label: "E-mail" },
  { token: "{{date}}", label: "Data" },
  { token: "{{hour}}", label: "Hora" },
];

const ReplyModal = ({
  open,
  onClose,
  reply,
  groups,
  stages = [],
  defaultGroupId = "",
  defaultStageId = "",
  onSaved,
}) => {
  const fileInputRef = useRef(null);
  const messageRef = useRef(null);
  const [shortcut, setShortcut] = useState("");
  const [message, setMessage] = useState("");
  const [groupId, setGroupId] = useState("");
  const [stageId, setStageId] = useState("");
  const [saving, setSaving] = useState(false);
  const [interactiveType, setInteractiveType] = useState("text");
  const [interactiveConfig, setInteractiveConfig] = useState(null);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [selectedUploadFile, setSelectedUploadFile] = useState(null);
  const [selectedLibraryMedia, setSelectedLibraryMedia] = useState(null);
  const [removeExistingMedia, setRemoveExistingMedia] = useState(false);

  useEffect(() => {
    if (!open) return;

    setShortcut(reply?.shortcut || "");
    setMessage(reply?.message || "");
    setGroupId(reply?.groupId || defaultGroupId || "");
    setStageId(reply?.stageId || defaultStageId || "");
    const nextType = reply?.interactiveType || "text";
    setInteractiveType(nextType);
    setInteractiveConfig(
      nextType !== "text"
        ? normalizeInteractiveConfig(nextType, reply?.interactiveConfig)
        : null
    );
    setSelectedUploadFile(null);
    setSelectedLibraryMedia(null);
    setRemoveExistingMedia(false);
  }, [defaultGroupId, defaultStageId, open, reply]);

  const uploadPreviewUrl = useMemo(() => {
    if (!selectedUploadFile) return "";
    return URL.createObjectURL(selectedUploadFile);
  }, [selectedUploadFile]);

  useEffect(() => {
    return () => {
      if (uploadPreviewUrl) {
        URL.revokeObjectURL(uploadPreviewUrl);
      }
    };
  }, [uploadPreviewUrl]);

  const currentMedia = useMemo(() => {
    if (selectedUploadFile) {
      return {
        source: "upload",
        name: selectedUploadFile.name,
        mimeType: selectedUploadFile.type,
        url: uploadPreviewUrl,
      };
    }

    if (selectedLibraryMedia) {
      return {
        source: "library",
        name: selectedLibraryMedia.name,
        mimeType: selectedLibraryMedia.mimeType,
        url: selectedLibraryMedia.url,
        folderPath: selectedLibraryMedia.folderPath,
      };
    }

    if (reply?.mediaUrl && !removeExistingMedia) {
      return {
        source: reply.mediaSource || "existing",
        name: reply.mediaName || "Mídia vinculada",
        mimeType: reply.mediaType || "",
        url: reply.mediaUrl,
      };
    }

    return null;
  }, [removeExistingMedia, reply, selectedLibraryMedia, selectedUploadFile, uploadPreviewUrl]);

  const handleSave = async () => {
    if (saving) return;
    if (!shortcut.trim() || !validClassification({ groupId: groupId || LOOSE, stageId })) {
      toast.error("Informe o atalho e selecione a etapa do funil.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        shortcut: shortcut.trim(),
        message,
        groupId: groupId || null,
        stageId: groupId ? Number(stageId) : null,
        interactiveType,
        interactiveConfig: interactiveType !== "text" ? interactiveConfig : null,
      };

      let savedReply;
      if (reply) {
        const { data } = await api.put(`/quick-replies/${reply.id}`, payload);
        savedReply = data;
      } else {
        const { data } = await api.post("/quick-replies", payload);
        savedReply = data;
      }

      const replyId = savedReply?.id || reply?.id;

      if (removeExistingMedia && !selectedUploadFile && !selectedLibraryMedia && replyId) {
        await api.delete(`/quick-replies/${replyId}/media`);
      }

      if (selectedLibraryMedia && replyId) {
        await api.post(`/quick-replies/${replyId}/media-from-library`, {
          mediaFileId: selectedLibraryMedia.id,
        });
      } else if (selectedUploadFile && replyId) {
        const formData = new FormData();
        formData.append("media", selectedUploadFile);
        formData.append("typeArch", "quickReply");

        await api.post(`/quick-replies/${replyId}/media`, formData, {
          headers: {
            "Content-Type": "multipart/form-data",
          },
        });
      }

      toast.success(reply ? "Resposta atualizada com sucesso!" : "Resposta criada com sucesso!");

      if (onSaved) {
        onSaved();
      }
      onClose();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleUploadSelection = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setSelectedUploadFile(file);
    setSelectedLibraryMedia(null);
    setRemoveExistingMedia(false);
    event.target.value = "";
  };

  const handleRemoveMedia = () => {
    setSelectedUploadFile(null);
    setSelectedLibraryMedia(null);
    if (reply?.mediaUrl) {
      setRemoveExistingMedia(true);
    }
  };

  const handleInteractiveTypeChange = (nextType) => {
    setInteractiveType(nextType);
    const newConfig = normalizeInteractiveConfig(nextType);
    setInteractiveConfig(newConfig);
    if (nextType !== "text" && !message) {
      setMessage(
        newConfig?.text || newConfig?.name || ""
      );
    }
  };

  const insertVariable = (token) => {
    const textarea = messageRef.current;
    if (!textarea) {
      setMessage((prev) => `${prev || ""}${token}`);
      return;
    }
    const start = textarea.selectionStart || 0;
    const end = textarea.selectionEnd || 0;
    const nextValue = message.substring(0, start) + token + message.substring(end);
    setMessage(nextValue);
    requestAnimationFrame(() => {
      textarea.focus();
      const cursorPosition = start + token.length;
      textarea.setSelectionRange(cursorPosition, cursorPosition);
    });
  };

  return (
    <>
      <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="md">
        <DialogTitle>{reply ? "Editar Resposta" : "Nova Resposta"}</DialogTitle>
        <DialogContent dividers>
          <Grid container spacing={2}>
            <Grid item xs={12} md={7}>
              <Box mb={2}>
                <ClassificationFields
                  groups={groups}
                  stages={stages}
                  disabled={saving}
                  value={{ groupId: groupId || LOOSE, stageId }}
                  onChange={(value) => {
                    setGroupId(value.groupId === LOOSE ? "" : value.groupId);
                    setStageId(value.stageId);
                  }}
                />
              </Box>

              <TextField
                id="quick-reply-shortcut"
                label="Atalho"
                fullWidth
                variant="outlined"
                value={shortcut}
                onChange={(e) => setShortcut(e.target.value)}
                style={{ marginBottom: 16 }}
                helperText="Ex: /campanha-boasvindas"
              />

              <TextField
                id="quick-reply-message"
                label="Mensagem"
                fullWidth
                variant="outlined"
                multiline
                minRows={6}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                inputRef={messageRef}
              />

              <Box mt={1} mb={1}>
                <Box display="flex" alignItems="center" justifyContent="space-between" mb={0.5}>
                  <Typography
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#64748b",
                      textTransform: "uppercase",
                    }}
                  >
                    Variáveis dinâmicas
                  </Typography>
                  <Typography style={{ fontSize: 11, color: "#64748b" }}>
                    Clique para inserir
                  </Typography>
                </Box>
                <Box display="flex" flexWrap="wrap" style={{ gap: 6 }}>
                  {REPLY_VARIABLES.map((item) => (
                    <Chip
                      key={item.token}
                      label={item.label}
                      size="small"
                      clickable
                      onClick={() => insertVariable(item.token)}
                      style={{
                        backgroundColor: "#e0f2fe",
                        color: "#0f172a",
                        fontWeight: 600,
                        border: "1px solid #bae6fd",
                      }}
                    />
                  ))}
                </Box>
                <Typography
                  style={{
                    fontSize: 11,
                    color: "#15803d",
                    marginTop: 6,
                    padding: "6px 10px",
                    backgroundColor: "#f0fdf4",
                    borderRadius: 6,
                    border: "1px solid #bbf7d0",
                  }}
                >
                  Use <strong>{"{{firstName}}"}</strong>, <strong>{"{{name}}"}</strong>,{" "}
                  <strong>{"{{ms}}"}</strong> para personalizar cada mensagem automaticamente.
                </Typography>
              </Box>

              <Box mt={2}>
                <FormControl variant="outlined" fullWidth style={{ marginBottom: 12 }}>
                  <InputLabel>Recurso premium</InputLabel>
                  <Select
                    value={interactiveType}
                    onChange={(e) => handleInteractiveTypeChange(e.target.value)}
                    label="Recurso premium"
                  >
                    {INTERACTIVE_TYPES.map((type) => (
                      <MenuItem key={type.value} value={type.value}>
                        {type.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>

                {interactiveType !== "text" && (
                  <InteractiveConfigEditor
                    interactiveType={interactiveType}
                    interactiveConfig={interactiveConfig}
                    onChange={(newCfg) => setInteractiveConfig(newCfg)}
                  />
                )}
              </Box>
            </Grid>

            <Grid item xs={12} md={5}>
              <Box
                style={{
                  border: "1px solid #dfe3e8",
                  borderRadius: 14,
                  padding: 16,
                  minHeight: 320,
                  background: "#f8fafc",
                }}
              >
                <Typography variant="subtitle2" style={{ fontWeight: 700, marginBottom: 8 }}>
                  Mídia vinculada
                </Typography>
                <Typography variant="body2" color="textSecondary" style={{ marginBottom: 16 }}>
                  Escolha um áudio, vídeo, imagem ou documento da biblioteca, ou envie um arquivo
                  local.
                </Typography>

                <Box display="flex" flexWrap="wrap" style={{ gap: 8, marginBottom: 16 }}>
                  <Button
                    variant="contained"
                    color="primary"
                    startIcon={<FolderOpenIcon />}
                    onClick={() => setMediaPickerOpen(true)}
                  >
                    Biblioteca
                  </Button>
                  <Button
                    variant="outlined"
                    color="primary"
                    startIcon={<AttachFileIcon />}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Upload
                  </Button>
                  {currentMedia && (
                    <Button
                      variant="text"
                      color="secondary"
                      startIcon={<DeleteOutlineIcon />}
                      onClick={handleRemoveMedia}
                    >
                      Remover
                    </Button>
                  )}
                </Box>

                <input
                  ref={fileInputRef}
                  type="file"
                  style={{ display: "none" }}
                  accept="image/*,video/*,audio/*,application/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
                  onChange={handleUploadSelection}
                />

                {currentMedia ? (
                  <Box
                    style={{
                      borderRadius: 14,
                      border: "1px solid #dfe3e8",
                      background: "#fff",
                      overflow: "hidden",
                    }}
                  >
                    {getMediaKind(currentMedia.mimeType) === "image" && currentMedia.url ? (
                      <img
                        src={currentMedia.url}
                        alt={currentMedia.name}
                        style={{ width: "100%", height: 180, objectFit: "cover", display: "block" }}
                      />
                    ) : (
                      <Box
                        display="flex"
                        alignItems="center"
                        justifyContent="center"
                        style={{
                          height: 180,
                          background: "linear-gradient(135deg, #eef2ff, #f8fafc)",
                        }}
                      >
                        {getMediaIcon(currentMedia.mimeType)}
                      </Box>
                    )}

                    <Box style={{ padding: 12 }}>
                      <Box display="flex" alignItems="center" style={{ gap: 8, marginBottom: 8 }}>
                        {getMediaIcon(currentMedia.mimeType)}
                        <Typography
                          variant="body2"
                          style={{ fontWeight: 600, wordBreak: "break-word" }}
                        >
                          {currentMedia.name}
                        </Typography>
                      </Box>
                      <Box display="flex" flexWrap="wrap" style={{ gap: 8 }}>
                        <Chip
                          size="small"
                          label={
                            currentMedia.source === "library"
                              ? "Biblioteca de mídia"
                              : currentMedia.source === "upload"
                              ? "Upload local"
                              : "Já vinculada"
                          }
                        />
                        {currentMedia.folderPath && (
                          <Chip
                            size="small"
                            color="primary"
                            variant="outlined"
                            label={currentMedia.folderPath}
                          />
                        )}
                        {currentMedia.mimeType && (
                          <Chip
                            size="small"
                            variant="outlined"
                            label={getMediaKind(currentMedia.mimeType)}
                          />
                        )}
                      </Box>
                    </Box>
                  </Box>
                ) : (
                  <Box
                    display="flex"
                    alignItems="center"
                    justifyContent="center"
                    style={{
                      minHeight: 180,
                      borderRadius: 14,
                      border: "1px dashed #b6c2cf",
                      background: "#fff",
                      textAlign: "center",
                      padding: 24,
                    }}
                  >
                    <Typography variant="body2" color="textSecondary">
                      Esta resposta pode ser só texto, ou texto + mídia.
                    </Typography>
                  </Box>
                )}

                <Box mt={2}>
                  <Tooltip title="As mídias escolhidas aqui ficam prontas para uso rápido no atendimento.">
                    <Typography variant="caption" color="textSecondary">
                      Dica: use um pipeline por campanha, etapa ou contexto de atendimento.
                    </Typography>
                  </Tooltip>
                </Box>
              </Box>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving} color="secondary">
            Cancelar
          </Button>
          <Button
            onClick={handleSave}
            color="primary"
            variant="contained"
            disabled={saving || !shortcut.trim()}
          >
            {saving ? "Salvando…" : "Salvar"}
          </Button>
        </DialogActions>
      </Dialog>

      <MediaDrivePickerModal
        open={mediaPickerOpen}
        onClose={() => setMediaPickerOpen(false)}
        allowedTypes={["image", "video", "audio", "document"]}
        title="Selecionar mídia para a resposta rápida"
        onSelect={(media) => {
          setSelectedLibraryMedia(media);
          setSelectedUploadFile(null);
          setRemoveExistingMedia(false);
        }}
      />
    </>
  );
};

export default ReplyModal;
