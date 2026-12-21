import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  MenuItem,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import AddIcon from "@material-ui/icons/Add";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import EditIcon from "@material-ui/icons/Edit";
import LockOutlinedIcon from "@material-ui/icons/LockOutlined";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import ConfirmationModal from "../ConfirmationModal";

// Configuração do Copiloto por canal: o gestor liga o Copiloto a uma conexão
// (WhatsApp, Instagram, Facebook, WhatsApp oficial) e passa a conversar com
// ele de fora da plataforma — pergunta pelo canal, recebe a resposta com os
// dados reais da operação.
//
// A lista de números autorizados é obrigatória de propósito: o Copiloto
// responde sobre funil, faturamento e desempenho da equipe, então liberar o
// canal sem restrição entregaria a operação a qualquer pessoa que mandasse
// mensagem para a conexão.

const CHANNEL_LABELS = {
  instagram: "Instagram",
  facebook: "Facebook",
  whatsapp_oficial: "WhatsApp API",
  email: "E-mail",
};

const connectionLabel = (connection) => {
  const channel = String(connection?.channel || "").toLowerCase();
  const label = CHANNEL_LABELS[channel];
  return label
    ? `${label} · ${connection?.name || "conta"}`
    : connection?.name || "Conexão";
};

const onlyDigits = (value) => String(value || "").replace(/\D/g, "");

const useStyles = makeStyles((theme) => ({
  intro: {
    fontSize: 13,
    lineHeight: 1.55,
    color: theme.palette.type === "dark" ? "rgba(255,255,255,0.7)" : "#54656f",
    marginBottom: theme.spacing(2),
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: theme.spacing(1.5),
  },
  row: {
    display: "flex",
    gap: theme.spacing(1.5),
    flexWrap: "wrap",
    "& > *": { flex: "1 1 220px" },
  },
  chips: {
    display: "flex",
    flexWrap: "wrap",
    gap: 6,
  },
  channelCard: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    borderRadius: 12,
    border: `1px solid ${
      theme.palette.type === "dark" ? "rgba(255,255,255,0.1)" : "#e5e7eb"
    }`,
    marginBottom: 8,
  },
  channelCardEditing: {
    borderColor: theme.palette.primary.main,
    boxShadow: `0 0 0 2px ${theme.palette.primary.main}22`,
  },
  hint: {
    fontSize: 12,
    color: theme.palette.type === "dark" ? "rgba(255,255,255,0.5)" : "#8696a0",
    lineHeight: 1.45,
  },
  security: {
    display: "flex",
    gap: 8,
    alignItems: "flex-start",
    padding: "10px 12px",
    borderRadius: 10,
    fontSize: 12.5,
    lineHeight: 1.45,
    background: theme.palette.type === "dark" ? "rgba(245,166,35,0.14)" : "#fff8e1",
    border: `1px solid ${
      theme.palette.type === "dark" ? "rgba(245,166,35,0.35)" : "#ffe0a3"
    }`,
    color: theme.palette.type === "dark" ? "#ffd48a" : "#8a6100",
  },
}));

