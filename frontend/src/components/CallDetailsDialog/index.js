import React, { useEffect, useState } from "react";
import { Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Grid, MenuItem, TextField, Typography } from "@material-ui/core";
import api from "../../services/api";

const outcomes = { pending: "Não classificado", qualified: "Lead qualificado", proposal: "Proposta", sale: "Venda", not_interested: "Sem interesse", callback: "Retorno combinado", invalid_number: "Número inválido" };
const localDateTime = value => {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const text = value => typeof value === "string" ? value : value == null ? "" : JSON.stringify(value, null, 2);
const mediaUrl = value => typeof value === "string" && /^(https?:\/\/|\/(?!\/))/.test(value) ? value : "";
export default function CallDetailsDialog({ recordId, onClose, onSaved }) {
  const [record, setRecord] = useState(null), [loading, setLoading] = useState(false), [saving, setSaving] = useState(false), [error, setError] = useState("");
  const [form, setForm] = useState({ outcome: "pending", note: "", followUpAt: "", leadId: "" });
  const [search, setSearch] = useState(""), [leads, setLeads] = useState([]), [searchError, setSearchError] = useState("");
  useEffect(() => {
    if (!recordId) return undefined;
    let active = true;
    setRecord(null); setError(""); setLoading(true); setSearch(""); setSearchError(""); setLeads([]);
    api.get(`/call-records/${recordId}`).then(({ data }) => {
      if (!active) return;
      setRecord(data); const commercial = data.metadata?.commercialOutcome || {};
      setForm({ outcome: commercial.outcome || "pending", note: commercial.note || "", followUpAt: localDateTime(commercial.followUpAt), leadId: data.leadId || "" });
      setLeads(data.lead ? [data.lead] : []);
    }).catch(err => { if (active) setError(err.response?.data?.error || "Não foi possível abrir a chamada."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [recordId]);
  useEffect(() => {
    if (!recordId || search.trim().length < 2) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      api.get("/crm/leads", { params: { searchParam: search.trim(), pageNumber: 1 } }).then(({ data }) => {
        if (active) { setSearchError(""); setLeads(Array.from(new Map([...(record?.lead ? [record.lead] : []), ...(data.leads || [])].map(lead => [lead.id, lead])).values())); }
      }).catch(() => { if (active) setSearchError("Não foi possível buscar leads."); });
    }, 350);
    return () => { active = false; clearTimeout(timer); };
  }, [search, recordId, record]);
  const save = async () => {
    setSaving(true); setError("");
    try {
      const { data } = await api.put(`/call-records/${recordId}/outcome`, { ...form, leadId: form.leadId || null, followUpAt: form.followUpAt ? new Date(form.followUpAt).toISOString() : null });
      setRecord(data); onSaved?.(data); onClose();
    } catch (err) { setError(err.response?.data?.error || "Não foi possível salvar o resultado."); }
    finally { setSaving(false); }
  };
  const metadata = record?.metadata || {};
  const recording = mediaUrl(record?.recordingUrl);
  return <Dialog open={!!recordId} onClose={() => !saving && onClose()} fullWidth maxWidth="md">
    <DialogTitle>Detalhes da chamada {record ? `#${record.id}` : ""}</DialogTitle>
    <DialogContent dividers>
      {loading ? <CircularProgress size={24} /> : record && <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <Typography variant="h6">Atendimento e evidências</Typography>
          <Typography>{record.contact?.name || record.lead?.name || record.toNumber || record.fromNumber}</Typography>
          <Typography color="textSecondary">{record.provider || "Provider não identificado"} · {record.status} · {record.duration || 0} s</Typography>
          <Typography variant="body2">Responsável: {record.user?.name || (metadata.voiceAgentId ? `Agente de IA #${metadata.voiceAgentId}` : "Não identificado")}</Typography>
          <Typography variant="body2">CRM: {record.pipeline?.name || "Sem funil"} · {record.stage?.name || "Sem etapa"}</Typography>
          <Box mt={2}><Typography variant="subtitle2">Gravação</Typography>{recording ? <audio controls preload="none" src={recording} style={{ width: "100%" }} /> : <Typography variant="body2" color="textSecondary">Nenhum áudio armazenado para esta chamada.</Typography>}</Box>
          <Box mt={2}><Typography variant="subtitle2">Resumo</Typography><Typography variant="body2" style={{ whiteSpace: "pre-wrap" }}>{text(metadata.summary || metadata.voiceSummary) || "Resumo não disponível."}</Typography></Box>
          <Box mt={2}><Typography variant="subtitle2">Transcrição</Typography><Typography variant="body2" style={{ whiteSpace: "pre-wrap", maxHeight: 200, overflowY: "auto" }}>{text(metadata.transcript || metadata.transcription) || "Transcrição não disponível."}</Typography></Box>
          {(metadata.failureCause || metadata.errorCode || metadata.error) && <Box mt={2}><Typography variant="subtitle2" color="error">Motivo técnico</Typography><Typography variant="body2">{text(metadata.failureCause || metadata.errorCode || metadata.error)}</Typography></Box>}
        </Grid>
        <Grid item xs={12} md={6}>
          <Typography variant="h6">Resultado e próxima ação</Typography>
          <TextField fullWidth select variant="outlined" size="small" margin="normal" label="Resultado comercial" value={form.outcome} disabled={saving} onChange={e => setForm({ ...form, outcome: e.target.value })}>{Object.entries(outcomes).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}</TextField>
          <TextField fullWidth type="datetime-local" variant="outlined" size="small" margin="normal" label="Retorno previsto" InputLabelProps={{ shrink: true }} value={form.followUpAt} disabled={saving} onChange={e => setForm({ ...form, followUpAt: e.target.value })} helperText="Registrado no histórico. Para reservar um horário na agenda, crie um compromisso em Calendários." />
          <TextField fullWidth multiline rows={3} variant="outlined" margin="normal" label="Anotação do resultado" value={form.note} disabled={saving} inputProps={{ maxLength: 5000 }} onChange={e => setForm({ ...form, note: e.target.value })} />
          <TextField fullWidth variant="outlined" size="small" margin="normal" label="Buscar lead por nome ou telefone" value={search} disabled={saving} onChange={e => setSearch(e.target.value)} helperText={searchError || "Digite pelo menos 2 caracteres."} />
          <TextField fullWidth select variant="outlined" size="small" margin="normal" label="Lead vinculado" value={form.leadId} disabled={saving} onChange={e => setForm({ ...form, leadId: e.target.value })}><MenuItem value="">Sem lead</MenuItem>{leads.map(lead => <MenuItem key={lead.id} value={lead.id}>{lead.name} · {lead.phone || "Sem telefone"}</MenuItem>)}</TextField>
        </Grid>
      </Grid>}
      {error && <Box mt={2} role="alert"><Typography color="error">{error}</Typography></Box>}
    </DialogContent>
    <DialogActions><Button onClick={onClose} disabled={saving}>Fechar</Button><Button color="primary" variant="contained" disabled={loading || saving || !record} onClick={save}>{saving ? "Salvando…" : "Salvar resultado"}</Button></DialogActions>
  </Dialog>;
}
