import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  List,
  ListItem,
  ListItemText,
  Typography,
  Box,
  CircularProgress,
  Chip,
} from "@material-ui/core";
import HistoryIcon from "@material-ui/icons/History";
import api from "../../services/api";

// Histórico unificado do Copiloto IA: as conversas de TODOS os copilotos
// (página, CRM e chat) ficam na mesma base — este diálogo permite retomar
// qualquer uma delas de qualquer painel.
const AGENT_LABELS = {
  geral: "Geral",
  vendas: "Vendas",
  atendimento: "Atendimento",
  campanhas: "Campanhas",
};

const formatWhen = (value) => {
  if (!value) return "";
  try {
    return new Date(value).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
};

const AiCopilotHistoryDialog = ({ open, onClose, onSelect }) => {
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    api
      .get("/ai-copilot/conversations")
      .then(({ data }) => {
        const items = Array.isArray(data) ? data : [];
        // Conversas arquivadas ficam fora do caminho no Copiloto; o histórico
        // rápido não deve reabri-las como se fossem ativas.
        if (active) setConversations(items.filter((item) => !item.isArchived));
      })
      .catch(() => {})
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [open]);

  return (
    // z-index acima do overlay do Assistente CRM (1400), senão o diálogo
    // abre atrás do painel e fica escurecido/inclicável
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" style={{ zIndex: 2000 }}>
      <DialogTitle>
        <Box display="flex" alignItems="center" gridGap={8}>
          <HistoryIcon style={{ color: "#059669" }} />
          Histórico do Copiloto
        </Box>
      </DialogTitle>
      <DialogContent dividers style={{ padding: 0, minHeight: 200 }}>
        {loading && (
          <Box display="flex" justifyContent="center" padding={3}>
            <CircularProgress size={22} />
          </Box>
        )}
        {!loading && conversations.length === 0 && (
          <Typography
            variant="body2"
            style={{ color: "#64748b", padding: 24, textAlign: "center" }}
          >
            Nenhuma conversa anterior encontrada.
          </Typography>
        )}
        {!loading && (
          <List dense>
            {conversations.map((conversation) => (
              <ListItem
                key={conversation.id}
                button
                onClick={() => onSelect(conversation)}
              >
                <ListItemText
                  primary={conversation.title || `Conversa #${conversation.id}`}
                  secondary={formatWhen(conversation.updatedAt)}
                  primaryTypographyProps={{ noWrap: true }}
                />
                {conversation.agentKey && (
                  <Chip
                    size="small"
                    variant="outlined"
                    label={AGENT_LABELS[conversation.agentKey] || conversation.agentKey}
                  />
                )}
              </ListItem>
            ))}
          </List>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default AiCopilotHistoryDialog;
