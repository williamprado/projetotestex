import React, { useCallback, useEffect, useRef, useState } from "react";
import { Box, Button, CircularProgress, Grid, MenuItem, Paper, TextField, Typography } from "@material-ui/core";
import api from "../../services/api";
import { listVoiceAgents } from "../../services/voiceCenter";

const Card = ({ label, value, hint }) => <Paper variant="outlined" style={{ padding: 16, borderRadius: 12, height: "100%" }}><Typography color="textSecondary" variant="caption">{label}</Typography><Typography variant="h5" style={{ fontWeight: 700 }}>{value == null ? "Indisponível" : value}</Typography>{hint && <Typography variant="caption" color="textSecondary">{hint}</Typography>}</Paper>;
const percent = value => value == null ? null : `${(value * 100).toFixed(1)}%`;
const duration = value => value == null ? null : `${Math.floor(value / 60)} min ${value % 60} s`;
const localDay = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export default function VoiceDashboard() {
  const [filters, setFilters] = useState(() => ({ startDate: localDay(new Date(Date.now() - 30 * 86400000)), endDate: localDay(new Date()), agentId: "", campaignId: "", provider: "" }));
  const [data, setData] = useState(null), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [agents, setAgents] = useState([]), [campaigns, setCampaigns] = useState([]), [optionsError, setOptionsError] = useState("");
  const [providers, setProviders] = useState([]);
  const requestRef = useRef(0);
  const load = useCallback(async values => {
    const request = ++requestRef.current;
    setLoading(true); setError("");
    try {
      // Send the complete selected days in the operator's local timezone.
      const params = { ...values, startDate: new Date(`${values.startDate}T00:00:00`).toISOString(), endDate: new Date(`${values.endDate}T23:59:59.999`).toISOString() };
      const response = await api.get("/voice-dashboard", { params });
      if (request !== requestRef.current) return;
      setData(response.data);
      setProviders(current => Array.from(new Set([...current, ...Object.keys(response.data.ai?.providers || {})])));
    } catch (err) { if (request === requestRef.current) setError(err.response?.data?.error || "Não foi possível carregar as métricas. Tente atualizar o painel."); }
    finally { if (request === requestRef.current) setLoading(false); }
  }, []);
  const loadOptions = async () => {
    setOptionsError("");
    const results = await Promise.allSettled([listVoiceAgents(), api.get("/voice-campaigns", { params: { limit: 100 } })]);
    if (results[0].status === "fulfilled") setAgents(results[0].value); else setOptionsError("Não foi possível carregar os filtros de agentes/campanhas.");
    if (results[1].status === "fulfilled") setCampaigns(results[1].value.data.records || []); else setOptionsError("Não foi possível carregar os filtros de agentes/campanhas.");
  };
  useEffect(() => { load(filters); loadOptions(); return () => { requestRef.current++; }; }, [load]); // Apply filters explicitly, without queries per keystroke.
  const set = key => event => setFilters(current => ({ ...current, [key]: event.target.value }));
  const valid = filters.startDate && filters.endDate && filters.startDate <= filters.endDate;
  const metrics = data ? [
    ["Chamadas", data.calls.total], ["Atendidas", data.calls.answered], ["Taxa de atendimento", data.calls.total ? percent(data.calls.answered / data.calls.total) : null],
    ["Falhas", data.calls.failed], ["Recebidas", data.calls.inbound], ["Realizadas", data.calls.outbound], ["Não atendidas", data.calls.unanswered], ["Ocupadas", data.calls.busy],
    ["Tempo total", duration(data.calls.durationTotalSeconds)], ["Duração média", duration(data.calls.durationAverageSeconds)], ["Chamadas com IA", data.ai.calls],
    ["Agendamentos por IA", data.ai.appointments], ["Conclusão da IA", percent(data.ai.completionRate)], ["Encaminhamentos humanos", data.ai.handoffs],
  ] : [];
  return <Box>
    <Paper style={{ padding: 24, borderRadius: 16, marginBottom: 16 }}>
      <Typography variant="h5" style={{ fontWeight: 800 }}>Dashboard de chamadas</Typography>
      <Typography color="textSecondary">Acompanhe atendimento, falhas e agendamentos. Conversão comercial é registrada no histórico e não é inferida pelo fim da chamada.</Typography>
      <Grid container spacing={2} style={{ marginTop: 8 }}>
        <Grid item xs={6} md={2}><TextField fullWidth size="small" variant="outlined" label="Início" type="date" InputLabelProps={{ shrink: true }} value={filters.startDate} onChange={set("startDate")} /></Grid>
        <Grid item xs={6} md={2}><TextField fullWidth size="small" variant="outlined" label="Fim" type="date" InputLabelProps={{ shrink: true }} value={filters.endDate} onChange={set("endDate")} /></Grid>
        <Grid item xs={12} md={3}><TextField fullWidth select size="small" variant="outlined" label="Agente" value={filters.agentId} onChange={set("agentId")}><MenuItem value="">Todos os agentes</MenuItem>{agents.map(agent => <MenuItem key={agent.id} value={agent.id}>{agent.name}</MenuItem>)}</TextField></Grid>
        <Grid item xs={12} md={3}><TextField fullWidth select size="small" variant="outlined" label="Campanha" value={filters.campaignId} onChange={set("campaignId")}><MenuItem value="">Todas as campanhas</MenuItem>{campaigns.map(campaign => <MenuItem key={campaign.id} value={campaign.id}>{campaign.name}</MenuItem>)}</TextField></Grid>
        <Grid item xs={12} md={2}><TextField fullWidth select size="small" variant="outlined" label="Provider de voz" value={filters.provider} onChange={set("provider")}><MenuItem value="">Todos</MenuItem>{providers.map(provider => <MenuItem key={provider} value={provider}>{provider}</MenuItem>)}</TextField></Grid>
      </Grid>
      <Box mt={2} display="flex" alignItems="center" gridGap={16}><Button variant="contained" color="primary" disabled={loading || !valid} onClick={() => load(filters)}>Aplicar filtros</Button><Typography variant="caption" color={valid ? "textSecondary" : "error"}>{valid ? `Fuso: ${Intl.DateTimeFormat().resolvedOptions().timeZone}. Testes de agente não entram nos indicadores.` : "Selecione um período válido."}</Typography></Box>
      {optionsError && <Box mt={2}><Typography color="error">{optionsError}</Typography><Button onClick={loadOptions}>Recarregar seletores</Button></Box>}
    </Paper>
    {loading ? <Box p={3} role="status"><CircularProgress size={24} /><Typography>Carregando indicadores…</Typography></Box> : error ? <Paper style={{ padding: 24 }} role="alert"><Typography color="error">{error}</Typography><Button color="primary" onClick={() => load(filters)}>Tentar novamente</Button></Paper> : data && <>
      {!data.calls.total && <Typography style={{ marginBottom: 16 }} color="textSecondary">Nenhuma chamada registrada neste período e com estes filtros.</Typography>}
      <Grid container spacing={2}>{metrics.map(([label, value]) => <Grid item xs={12} sm={6} lg={3} key={label}><Card label={label} value={value} /></Grid>)}</Grid>
      <Grid container spacing={2} style={{ marginTop: 8 }}>
        <Grid item xs={12} md={6}><Paper style={{ padding: 24, borderRadius: 16 }}><Typography variant="h6">Utilização por provider de voz</Typography>{Object.entries(data.ai.providers || {}).length ? Object.entries(data.ai.providers).map(([provider, total]) => <Box key={provider} display="flex" justifyContent="space-between" mt={1}><Typography>{provider}</Typography><Typography>{total} chamada(s)</Typography></Box>) : <Typography color="textSecondary">Sem chamadas com provider de IA identificado.</Typography>}</Paper></Grid>
        <Grid item xs={12} md={6}><Paper style={{ padding: 24, borderRadius: 16 }}><Typography variant="h6">Qualidade da resposta</Typography>{data.latencyMs.reason ? <Typography color="textSecondary">{data.latencyMs.reason}</Typography> : <Grid container spacing={2} style={{ marginTop: 8 }}>{[["Reconhecimento · média", data.latencyMs.stt], ["Reconhecimento · p95", data.latencyMs.sttP95], ["IA + síntese · média", data.latencyMs.llmTts], ["IA + síntese · p95", data.latencyMs.llmTtsP95], ["Primeiro áudio · média", data.latencyMs.firstAudio], ["Primeiro áudio · p95", data.latencyMs.firstAudioP95], ["Turno completo · média", data.latencyMs.turn], ["Turno completo · p95", data.latencyMs.turnP95]].map(([label, value]) => <Grid item xs={6} key={label}><Card label={label} value={value == null ? null : `${value} ms`} /></Grid>)}</Grid>}<Typography variant="caption" color="textSecondary">Amostras: {data.latencyMs.samples} · Fallback: {percent(data.latencyMs.fallbackRate) || "Indisponível"}. p95 representa o limite abaixo do qual ficaram 95% das amostras disponíveis.</Typography></Paper></Grid>
      </Grid>
      <Paper style={{ padding: 24, borderRadius: 16, marginTop: 16 }}>
        <Typography variant="h6">Latência por provider</Typography>
        <Typography variant="caption" color="textSecondary">Compare provedores no período e filtros selecionados. São métricas observadas, sem extrapolação para cargas não registradas.</Typography>
        {data.providerLatency?.length ? <Box mt={2} style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}><thead><tr>{["Provider", "Amostras", "Primeiro áudio · média / p95", "Turno · média / p95", "Fallbacks"].map(label => <th key={label} style={{ padding: 10, borderBottom: "1px solid #ddd" }}>{label}</th>)}</tr></thead><tbody>{data.providerLatency.map(row => <tr key={row.provider}><td style={{ padding: 10 }}>{row.provider}</td><td style={{ padding: 10 }}>{row.samples}</td><td style={{ padding: 10 }}>{row.firstAudioAverage == null ? "—" : `${row.firstAudioAverage} / ${row.firstAudioP95 ?? "—"} ms`}</td><td style={{ padding: 10 }}>{row.turnAverage == null ? "—" : `${row.turnAverage} / ${row.turnP95 ?? "—"} ms`}</td><td style={{ padding: 10 }}>{row.fallbacks}</td></tr>)}</tbody></table></Box> : <Typography color="textSecondary" style={{ marginTop: 12 }}>Sem amostras de latência por provider neste período.</Typography>}
      </Paper>
    </>}
  </Box>;
}
