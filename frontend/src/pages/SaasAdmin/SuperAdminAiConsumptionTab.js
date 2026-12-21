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
  Chip,
  Card,
  CardContent
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import CheckCircleIcon from "@material-ui/icons/CheckCircle";
import ErrorIcon from "@material-ui/icons/Error";
import SpeedIcon from "@material-ui/icons/Speed";
import StorageIcon from "@material-ui/icons/Storage";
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

const SuperAdminAiConsumptionTab = () => {
  const classes = useStyles();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);

  const fetchTelemetry = async () => {
    setLoading(true);
    try {
      const response = await api.get("/ai-analytics/superadmin");
      setData(response.data);
    } catch (err) {
      console.error("Erro ao carregar telemetria do Super Admin:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTelemetry();
  }, []);

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" p={4}>
        <CircularProgress />
      </Box>
    );
  }

  if (!data) {
    return <Typography color="textSecondary">Não há dados de consumo de IA registrados.</Typography>;
  }

  const providers = Object.keys(data.providerBreakdown || {});
  const providerSeries = providers.map(p => data.providerBreakdown[p].calls);

  const chartOptions = {
    labels: providers.map(p => p.toUpperCase()),
    legend: { position: "bottom" }
  };

  return (
    <Grid container spacing={3}>
      {/* KPI 1: Chamadas Totais */}
      <Grid item xs={12} sm={6} md={3}>
        <Paper className={classes.kpiCard}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography className={classes.kpiTitle}>Chamadas Totais</Typography>
            <SpeedIcon style={{ color: "#10b981", fontSize: 32 }} />
          </Box>
          <Typography className={classes.kpiValue}>{data.totalCalls}</Typography>
        </Paper>
      </Grid>

      {/* KPI 2: Taxa de Sucesso */}
      <Grid item xs={12} sm={6} md={3}>
        <Paper className={classes.kpiCard}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography className={classes.kpiTitle}>Taxa de Sucesso</Typography>
            <CheckCircleIcon style={{ color: "#059669", fontSize: 32 }} />
          </Box>
          <Typography className={classes.kpiValue}>{data.successRate}%</Typography>
        </Paper>
      </Grid>

      {/* KPI 3: Créditos Totais Consumidos */}
      <Grid item xs={12} sm={6} md={3}>
        <Paper className={classes.kpiCard}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography className={classes.kpiTitle}>Créditos Globais</Typography>
            <StorageIcon style={{ color: "#6366f1", fontSize: 32 }} />
          </Box>
          <Typography className={classes.kpiValue}>{data.totalCreditsConsumed}</Typography>
        </Paper>
      </Grid>

      {/* KPI 4: Falhas / Erros */}
      <Grid item xs={12} sm={6} md={3}>
        <Paper className={classes.kpiCard}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography className={classes.kpiTitle}>Erros / Contingência</Typography>
            <ErrorIcon style={{ color: "#ef4444", fontSize: 32 }} />
          </Box>
          <Typography className={classes.kpiValue}>{data.errorCalls}</Typography>
        </Paper>
      </Grid>

      {/* Gráfico Consumo por Provedor */}
      <Grid item xs={12} md={6}>
        <Paper className={classes.paper}>
          <Typography variant="h6" style={{ fontWeight: 800, marginBottom: 16 }}>
            Consumo por Provedor de IA
          </Typography>
          {providers.length > 0 ? (
            <Chart options={chartOptions} series={providerSeries} type="pie" height={280} />
          ) : (
            <Typography color="textSecondary">Nenhum dado por provedor.</Typography>
          )}
        </Paper>
      </Grid>

      {/* Top Empresas Consumidoras */}
      <Grid item xs={12} md={6}>
        <Paper className={classes.paper}>
          <Typography variant="h6" style={{ fontWeight: 800, marginBottom: 16 }}>
            Top 10 Empresas Consumidoras de Crédito
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell style={{ fontWeight: 700 }}>Empresa</TableCell>
                <TableCell style={{ fontWeight: 700 }}>Plano</TableCell>
                <TableCell style={{ fontWeight: 700 }}>Chamadas</TableCell>
                <TableCell style={{ fontWeight: 700 }}>Créditos</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.topCompanies.map((c, idx) => (
                <TableRow key={idx}>
                  <TableCell style={{ fontWeight: 600 }}>{c.companyName}</TableCell>
                  <TableCell>{c.planName}</TableCell>
                  <TableCell>{c.calls}</TableCell>
                  <TableCell style={{ fontWeight: 800, color: "#059669" }}>{c.credits}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      </Grid>

      {/* Log Recente */}
      <Grid item xs={12}>
        <Paper className={classes.paper}>
          <Typography variant="h6" style={{ fontWeight: 800, marginBottom: 16 }}>
            Log Global de Execução de IA
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell style={{ fontWeight: 700 }}>Empresa</TableCell>
                <TableCell style={{ fontWeight: 700 }}>Tipo de Requisição</TableCell>
                <TableCell style={{ fontWeight: 700 }}>Provedor</TableCell>
                <TableCell style={{ fontWeight: 700 }}>Modelo</TableCell>
                <TableCell style={{ fontWeight: 700 }}>Status</TableCell>
                <TableCell style={{ fontWeight: 700 }}>Créditos</TableCell>
                <TableCell style={{ fontWeight: 700 }}>Data</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.recentLogs.map(log => (
                <TableRow key={log.id}>
                  <TableCell>{log.company?.name || `Empresa #${log.companyId}`}</TableCell>
                  <TableCell style={{ fontWeight: 600 }}>{log.requestType}</TableCell>
                  <TableCell>{log.provider}</TableCell>
                  <TableCell>{log.model}</TableCell>
                  <TableCell>
                    <Chip
                      label={log.status.toUpperCase()}
                      size="small"
                      style={{
                        backgroundColor: log.status === "success" ? "#dcfce7" : "#fee2e2",
                        color: log.status === "success" ? "#166534" : "#991b1b",
                        fontWeight: 800
                      }}
                    />
                  </TableCell>
                  <TableCell>{log.creditsConsumed}</TableCell>
                  <TableCell>{new Date(log.createdAt).toLocaleString()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      </Grid>
    </Grid>
  );
};

export default SuperAdminAiConsumptionTab;