const AiCopilotChannelsModal = ({ open, onClose }) => {
  const classes = useStyles();

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [channels, setChannels] = useState([]);
  const [connections, setConnections] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const formRef = useRef(null);

  const [whatsappId, setWhatsappId] = useState("");
  const [keyword, setKeyword] = useState("");
  const [numbers, setNumbers] = useState([]);
  const [numberDraft, setNumberDraft] = useState("");
  const [active, setActive] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/ai-copilot/channels");
      setChannels(Array.isArray(data?.channels) ? data.channels : []);
      setConnections(Array.isArray(data?.connections) ? data.connections : []);
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setWhatsappId("");
    setKeyword("");
    setNumbers([]);
    setNumberDraft("");
    setActive(true);
    setEditingId(null);
    load();
  }, [open, load]);

  // Editar carrega o canal no formulário. A conexão fica travada: é ela que
  // identifica o vínculo — trocá-la seria criar outro canal, não editar este.
  const startEdit = (channel) => {
    setEditingId(channel.id);
    setWhatsappId(channel.whatsappId || channel.whatsapp?.id || "");
    setNumbers(
      Array.isArray(channel.allowedNumbers)
        ? channel.allowedNumbers.map(onlyDigits).filter(Boolean)
        : []
    );
    setKeyword(channel.keyword || "");
    setActive(channel.active !== false);
    setNumberDraft("");
    // O formulário fica abaixo da lista: com mais de um canal configurado, o
    // clique no lápis não mostrava nada na área visível e parecia não ter
    // funcionado.
    window.requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setWhatsappId("");
    setNumbers([]);
    setKeyword("");
    setNumberDraft("");
    setActive(true);
  };

  const addNumber = () => {
    const digits = onlyDigits(numberDraft);
    if (digits.length < 8) {
      setNumberDraft("");
      return;
    }
    if (!numbers.includes(digits)) setNumbers((prev) => [...prev, digits]);
    setNumberDraft("");
  };

  const handleSave = async () => {
    if (!editingId && !whatsappId) {
      toast.warn("Escolha a conexão do Copiloto.");
      return;
    }
    const finalNumbers = [...numbers];
    const pending = onlyDigits(numberDraft);
    if (pending.length >= 8 && !finalNumbers.includes(pending)) {
      finalNumbers.push(pending);
    }
    if (!finalNumbers.length) {
      toast.warn("Informe ao menos um número autorizado.");
      return;
    }

    setSaving(true);
    try {
      const body = {
        allowedNumbers: finalNumbers,
        keyword: keyword.trim() || null,
        active,
      };
      // Na edição o destino é o próprio registro. Mandar para a rota de criação
      // obrigaria a reenviar a conexão, que fica travada no formulário e nem
      // sempre está na lista (conexão desconectada não é listada).
      if (editingId) {
        await api.put(`/ai-copilot/channels/${editingId}`, body);
      } else {
        await api.post("/ai-copilot/channels", {
          ...body,
          whatsappId: Number(whatsappId),
        });
      }
      toast.success(editingId ? "Canal atualizado." : "Canal do Copiloto salvo.");
      setEditingId(null);
      setWhatsappId("");
      setKeyword("");
      setNumbers([]);
      setNumberDraft("");
      await load();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/ai-copilot/channels/${deleteTarget.id}`);
      toast.success("Canal removido.");
      await load();
    } catch (err) {
      toastError(err);
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Copiloto por canal</DialogTitle>
      <DialogContent dividers>
        <Typography className={classes.intro}>
          Ligue o Copiloto a uma conexão para conversar com ele fora da
          plataforma. Você manda a pergunta pelo canal — "como está meu funil
          hoje?", "quantos atendimentos ficaram abertos?" — e ele responde ali
          mesmo, consultando os dados reais da sua operação.
        </Typography>

        {loading ? (
          <Box display="flex" justifyContent="center" py={3}>
            <CircularProgress size={24} />
          </Box>
        ) : (
          <>
            {channels.length ? (
              <>
                <Typography className={classes.hint} style={{ marginBottom: 8 }}>
                  Canais configurados
                </Typography>
                {channels.map((channel) => (
                  <div
                    key={channel.id}
                    className={`${classes.channelCard} ${
                      editingId === channel.id ? classes.channelCardEditing : ""
                    }`}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Typography style={{ fontWeight: 600, fontSize: 13.5 }}>
                        {connectionLabel(channel.whatsapp)}
                      </Typography>
                      <Typography className={classes.hint}>
                        {(channel.allowedNumbers || []).length} número(s)
                        autorizado(s)
                        {channel.keyword
                          ? ` · responde quando a mensagem começa com "${channel.keyword}"`
                          : " · responde qualquer mensagem desses números"}
                      </Typography>
                    </div>
                    <Chip
                      size="small"
                      label={channel.active ? "Ativo" : "Inativo"}
                      style={{
                        backgroundColor: channel.active ? "#dcfce7" : "#f1f5f9",
                        color: channel.active ? "#166534" : "#64748b",
                        fontWeight: 700,
                      }}
                    />
                    <Tooltip title="Editar">
                      <IconButton
                        size="small"
                        color={editingId === channel.id ? "primary" : "default"}
                        onClick={() => startEdit(channel)}
                      >
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Remover">
                      <IconButton
                        size="small"
                        onClick={() => setDeleteTarget(channel)}
                      >
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </div>
                ))}
                <Divider style={{ margin: "16px 0" }} />
              </>
            ) : null}

            <Box className={classes.form} ref={formRef}>
              {editingId ? (
                <Typography style={{ fontSize: 13, fontWeight: 700 }}>
                  Editando o canal selecionado
                </Typography>
              ) : null}

              <TextField
                select
                label="Conexão"
                variant="outlined"
                size="small"
                value={whatsappId}
                onChange={(e) => setWhatsappId(e.target.value)}
                disabled={Boolean(editingId)}
                helperText={
                  editingId
                    ? "A conexão identifica o canal e não muda na edição. Para trocar, remova e crie outro."
                    : "Por onde você vai falar com o Copiloto."
                }
              >
                <MenuItem value="">Selecione a conexão</MenuItem>
                {connections.map((connection) => (
                  <MenuItem key={connection.id} value={connection.id}>
                    {connectionLabel(connection)}
                  </MenuItem>
                ))}
              </TextField>

              <Box className={classes.row}>
                <TextField
                  label="Número autorizado (com DDI)"
                  variant="outlined"
                  size="small"
                  placeholder="5511999999999"
                  value={numberDraft}
                  onChange={(e) => setNumberDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addNumber();
                    }
                  }}
                  onBlur={addNumber}
                />
                <TextField
                  label="Palavra de ativação (opcional)"
                  variant="outlined"
                  size="small"
                  placeholder="copiloto"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  helperText="Use quando a conexão também atende clientes."
                />
              </Box>

              {numbers.length ? (
                <div className={classes.chips}>
                  {numbers.map((number) => (
                    <Chip
                      key={number}
                      size="small"
                      label={number}
                      title="Clique para corrigir este número"
                      onClick={() => {
                        // Sem isto, "editar" um número era apagar e digitar de
                        // novo: o campo nasce vazio porque a lista aceita vários.
                        setNumbers((prev) => prev.filter((item) => item !== number));
                        setNumberDraft(number);
                      }}
                      onDelete={() =>
                        setNumbers((prev) => prev.filter((item) => item !== number))
                      }
                    />
                  ))}
                </div>
              ) : null}

              <Box display="flex" alignItems="center" style={{ gap: 4 }}>
                <Switch
                  size="small"
                  color="primary"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />
                <Typography style={{ fontSize: 13 }}>Canal ativo</Typography>
              </Box>

              <div className={classes.security}>
                <LockOutlinedIcon style={{ fontSize: 17, marginTop: 1 }} />
                <span>
                  Só os números da lista falam com o Copiloto. Ele responde sobre
                  funil, faturamento e desempenho da equipe, então mensagens de
                  qualquer outro número seguem o atendimento normal, sem acesso a
                  esses dados.
                </span>
              </div>

              <Box display="flex" style={{ gap: 8 }}>
                <Button
                  variant="contained"
                  color="primary"
                  startIcon={
                    saving ? (
                      <CircularProgress size={14} style={{ color: "#fff" }} />
                    ) : (
                      <AddIcon />
                    )
                  }
                  onClick={handleSave}
                  disabled={saving}
                  style={{ textTransform: "none" }}
                >
                  {editingId ? "Salvar alterações" : "Salvar canal"}
                </Button>
                {editingId ? (
                  <Button onClick={cancelEdit} style={{ textTransform: "none" }}>
                    Cancelar edição
                  </Button>
                ) : null}
              </Box>
            </Box>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} style={{ textTransform: "none" }}>
          Fechar
        </Button>
      </DialogActions>

      <ConfirmationModal
        title="Remover canal do Copiloto"
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      >
        O Copiloto deixa de responder por esta conexão. As mensagens desses
        números voltam a seguir o atendimento normal.
      </ConfirmationModal>
    </Dialog>
  );
};

export default AiCopilotChannelsModal;
