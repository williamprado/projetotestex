import React, { useEffect, useState } from "react";
import { Box, Button, CircularProgress, Grid, MenuItem, Paper, TextField, Typography } from "@material-ui/core";
import { toast } from "react-toastify";
import api from "../../services/api";
import { listUserSchedules } from "../../services/userScheduleService";
import { cancelVoiceAppointment, createVoiceAppointment, listVoiceAgents, listVoiceAppointments, updateVoiceAppointment } from "../../services/voiceCenter";
const initial = { title: "", startDatetime: "", durationMinutes: 60, scheduleId: "", voiceAgentId: "", contactId: "", leadName: "", leadPhone: "" };
const localDateTime = value => { const date = new Date(value); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
export default function VoiceCalendars() {
  const [items, setItems] = useState([]), [agents, setAgents] = useState([]), [schedules, setSchedules] = useState([]), [form, setForm] = useState(initial), [editing, setEditing] = useState(null), [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false), [error, setError] = useState(""), [availability, setAvailability] = useState(""), [checking, setChecking] = useState(false);
  const [search, setSearch] = useState(""), [contacts, setContacts] = useState([]);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const load = async () => {
    setLoading(true); setError("");
    try { const [r, a, s] = await Promise.all([listVoiceAppointments(), listVoiceAgents(), listUserSchedules()]); setItems(r.appointments || []); setAgents(a); setSchedules(s.userSchedules || s.schedules || (Array.isArray(s) ? s : [])); }
    catch { setError("Não foi possível carregar os calendários da Central."); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  useEffect(() => { setAvailability(""); }, [form.startDatetime, form.durationMinutes, form.scheduleId]);
  useEffect(() => {
    if (search.trim().length < 2) return undefined;
    let active = true;
    const timer = setTimeout(() => api.get("/contacts", { params: { searchParam: search.trim(), pageNumber: 1 } }).then(({ data }) => { if (active) setContacts(data.contacts || []); }).catch(() => { if (active) toast.error("Não foi possível buscar contatos."); }), 350);
    return () => { active = false; clearTimeout(timer); };
  }, [search]);
  const valid = form.title.trim() && form.startDatetime && form.scheduleId && form.voiceAgentId && Number.isInteger(Number(form.durationMinutes)) && Number(form.durationMinutes) >= 1 && Number(form.durationMinutes) <= 1440;
  const payload = () => ({ ...form, scheduleId: Number(form.scheduleId), voiceAgentId: Number(form.voiceAgentId), contactId: form.contactId ? Number(form.contactId) : null, durationMinutes: Number(form.durationMinutes), startDatetime: new Date(form.startDatetime).toISOString() });
  const check = async () => { setChecking(true); try { const { data } = await api.get("/voice-appointments/availability", { params: { scheduleId: Number(form.scheduleId), startDatetime: new Date(form.startDatetime).toISOString(), durationMinutes: Number(form.durationMinutes), excludeId: editing?.id } }); setAvailability(data.available ? "Disponível neste momento. O horário será validado novamente ao salvar." : "Indisponível: há outro compromisso nesta agenda."); } catch (err) { setAvailability(err.response?.data?.error || "Não foi possível consultar disponibilidade."); } finally { setChecking(false); } };
  const reset = () => { setEditing(null); setForm(initial); setSearch(""); setContacts([]); setAvailability(""); };
  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    try { const idempotencyKey = form.idempotencyKey || `ui-${Date.now()}-${Math.random().toString(36).slice(2)}`; setForm(current => ({ ...current, idempotencyKey })); const data = { ...payload(), idempotencyKey }; editing ? await updateVoiceAppointment(editing.id, data) : await createVoiceAppointment(data); reset(); await load(); toast.success("Compromisso salvo na agenda compartilhada."); }
    catch (err) { toast.error(err.response?.data?.error || "Horário indisponível ou dados inválidos."); } finally { setSaving(false); }
  };
  return <Paper style={{ padding: 24, borderRadius: 16 }}>
    <Typography variant="h5" style={{ fontWeight: 800 }}>Calendários da Central</Typography><Typography color="textSecondary">Compromissos de agentes de voz, também disponíveis na Agenda geral. Horários em {timezone}.</Typography>
    {error && <Box mt={2} role="alert"><Typography color="error">{error}</Typography><Button onClick={load}>Tentar novamente</Button></Box>}
    <Grid container spacing={3} style={{ marginTop: 8 }}>
      <Grid item xs={12} md={5}>
        <Typography variant="h6">{editing ? "Remarcar compromisso" : "Novo compromisso"}</Typography>
        <TextField fullWidth variant="outlined" size="small" label="Título" margin="normal" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
        <TextField fullWidth variant="outlined" size="small" type="datetime-local" label="Início" InputLabelProps={{ shrink: true }} value={form.startDatetime} onChange={e => setForm({ ...form, startDatetime: e.target.value })} />
        <TextField fullWidth variant="outlined" size="small" margin="normal" type="number" label="Duração (min)" inputProps={{ min: 1, max: 1440 }} value={form.durationMinutes} onChange={e => setForm({ ...form, durationMinutes: e.target.value })} />
        <TextField select fullWidth variant="outlined" size="small" label="Agenda" margin="normal" value={form.scheduleId} disabled={!!editing} onChange={e => setForm({ ...form, scheduleId: e.target.value })}>{schedules.map(schedule => <MenuItem key={schedule.id} value={schedule.id}>{schedule.name}</MenuItem>)}</TextField>
        <TextField select fullWidth variant="outlined" size="small" label="Agente" margin="normal" value={form.voiceAgentId} disabled={!!editing} onChange={e => setForm({ ...form, voiceAgentId: e.target.value })}>{agents.map(agent => <MenuItem key={agent.id} value={agent.id}>{agent.name}</MenuItem>)}</TextField>
        <TextField fullWidth variant="outlined" size="small" label="Buscar contato existente" margin="normal" value={search} onChange={e => setSearch(e.target.value)} helperText="Digite pelo menos 2 caracteres para pesquisar." />
        {!!contacts.length && <TextField select fullWidth variant="outlined" size="small" label="Contato" value={form.contactId} onChange={e => { const contact = contacts.find(item => String(item.id) === String(e.target.value)); setForm({ ...form, contactId: contact?.id || "", leadName: contact?.name || "", leadPhone: contact?.number || "" }); }}><MenuItem value="">Sem contato selecionado</MenuItem>{contacts.map(contact => <MenuItem key={contact.id} value={contact.id}>{contact.name} · {contact.number}</MenuItem>)}</TextField>}
        <TextField fullWidth variant="outlined" size="small" label="Nome do contato / lead" margin="normal" value={form.leadName} onChange={e => setForm({ ...form, leadName: e.target.value })} />
        <TextField fullWidth variant="outlined" size="small" label="Telefone" value={form.leadPhone} onChange={e => setForm({ ...form, leadPhone: e.target.value })} />
        <Box display="flex" flexWrap="wrap" gridGap={8} mt={2}><Button disabled={!valid || checking || saving} onClick={check}>Consultar disponibilidade</Button><Button color="primary" variant="contained" disabled={!valid || saving} onClick={save}>{saving ? "Salvando…" : editing ? "Salvar remarcação" : "Criar compromisso"}</Button>{editing && <Button disabled={saving} onClick={reset}>Cancelar edição</Button>}</Box>
        {availability && <Typography role="status" variant="body2" style={{ marginTop: 12 }}>{availability}</Typography>}
      </Grid>
      <Grid item xs={12} md={7}>{loading ? <CircularProgress size={24} /> : !items.length ? <Typography style={{ marginTop: 24 }} color="textSecondary">Nenhum compromisso originado por agente. Escolha uma agenda para começar.</Typography> : items.map(item => <Paper key={item.id} variant="outlined" style={{ padding: 16, marginTop: 8, borderRadius: 12 }}><Typography variant="h6">{item.title}</Typography><Typography>{new Date(item.startDatetime).toLocaleString("pt-BR")} · {item.durationMinutes} min · {item.status}</Typography><Typography color="textSecondary">{item.schedule?.name} · {item.leadName || "Sem contato"}{item.voiceCallId ? ` · Chamada de voz #${item.voiceCallId}` : ""}</Typography><Button disabled={saving || item.status === "cancelled"} onClick={() => { setEditing(item); setForm({ ...initial, ...item, startDatetime: localDateTime(item.startDatetime) }); }}>Remarcar</Button><Button disabled={saving || item.status === "cancelled"} color="secondary" onClick={async () => { if (!window.confirm(`Cancelar "${item.title}"?`)) return; setSaving(true); try { await cancelVoiceAppointment(item.id); await load(); } catch (err) { toast.error(err.response?.data?.error || "Não foi possível cancelar."); } finally { setSaving(false); } }}>Cancelar compromisso</Button></Paper>)}</Grid>
    </Grid>
  </Paper>;
}
