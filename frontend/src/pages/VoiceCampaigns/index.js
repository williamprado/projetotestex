import React, { useCallback, useEffect, useRef, useState } from "react";
import { Box, Button, CircularProgress, Dialog, DialogTitle, DialogContent, DialogActions, Chip, MenuItem, Paper, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from "@material-ui/core";
import api from "../../services/api";
import toastError from "../../errors/toastError";

const empty = { name: "", contactListId: "", voiceAgentId: "", scheduledAt: "", voiceConcurrency: 1, voiceMaxAttempts: 2, voiceTimezone: "America/Sao_Paulo", voiceWindowStart: "09:00", voiceWindowEnd: "18:00" };

export default function VoiceCampaigns() {
  const [records, setRecords] = useState([]); const [agents, setAgents] = useState([]); const [lists, setLists] = useState([]);
  const monitorRequest = useRef(0);
  const [monitor, setMonitor] = useState(null); const [attempts, setAttempts] = useState(null); const [monitorPage, setMonitorPage] = useState(1); const [monitorLoading, setMonitorLoading] = useState(false); const [monitorError, setMonitorError] = useState(""); const [executionEnabled, setExecutionEnabled] = useState(null);
  const [form, setForm] = useState(empty); const [editing, setEditing] = useState(null); const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [campaigns, prompts, contactLists] = await Promise.all([api.get("/voice-campaigns"), api.get("/voice-agents"), api.get("/contact-lists", { params: { pageNumber: 1 } })]);
      setExecutionEnabled(campaigns.data.executionEnabled); setRecords(campaigns.data.records || []); setAgents(prompts.data.records || prompts.data || []); setLists(contactLists.data.records || []);
    } catch (err) { toastError(err); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const save = async () => { try { if (editing) await api.put(`/voice-campaigns/${editing}`, { ...form, scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : null }); else await api.post("/voice-campaigns", { ...form, scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : null }); setEditing(null); setForm(empty); load(); } catch (err) { toastError(err); } };
  const action = async (id, value) => { try { await api.post(`/voice-campaigns/${id}/status`, { action: value }); load(); } catch (err) { toastError(err); } };
  const loadMonitor = async (record, page = 1) => {
    const request = ++monitorRequest.current;
    setMonitor(record); setMonitorPage(page); setMonitorLoading(true); setMonitorError("");
    try { const { data } = await api.get(`/voice-campaigns/${record.id}/attempts`, { params: { details: 1, pageNumber: page } }); if (request === monitorRequest.current) setAttempts(data); }
    catch (err) { if (request === monitorRequest.current) setMonitorError(err.response?.data?.error || "Não foi possível consultar a fila."); }
    finally { if (request === monitorRequest.current) setMonitorLoading(false); }
  };
  const edit = record => { setEditing(record.id); setForm({ ...empty, ...record, scheduledAt: record.scheduledAt ? new Date(new Date(record.scheduledAt).getTime() - new Date(record.scheduledAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "" }); };
  return <Box><Paper style={{ padding: 20, borderRadius: 16, marginBottom: 16 }}>
    <Typography variant="h5">Campanhas de ligação</Typography>{executionEnabled === false && <Typography color="error" role="alert">Discagem automática desabilitada no servidor. As campanhas podem ser preparadas, mas a ativação depende da configuração do worker de voz.</Typography>}<Typography color="textSecondary">Usa as mesmas listas da Central de Disparos. Ativar apenas cria tentativas idempotentes; a discagem depende do provider de telefonia configurado.</Typography>
    <Box display="grid" gridTemplateColumns="repeat(auto-fit,minmax(180px,1fr))" gridGap={12} mt={2}>
      <TextField label="Nome" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
      <TextField select label="Lista" value={form.contactListId} onChange={e => setForm({ ...form, contactListId: e.target.value })}>{lists.map(x => <MenuItem key={x.id} value={x.id}>{x.name}</MenuItem>)}</TextField>
      <TextField select label="Agente IA" value={form.voiceAgentId} onChange={e => setForm({ ...form, voiceAgentId: e.target.value })}>{agents.map(x => <MenuItem key={x.id} value={x.id}>{x.name}</MenuItem>)}</TextField>
      <TextField label="Agendar" type="datetime-local" InputLabelProps={{ shrink: true }} value={form.scheduledAt} onChange={e => setForm({ ...form, scheduledAt: e.target.value })} />
      <TextField label="Concorrência" type="number" value={form.voiceConcurrency} onChange={e => setForm({ ...form, voiceConcurrency: e.target.value })} />
      <TextField label="Tentativas" type="number" value={form.voiceMaxAttempts} onChange={e => setForm({ ...form, voiceMaxAttempts: e.target.value })} />
      <TextField label="Início" type="time" InputLabelProps={{ shrink: true }} value={form.voiceWindowStart} onChange={e => setForm({ ...form, voiceWindowStart: e.target.value })} />
      <TextField label="Fim" type="time" InputLabelProps={{ shrink: true }} value={form.voiceWindowEnd} onChange={e => setForm({ ...form, voiceWindowEnd: e.target.value })} />
    </Box><Box mt={2}><Button color="primary" variant="contained" onClick={save}>{editing ? "Salvar" : "Criar campanha"}</Button>{editing && <Button onClick={() => { setEditing(null); setForm(empty); }}>Cancelar edição</Button>}</Box>
  </Paper>
  <Paper style={{ padding: 16, borderRadius: 16 }}><Box style={{ overflowX: "auto" }}>{loading ? <CircularProgress /> : records.length === 0 ? <Typography color="textSecondary">Nenhuma campanha de ligação.</Typography> : <Table size="small"><TableHead><TableRow><TableCell>Nome</TableCell><TableCell>Status</TableCell><TableCell>Janela</TableCell><TableCell>Ações</TableCell></TableRow></TableHead><TableBody>{records.map(r => <TableRow key={r.id}><TableCell>{r.name}</TableCell><TableCell>{r.status}</TableCell><TableCell>{r.voiceWindowStart}–{r.voiceWindowEnd}</TableCell><TableCell><Button size="small" onClick={() => loadMonitor(r)}>Acompanhar</Button><Button size="small" disabled={!["INATIVA", "PROGRAMADA", "PAUSADA"].includes(r.status)} onClick={() => edit(r)}>Editar</Button><Button size="small" disabled={executionEnabled === false || !["INATIVA", "PROGRAMADA", "PAUSADA"].includes(r.status)} onClick={() => action(r.id, "activate")}>{r.status === "PAUSADA" ? "Retomar" : "Ativar"}</Button><Button size="small" disabled={r.status !== "EM_ANDAMENTO"} onClick={() => action(r.id, "pause")}>Pausar</Button><Button size="small" color="secondary" onClick={() => action(r.id, "cancel")}>Cancelar</Button></TableCell></TableRow>)}</TableBody></Table>}</Box></Paper>
    <Dialog open={!!monitor} onClose={() => setMonitor(null)} fullWidth maxWidth="md">
      <DialogTitle>Execução — {monitor?.name}</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="textSecondary">Fila real da campanha. Atualize para acompanhar eventos recebidos do provider.</Typography>
        {monitorLoading ? <CircularProgress size={24} /> : monitorError ? <Typography color="error" role="alert">{monitorError}</Typography> : attempts && <>
          <Box display="flex" flexWrap="wrap" gridGap={8} my={2}>{Object.entries(attempts.summary || {}).map(([status, count]) => <Chip key={status} label={`${status}: ${count}`} />)}<Chip label={`Total: ${attempts.total}`} /></Box>
          {!attempts.total ? <Typography color="textSecondary">Nenhum contato enfileirado. A ativação considera consentimento de voz e bloqueios.</Typography> : <Box style={{ overflowX: "auto" }}><Table size="small"><TableHead><TableRow>{["Contato", "Estado", "Tentativas", "Próxima tentativa", "Motivo técnico"].map(label => <TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{(attempts.records || []).map(item => <TableRow key={item.id}><TableCell>{item.contactListItem?.name || "Contato indisponível"}<Typography variant="caption" display="block">{item.contactListItem?.number}</Typography></TableCell><TableCell>{item.status}</TableCell><TableCell>{item.attempt}</TableCell><TableCell>{item.nextAttemptAt ? new Date(item.nextAttemptAt).toLocaleString("pt-BR") : "—"}</TableCell><TableCell>{item.lastErrorCode || "—"}</TableCell></TableRow>)}</TableBody></Table></Box>}
          <Box mt={2}><Button disabled={monitorPage <= 1} onClick={() => loadMonitor(monitor, monitorPage - 1)}>Anterior</Button><Typography component="span">Página {monitorPage}</Typography><Button disabled={!attempts.hasMore} onClick={() => loadMonitor(monitor, monitorPage + 1)}>Próxima</Button></Box>
        </>}
      </DialogContent><DialogActions><Button onClick={() => setMonitor(null)}>Fechar</Button><Button color="primary" disabled={monitorLoading} onClick={() => loadMonitor(monitor, monitorPage)}>Atualizar fila</Button></DialogActions>
    </Dialog>
  </Box>;
}
