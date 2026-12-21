import React, { useState, useEffect } from "react";
import {
  Box,
  Card,
  CardContent,
  Typography,
  Chip,
  Button,
  CircularProgress,
  Divider,
  Tooltip
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import WhatshotIcon from "@material-ui/icons/Whatshot";
import AssessmentIcon from "@material-ui/icons/Assessment";
import CheckCircleOutlineIcon from "@material-ui/icons/CheckCircleOutline";
import RefreshIcon from "@material-ui/icons/Refresh";
import api from "../../services/api";
import { toast } from "react-toastify";

const useStyles = makeStyles(theme => ({
  card: {
    borderRadius: 14,
    boxShadow: "0 4px 14px rgba(0,0,0,0.06)",
    border: "1px solid #e2e8f0",
    backgroundColor: "#ffffff",
    marginBottom: theme.spacing(2)
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: theme.spacing(1.5)
  },
  scoreBadgeHot: {
    backgroundColor: "#ffe4e6",
    color: "#e11d48",
    fontWeight: 800,
    borderRadius: 8
  },
  scoreBadgeWarm: {
    backgroundColor: "#fef3c7",
    color: "#d97706",
    fontWeight: 800,
    borderRadius: 8
  },
  scoreBadgeCold: {
    backgroundColor: "#e0f2fe",
    color: "#0284c7",
    fontWeight: 800,
    borderRadius: 8
  },
  sectionTitle: {
    fontSize: "0.75rem",
    fontWeight: 700,
    textTransform: "uppercase",
    color: "#64748b",
    marginBottom: 4
  },
  chip: {
    margin: "2px",
    fontSize: "0.75rem",
    height: 24
  },
  nextActionButton: {
    marginTop: theme.spacing(1),
    borderRadius: 8,
    textTransform: "none",
    fontWeight: 700,
    backgroundColor: "#059669",
    color: "#fff",
    "&:hover": {
      backgroundColor: "#047857"
    }
  }
}));

const LeadIntelligenceCard = ({ ticketId, onApplyTag }) => {
  const classes = useStyles();
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState(null);

  const fetchAnalysis = async () => {
    if (!ticketId) return;
    setLoading(true);
    try {
      const { data } = await api.get(`/tickets/${ticketId}/analysis`);
      setAnalysis(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleRunAnalysis = async (force = false) => {
    if (!ticketId) return;
    setAnalyzing(true);
    try {
      const { data } = await api.post(`/tickets/${ticketId}/analyze-conversation`, {
        forceReanalysis: force
      });
      setAnalysis(data);
      toast.success("Inteligência de conversa atualizada!");
    } catch (err) {
      const detail = err.response?.data?.error || err.response?.data?.message;
      toast.error(typeof detail === "string" ? detail : "Erro ao analisar conversa.");
    } finally {
      setAnalyzing(false);
    }
  };

  useEffect(() => {
    fetchAnalysis();
  }, [ticketId]);

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" p={2}>
        <CircularProgress size={24} />
      </Box>
    );
  }

  if (!analysis) {
    return (
      <Card className={classes.card}>
        <CardContent>
          <Box display="flex" alignItems="center" justifyContent="space-between">
            <Typography variant="subtitle2" style={{ fontWeight: 700, color: "#1e293b" }}>
              <AssessmentIcon style={{ verticalAlign: "middle", marginRight: 6, color: "#10b981" }} />
              Inteligência de Conversa
            </Typography>
            <Button
              size="small"
              variant="outlined"
              color="primary"
              disabled={analyzing}
              onClick={() => handleRunAnalysis(true)}
              style={{ borderRadius: 8, textTransform: "none" }}
            >
              {analyzing ? <CircularProgress size={16} /> : "Analisar Lead"}
            </Button>
          </Box>
          <Typography variant="caption" color="textSecondary" style={{ display: "block", marginTop: 8 }}>
            Clique acima para analisar o engajamento, Lead Score e intenção do cliente via IA.
          </Typography>
        </CardContent>
      </Card>
    );
  }

  const isHot = analysis.classification === "hot";
  const isWarm = analysis.classification === "warm";

  const badgeClass = isHot
    ? classes.scoreBadgeHot
    : isWarm
    ? classes.scoreBadgeWarm
    : classes.scoreBadgeCold;

  const labelText = isHot
    ? `🔥 Lead Quente (${analysis.score}/100)`
    : isWarm
    ? `🟡 Lead Morno (${analysis.score}/100)`
    : `🔵 Lead Frio (${analysis.score}/100)`;

  return (
    <Card className={classes.card}>
      <CardContent style={{ padding: 16 }}>
        {/* Header */}
        <Box className={classes.header}>
          <Typography variant="subtitle2" style={{ fontWeight: 800, color: "#0f172a" }}>
            <AssessmentIcon style={{ verticalAlign: "middle", marginRight: 6, color: "#059669" }} />
            Lead Intelligence
          </Typography>
          <Box display="flex" alignItems="center" gap={1}>
            <Chip label={labelText} size="small" className={badgeClass} />
            <Tooltip title="Reanalisar conversa com IA">
              <Button
                size="small"
                onClick={() => handleRunAnalysis(true)}
                disabled={analyzing}
                style={{ minWidth: 32, padding: 4 }}
              >
                {analyzing ? <CircularProgress size={16} /> : <RefreshIcon fontSize="small" />}
              </Button>
            </Tooltip>
          </Box>
        </Box>

        {/* Resumo */}
        <Box mb={1.5}>
          <Typography className={classes.sectionTitle}>Resumo da Conversa</Typography>
          <Typography variant="body2" style={{ color: "#334155", fontSize: "0.85rem", lineHeight: 1.4 }}>
            {analysis.summary}
          </Typography>
        </Box>

        {/* Intenção Principal */}
        {analysis.primaryIntent && (
          <Box mb={1.5}>
            <Typography className={classes.sectionTitle}>Intenção Detectada</Typography>
            <Typography variant="body2" style={{ fontWeight: 600, color: "#1e293b", fontSize: "0.85rem" }}>
              {analysis.primaryIntent}
            </Typography>
          </Box>
        )}

        {/* Próxima Ação */}
        {analysis.nextAction && (
          <Box mb={1.5} style={{ backgroundColor: "#f0fdf4", padding: 10, borderRadius: 8, border: "1px solid #bbf7d0" }}>
            <Typography className={classes.sectionTitle} style={{ color: "#166534" }}>
              Próxima Ação Recomendada
            </Typography>
            <Typography variant="body2" style={{ fontWeight: 700, color: "#15803d", fontSize: "0.85rem" }}>
              {analysis.nextAction}
            </Typography>
          </Box>
        )}

        {/* Interesses & Objeções */}
        {Array.isArray(analysis.interests) && analysis.interests.length > 0 && (
          <Box mb={1}>
            <Typography className={classes.sectionTitle}>Interesses</Typography>
            <Box display="flex" flexWrap="wrap">
              {analysis.interests.map((item, idx) => (
                <Chip key={idx} label={item} size="small" variant="outlined" color="primary" className={classes.chip} />
              ))}
            </Box>
          </Box>
        )}

        {Array.isArray(analysis.objections) && analysis.objections.length > 0 && (
          <Box mb={1}>
            <Typography className={classes.sectionTitle} style={{ color: "#991b1b" }}>Objeções Detectadas</Typography>
            <Box display="flex" flexWrap="wrap">
              {analysis.objections.map((item, idx) => (
                <Chip key={idx} label={item} size="small" style={{ backgroundColor: "#fee2e2", color: "#991b1b" }} className={classes.chip} />
              ))}
            </Box>
          </Box>
        )}

        {/* Tags Sugeridas */}
        {Array.isArray(analysis.suggestedTags) && analysis.suggestedTags.length > 0 && (
          <Box mt={1.5}>
            <Typography className={classes.sectionTitle}>Tags Sugeridas</Typography>
            <Box display="flex" flexWrap="wrap">
              {analysis.suggestedTags.map((tag, idx) => (
                <Chip
                  key={idx}
                  label={`+ ${tag}`}
                  size="small"
                  clickable
                  onClick={() => onApplyTag && onApplyTag(tag)}
                  style={{ backgroundColor: "#e0e7ff", color: "#3730a3", fontWeight: 600 }}
                  className={classes.chip}
                />
              ))}
            </Box>
          </Box>
        )}
      </CardContent>
    </Card>
  );
};

export default LeadIntelligenceCard;
