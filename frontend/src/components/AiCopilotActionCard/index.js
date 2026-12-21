import React, { useState, useEffect } from "react";
import {
  Box,
  Typography,
  Button,
  TextField,
  MenuItem,
  CircularProgress,
  makeStyles,
} from "@material-ui/core";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import api from "../../services/api";

// Card unificado de ação proposta pelo Copiloto IA. Para ações de campanha,
// exibe seletores de CONEXÃO e AGENDAMENTO (o usuário escolhe antes de confirmar,
// evitando a campanha nascer com conexão/data "Não definido").
const CAMPAIGN_TYPES = ["create_campaign_draft", "create_campaign_from_stage"];

// Rótulo do módulo no cabeçalho do card, para o gestor saber onde a ação vai
// mexer antes de confirmar.
const TYPE_LABEL = {
  create_appointment: "Agenda",
  send_email: "E-mail",
  send_internal_chat_message: "Chat interno",
  create_recovery_campaign: "Recuperação de venda",
  create_ai_agent: "Agente de IA",
  update_ai_agent: "Agente de IA",
  create_social_post: "Postagens",
  send_whatsapp_message: "WhatsApp",
  create_campaign_draft: "Campanha",
  create_campaign_from_stage: "Campanha",
  move_lead: "Funil",
  update_lead: "Funil",
  create_lead: "Funil",
  create_automation: "Automação",
  create_routine: "Rotina",
  add_mcp_server: "Integração MCP",
  create_invoice: "Faturas",
  update_invoice_status: "Faturas",
  send_invoice_charge: "Cobrança",
  create_finance_transaction: "Gestor Financeiro",
  create_finance_category: "Gestor Financeiro",
  create_finance_goal: "Gestor Financeiro",
  create_finance_debt: "Gestor Financeiro",
};

const STATUS_LABEL = {
  executed: "Executada",
  rejected: "Rejeitada",
  failed: "Falhou",
};

const useStyles = makeStyles(() => ({
  card: {
    border: "1px solid #10b981",
    background: "rgba(16,185,129,0.08)",
    borderRadius: 12,
    padding: 12,
    marginTop: 8,
  },
  title: {
    fontSize: "0.7rem",
    fontWeight: 700,
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: "#059669",
  },
  desc: {
    fontSize: "0.85rem",
    fontWeight: 600,
    color: "inherit",
    marginTop: 2,
  },
  fields: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    marginTop: 10,
  },
  btns: {
    display: "flex",
    gap: 8,
    marginTop: 10,
  },
  confirmBtn: {
    backgroundColor: "#059669",
    color: "#fff",
    textTransform: "none",
    borderRadius: 8,
    fontSize: "0.78rem",
  },
  ignoreBtn: {
    color: "#64748b",
    textTransform: "none",
    borderRadius: 8,
    fontSize: "0.78rem",
  },
  hint: {
    fontSize: "0.7rem",
    color: "#64748b",
  },
}));

const AiCopilotActionCard = ({ action, busy, onApprove, onReject }) => {
  const classes = useStyles();
  const isCampaign = CAMPAIGN_TYPES.includes(action.type);

  const [whatsapps, setWhatsapps] = useState([]);
  const [whatsappId, setWhatsappId] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [loadingConns, setLoadingConns] = useState(false);

  useEffect(() => {
    if (!isCampaign || action.status !== "pending") return;
    let active = true;
    setLoadingConns(true);
    api
      .get("/whatsapp")
      .then(({ data }) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : [];
        setWhatsapps(list);
        // pré-seleciona a conexão padrão, se houver
        const def = list.find((w) => w.isDefault) || list[0];
        if (def) setWhatsappId((cur) => cur || def.id);
      })
      .catch(() => {})
      .finally(() => active && setLoadingConns(false));
    return () => {
      active = false;
    };
  }, [isCampaign, action.status]);

  const handleApprove = () => {
    if (isCampaign) {
      onApprove(action, {
        whatsappId: whatsappId || undefined,
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
      });
    } else {
      onApprove(action);
    }
  };

  if (action.status && action.status !== "pending") {
    const label = STATUS_LABEL[action.status] || action.status;
    const color = action.status === "executed" ? "#059669" : action.status === "failed" ? "#dc2626" : "#64748b";
    return (
      <Box className={classes.card} style={{ borderColor: color, background: "rgba(100,116,139,0.06)" }}>
        <Typography className={classes.desc}>{action.summary}</Typography>
        <Typography style={{ fontSize: "0.75rem", color, marginTop: 4 }}>
          {label}
          {action.status === "failed" && action.result?.error ? `: ${action.result.error}` : ""}
        </Typography>
      </Box>
    );
  }

  const confirmDisabled = busy || (isCampaign && !whatsappId);

  return (
    <Box className={classes.card}>
      <Typography className={classes.title}>
        Ação sugerida pela IA{TYPE_LABEL[action.type] ? ` · ${TYPE_LABEL[action.type]}` : ""}
      </Typography>
      <Typography className={classes.desc}>{action.summary}</Typography>

      {isCampaign && (
        <Box className={classes.fields}>
          <TextField
            select
            size="small"
            variant="outlined"
            label="Conexão (WhatsApp)"
            value={whatsappId}
            onChange={(e) => setWhatsappId(e.target.value)}
            disabled={busy || loadingConns}
            helperText={
              !loadingConns && whatsapps.length === 0
                ? "Nenhuma conexão encontrada"
                : "De qual número o disparo sairá"
            }
          >
            {whatsapps.map((w) => (
              <MenuItem key={w.id} value={w.id}>
                {w.name}
                {w.status && w.status !== "CONNECTED" ? ` (${w.status})` : ""}
              </MenuItem>
            ))}
          </TextField>

          <TextField
            type="datetime-local"
            size="small"
            variant="outlined"
            label="Agendamento (opcional)"
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
            disabled={busy}
            InputLabelProps={{ shrink: true }}
            helperText="Com data futura, a campanha é agendada e dispara sozinha. Em branco, fica como rascunho."
          />
        </Box>
      )}

      <Box className={classes.btns}>
        <Button
          size="small"
          variant="contained"
          className={classes.confirmBtn}
          disabled={confirmDisabled}
          onClick={handleApprove}
          startIcon={
            busy ? (
              <CircularProgress size={14} style={{ color: "#fff" }} />
            ) : (
              <CheckCircleOutlineIcon fontSize="small" />
            )
          }
        >
          Confirmar
        </Button>
        <Button
          size="small"
          className={classes.ignoreBtn}
          disabled={busy}
          onClick={() => onReject(action)}
        >
          Ignorar
        </Button>
      </Box>
    </Box>
  );
};

export default AiCopilotActionCard;
