import React, { useEffect, useState } from "react";
import {
  Grid,
  Paper,
  Typography,
  Box,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Chip
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import WhatshotIcon from "@material-ui/icons/Whatshot";
import AssessmentIcon from "@material-ui/icons/Assessment";
import PsychologyIcon from "@mui/icons-material/Psychology";
import StarsIcon from "@material-ui/icons/Stars";
import Chart from "react-apexcharts";
import api from "../../services/api";

const useStyles = makeStyles(theme => ({
  kpiCard: {
    padding: theme.spacing(2.5),
    borderRadius: 14,
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    boxShadow: "0 4px 12px rgba(0,0,0,0.04)"
  },
  kpiTitle: {
    fontSize: "0.85rem",
    fontWeight: 700,
    color: "#64748b",
    textTransform: "uppercase"
  },
  kpiValue: {
    fontSize: "2rem",
    fontWeight: 800,
    color: "#0f172a",
    marginTop: 4
  },
  paper: {
    padding: theme.spacing(2.5),
    borderRadius: 14,
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0"
  }
}));

const AiAnalyticsTab = ({ dateStart, dateEnd }) => {
  const classes = useStyles();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);

  const fetchAnalytics = async () => {
    setLoading(true);
    try {
      const response = await api.get("/ai-analytics/workspace", {
        params: { startDate: dateStart, endDate: dateEnd }
      });
      setData(response.data);
    } catch (err) {
      console.error("Erro ao buscar dados do AI Analytics:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, [dateStart, dateEnd]);

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" p={4}>
        <CircularProgress />
      </Box>
    );
  }

  if (!data) {
    return <Typography color="textSecondary">Sem dados de inteligência artificial disponíveis para este período.</Typography>;
  }

  const chartOptions = {
    labels: ["Quente (Score 70+)", "Morno (Score 40-69)", "Frio (Score <40)"],
    colors: ["#ef4444", "#f59e0b", "#3b82f6"],
    legend: { position: "bottom" },
    dataLabels: { enabled: true }
  };

  const chartSeries = [
    data.leadDistribution.hot,
    data.leadDistribution.warm,
    data.leadDistribution.cold
  ];

  return (
    <Grid container spacing={3}>
      {/* KPI 1: Total Análises */}
      <Grid item xs={12} sm={6} md={3}>
        <Paper className={classes.kpiCard}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography className={classes.kpiTitle}>Análises Realizadas</Typography>
            <PsychologyIcon style={{ color: "#10b981", fontSize: 32 }} />
          </Box>
          <Typography className={classes.kpiValue}>{data.totalAnalyses}</Typography>
        </Paper>
      </Grid>

      {/* KPI 2: Lead Score Médio */}
      <Grid item xs={12} sm={6} md={3}>
        <Paper className={classes.kpiCard}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography className={classes.kpiTitle}>Score Médio</Typography>
            <StarsIcon style={{ color: "#6366f1", fontSize: 32 }} />
          </Box>
          <Typography className={classes.kpiValue}>{data.avgScore}/100</Typography>
        </Paper>
      </Grid>

      {/* KPI 3: Leads Quentes */}
      <Grid item xs={12} sm={6} md={3}>
        <Paper className={classes.kpiCard}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography className={classes.kpiTitle}>Leads Quentes</Typography>
            <WhatshotIcon style={{ color: "#ef4444", fontSize: 32 }} />
          </Box>
          <Typography className={classes.kpiValue}>{data.leadDistribution.hot}</Typography>
        </Paper>
      </Grid>

      {/* KPI 4: Créditos Consumidos */}
      <Grid item xs={12} sm={6} md={3}>
        <Paper className={classes.kpiCard}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography className={classes.kpiTitle}>Créditos IA</Typography>
            <AssessmentIcon style={{ color: "#059669", fontSize: 32 }} />
          </Box>
          <Typography className={classes.kpiValue}>{data.totalCredits}</Typography>
        </Paper>
      </Grid>

      {/* Gráfico Distribuição de Lead Score */}
      <Grid item xs={12} md={6}>
        <Paper className={classes.paper}>
          <Typography variant="h6" style={{ fontWeight: 800, marginBottom: 16 }}>
            Distribuição da Qualificação de Leads
          </Typography>
          <Chart options={chartOptions} series={chartSeries} type="donut" height={280} />
        </Paper>
      </Grid>

      {/* Distribuição de Sentimentos */}
      <Grid item xs={12} md={6}>
        <Paper className={classes.paper}>
          <Typography variant="h6" style={{ fontWeight: 800, marginBottom: 16 }}>
            Análise de Sentimento do Cliente
          </Typography>
          <Box display="flex" flexDirection="column" gap={2} mt={2}>
            <Box display="flex" justifyContent="space-between" p={1.5} style={{ backgroundColor: "#f0fdf4", borderRadius: 8 }}>
              <Typography style={{ fontWeight: 700, color: "#166534" }}>😊 Positivo</Typography>
              <Typography style={{ fontWeight: 800, color: "#166534" }}>{data.sentimentDistribution.positive}</Typography>
            </Box>
            <Box display="flex" justifyContent="space-between" p={1.5} style={{ backgroundColor: "#f8fafc", borderRadius: 8 }}>
              <Typography style={{ fontWeight: 700, color: "#475569" }}>😐 Neutro</Typography>
              <Typography style={{ fontWeight: 800, color: "#475569" }}>{data.sentimentDistribution.neutral}</Typography>
            </Box>
            <Box display="flex" justifyContent="space-between" p={1.5} style={{ backgroundColor: "#fef2f2", borderRadius: 8 }}>
              <Typography style={{ fontWeight: 700, color: "#991b1b" }}>🙁 Negativo</Typography>
              <Typography style={{ fontWeight: 800, color: "#991b1b" }}>{data.sentimentDistribution.negative}</Typography>
            </Box>
          </Box>
        </Paper>
      </Grid>

      {/* Tabela Recentes */}
      <Grid item xs={12}>
        <Paper className={classes.paper}>
          <Typography variant="h6" style={{ fontWeight: 800, marginBottom: 16 }}>
            Últimos Leads Analisados
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell style={{ fontWeight: 700 }}>Cliente</TableCell>
                <TableCell style={{ fontWeight: 700 }}>Ticket</TableCell>
                <TableCell style={{ fontWeight: 700 }}>Lead Score</TableCell>
                <TableCell style={{ fontWeight: 700 }}>Intenção Principal</TableCell>
                <TableCell style={{ fontWeight: 700 }}>Próxima Ação</TableCell>
                <TableCell style={{ fontWeight: 700 }}>Data</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.recentAnalyses.map(row => (
                <TableRow key={row.id}>
                  <TableCell style={{ fontWeight: 600 }}>{row.ticket?.contact?.name || `Contato #${row.contactId}`}</TableCell>
                  <TableCell>#{row.ticketId}</TableCell>
                  <TableCell>
                    <Chip
                      label={`${row.score}/100 (${row.classification.toUpperCase()})`}
                      size="small"
                      style={{
                        backgroundColor: row.classification === "hot" ? "#fee2e2" : row.classification === "warm" ? "#fef3c7" : "#e0f2fe",
                        color: row.classification === "hot" ? "#991b1b" : row.classification === "warm" ? "#92400e" : "#075985",
                        fontWeight: 800
                      }}
                    />
                  </TableCell>
                  <TableCell>{row.primaryIntent || "-"}</TableCell>
                  <TableCell>{row.nextAction || "-"}</TableCell>
                  <TableCell>{new Date(row.createdAt).toLocaleDateString()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      </Grid>
    </Grid>
  );
};

export default AiAnalyticsTab;
