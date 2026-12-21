import React, { useCallback, useEffect, useState } from "react";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography
} from "@material-ui/core";
import AddIcon from "@material-ui/icons/Add";
import SendIcon from "@material-ui/icons/Send";
import LinkIcon from "@material-ui/icons/Link";
import FileCopyIcon from "@material-ui/icons/FileCopy";
import AutorenewIcon from "@material-ui/icons/Autorenew";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import FaturaModal from "../FaturaModal";

const STATUS_STYLE = {
  aberta: { label: "Aberta", style: { backgroundColor: "#dbeafe", color: "#1d4ed8" } },
  paga: { label: "Paga", style: { backgroundColor: "#dcfce7", color: "#166534" } },
  vencida: { label: "Vencida", style: { backgroundColor: "#fee2e2", color: "#b91c1c" } },
  cancelada: { label: "Cancelada", style: { backgroundColor: "#f3f4f6", color: "#6b7280" } }
};

const formatBRL = value =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const formatDate = value =>
  value ? new Date(`${String(value).substring(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "-";

// Mensagem de cobrança pré-programada (o usuário edita ou gera com IA)
const buildDefaultMessage = (lead, fatura) =>
  `Olá {nome}! Tudo bem? 😊\n\n` +
  `Sua fatura "${fatura.descricao}" no valor de ${formatBRL(fatura.valor)} ` +
  `vence em ${formatDate(fatura.dataVencimento)}.\n\n` +
  (fatura.paymentLink
    ? `Para pagar é só acessar o link abaixo (Pix ou cartão):\n${fatura.paymentLink}\n\n`
    : "") +
  `Qualquer dúvida estou à disposição!`;

// Sub-modal de ENVIO da fatura: escolhe a conexão, edita/gera a mensagem com
// IA (Copiloto — consome os créditos do plano), anexa mídia e agenda. O envio
// entra na fila de DISPAROS via /quick-send/campaign (modo single).
const FaturaEnvioModal = ({ open, onClose, lead, fatura }) => {
  const [whatsapps, setWhatsapps] = useState([]);
  const [whatsappId, setWhatsappId] = useState("");
  const [message, setMessage] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [mediaFile, setMediaFile] = useState(null);
  const [sending, setSending] = useState(false);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMessage(buildDefaultMessage(lead, fatura));
    setScheduledAt("");
    setMediaFile(null);
    (async () => {
      try {
        const { data } = await api.get("/whatsapp", { params: { session: 0 } });
        const list = Array.isArray(data) ? data : [];
        setWhatsapps(list);
        const connected = list.find(w => w.status === "CONNECTED");
        setWhatsappId(connected ? String(connected.id) : list[0] ? String(list[0].id) : "");
      } catch (err) {
        toastError(err);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleGenerateWithAI = async () => {
    setGenerating(true);
    try {
      const prompt =
        `Escreva UMA mensagem de cobrança amigável e profissional em português do Brasil ` +
        `para enviar por WhatsApp ao cliente "${lead?.name || "cliente"}" sobre a fatura ` +
        `"${fatura.descricao}" de ${formatBRL(fatura.valor)} com vencimento em ` +
        `${formatDate(fatura.dataVencimento)}.` +
        (fatura.paymentLink ? ` Inclua o link de pagamento: ${fatura.paymentLink}.` : "") +
        ` Use {nome} como variável do nome do cliente. Responda SOMENTE com o texto da mensagem, sem explicações.`;

      const { data } = await api.post("/ai-copilot/chat", {
        message: prompt,
        screenContext: { leadId: lead?.id || null }
      });
      const reply = data?.reply || data?.content || data?.message;
      if (reply) {
        setMessage(String(reply).trim());
        toast.success("Mensagem gerada com IA.");
      } else {
        toast.info("A IA não retornou uma mensagem. Tente novamente.");
      }
    } catch (err) {
      if (err?.response?.status === 402) {
        toast.error("Créditos de IA insuficientes para gerar a mensagem.");
      } else {
        toastError(err);
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleSend = async () => {
    if (!whatsappId) {
      toast.error("Selecione a conexão para o envio.");
      return;
    }
    if (!message.trim() && !mediaFile) {
      toast.error("Escreva a mensagem da cobrança.");
      return;
    }
    if (!lead?.phone) {
      toast.error("O lead não possui telefone cadastrado.");
      return;
    }

    setSending(true);
    try {
      const formData = new FormData();
      formData.append("campaignName", `Cobrança Fatura #${fatura.id} - ${lead.name || lead.phone}`);
      formData.append("recipientMode", "single");
      formData.append("number", String(lead.phone));
      formData.append("name", String(lead.name || lead.phone));
      formData.append("leadId", String(lead.id));
      formData.append("whatsappId", String(whatsappId));
      formData.append("messageType", "text");
      formData.append("message", message);
      formData.append("sendNow", scheduledAt ? "false" : "true");
      if (scheduledAt) {
        formData.append("scheduledAt", new Date(scheduledAt).toISOString());
      }
      if (mediaFile) {
        formData.append("medias", mediaFile);
      }

      await api.post("/quick-send/campaign", formData, {
        headers: { "Content-Type": "multipart/form-data" }
      });

      toast.success(
        scheduledAt
          ? "Cobrança agendada! Acompanhe na aba Disparos."
          : "Cobrança enviada para a fila de Disparos."
      );
      onClose();
    } catch (err) {
      toastError(err);
    } finally {
      setSending(false);
    }
  };

  if (!fatura) return null;

  return (
    <Dialog open={open} onClose={sending ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Enviar fatura #{fatura.id}</DialogTitle>
      <DialogContent dividers>
        <TextField
          select
          margin="dense"
          label="Conexão (WhatsApp)"
          fullWidth
          value={whatsappId}
          onChange={event => setWhatsappId(event.target.value)}
        >
          {whatsapps.map(whatsapp => (
            <MenuItem key={whatsapp.id} value={String(whatsapp.id)}>
              {whatsapp.name} {whatsapp.status === "CONNECTED" ? "🟢" : "🔴"}
            </MenuItem>
          ))}
        </TextField>

        <Box display="flex" alignItems="center" justifyContent="space-between" mt={1}>
          <Typography variant="subtitle2">Mensagem de cobrança</Typography>
          <Button
            size="small"
            color="primary"
            startIcon={generating ? <CircularProgress size={14} /> : <AutorenewIcon />}
            onClick={handleGenerateWithAI}
            disabled={generating}
          >
            {generating ? "Gerando..." : "Gerar com IA"}
          </Button>
        </Box>
        <TextField
          margin="dense"
          fullWidth
          multiline
          rows={7}
          value={message}
          onChange={event => setMessage(event.target.value)}
          helperText="Variáveis disponíveis: {nome}, {saudacao} — substituídas no envio."
        />

        <Box mt={1}>
          <Typography variant="subtitle2" gutterBottom>
            Mídia (opcional)
          </Typography>
          <input
            type="file"
            onChange={event => setMediaFile(event.target.files?.[0] || null)}
          />
        </Box>

        <TextField
          margin="dense"
          label="Agendar envio (vazio = enviar agora)"
          type="datetime-local"
          fullWidth
          InputLabelProps={{ shrink: true }}
          value={scheduledAt}
          onChange={event => setScheduledAt(event.target.value)}
          style={{ marginTop: 16 }}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={sending}>
          Cancelar
        </Button>
        <Button
          onClick={handleSend}
          color="primary"
          variant="contained"
          disabled={sending}
          startIcon={sending ? <CircularProgress size={14} style={{ color: "#fff" }} /> : <SendIcon />}
        >
          {sending ? "Enviando..." : scheduledAt ? "Agendar envio" : "Enviar agora"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

// Aba FATURAS do card do lead: lista as faturas do lead (com link), permite
// gerar nova fatura (modal universal) e enviar a cobrança pela aba Disparos.
const LeadFaturasTab = ({ lead }) => {
  const [faturas, setFaturas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [faturaModalOpen, setFaturaModalOpen] = useState(false);
  const [envioFatura, setEnvioFatura] = useState(null);

  const loadFaturas = useCallback(async () => {
    if (!lead?.id) return;
    setLoading(true);
    try {
      const { data } = await api.get("/financeiro/faturas", {
        params: { leadId: lead.id, pageNumber: 1 }
      });
      setFaturas(data?.faturamentos || []);
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, [lead?.id]);

  useEffect(() => {
    loadFaturas();
  }, [loadFaturas]);

  const copyLink = link => {
    navigator.clipboard?.writeText(link);
    toast.success("Link copiado!");
  };

  return (
    <Box>
      <Box display="flex" alignItems="center" justifyContent="space-between" mb={2}>
        <Typography variant="subtitle1" style={{ fontWeight: 700 }}>
          Faturas do lead
        </Typography>
        <Button
          size="small"
          variant="contained"
          color="primary"
          startIcon={<AddIcon />}
          onClick={() => setFaturaModalOpen(true)}
        >
          Gerar fatura
        </Button>
      </Box>

      {loading ? (
        <Box display="flex" justifyContent="center" p={3}>
          <CircularProgress size={24} />
        </Box>
      ) : faturas.length === 0 ? (
        <Typography variant="body2" color="textSecondary" align="center" style={{ padding: 24 }}>
          Nenhuma fatura gerada para este lead ainda.
        </Typography>
      ) : (
        <Box style={{ overflowX: "auto" }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>#</TableCell>
                <TableCell>Descrição</TableCell>
                <TableCell align="right">Valor</TableCell>
                <TableCell>Vencimento</TableCell>
                <TableCell align="center">Status</TableCell>
                <TableCell align="center">Ações</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {faturas.map(fatura => {
                const status = STATUS_STYLE[fatura.status] || STATUS_STYLE.aberta;
                return (
                  <TableRow key={fatura.id}>
                    <TableCell>{fatura.id}</TableCell>
                    <TableCell>{fatura.descricao}</TableCell>
                    <TableCell align="right">{formatBRL(fatura.valor)}</TableCell>
                    <TableCell>{formatDate(fatura.dataVencimento)}</TableCell>
                    <TableCell align="center">
                      <Chip size="small" label={status.label} style={status.style} />
                    </TableCell>
                    <TableCell align="center" style={{ whiteSpace: "nowrap" }}>
                      {fatura.paymentLink && (
                        <>
                          <Tooltip title="Abrir link de pagamento">
                            <IconButton
                              size="small"
                              onClick={() => window.open(fatura.paymentLink, "_blank", "noopener")}
                            >
                              <LinkIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Copiar link">
                            <IconButton size="small" onClick={() => copyLink(fatura.paymentLink)}>
                              <FileCopyIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </>
                      )}
                      <Tooltip title="Enviar cobrança (via Disparos)">
                        <IconButton
                          size="small"
                          style={{ color: "#0f766e" }}
                          onClick={() => setEnvioFatura(fatura)}
                        >
                          <SendIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Box>
      )}

      <FaturaModal
        open={faturaModalOpen}
        onClose={() => setFaturaModalOpen(false)}
        lead={lead}
        onSaved={() => loadFaturas()}
      />

      <FaturaEnvioModal
        open={Boolean(envioFatura)}
        onClose={() => setEnvioFatura(null)}
        lead={lead}
        fatura={envioFatura}
      />
    </Box>
  );
};

export default LeadFaturasTab;
