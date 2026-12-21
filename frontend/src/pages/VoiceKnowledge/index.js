import React, { useEffect, useState } from "react";
import { Box, Button, Checkbox, CircularProgress, FormControlLabel, Grid, MenuItem, Paper, TextField, Typography } from "@material-ui/core";
import { toast } from "react-toastify";
import { deleteVoiceKnowledge, listVoiceAgents, listVoiceKnowledge, saveVoiceKnowledge } from "../../services/voiceCenter";
const empty = { title: "", content: "", active: true, agentIds: [] };
export default function VoiceKnowledge() {
  const [items, setItems] = useState([]), [agents, setAgents] = useState([]), [loading, setLoading] = useState(true), [search, setSearch] = useState(""), [form, setForm] = useState(empty), [saving, setSaving] = useState(false), [error, setError] = useState("");
  const load = async () => { setLoading(true); setError(""); try { const [k, a] = await Promise.all([listVoiceKnowledge(search), listVoiceAgents()]); setItems(k); setAgents(a); } catch { setError("Não foi possível carregar os conteúdos."); } finally { setLoading(false); } };
  useEffect(() => { load(); }, []);
  const save = async () => { setSaving(true); try { await saveVoiceKnowledge(form, form.id); setForm(empty); await load(); toast.success("Conhecimento salvo."); } catch (err) { toast.error(err.response?.data?.error || "Revise os campos."); } finally { setSaving(false); } };
  const importText = async event => {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    if (!/\.(txt|md)$/i.test(file.name) || file.size > 100000) return toast.error("Escolha um arquivo TXT ou Markdown de até 100 KB.");
    if (form.content && !window.confirm("Substituir o conteúdo atual pelo arquivo?")) return;
    try { const content = await file.text(); if (content.length > 100000) return toast.error("O texto excede o limite de 100.000 caracteres."); setForm(current => ({ ...current, title: current.title || file.name.replace(/\.(txt|md)$/i, ""), content })); } catch { toast.error("Não foi possível ler o arquivo."); }
  };
  return <Paper style={{ padding: 24, borderRadius: 16 }}>
    <Typography variant="h5" style={{ fontWeight: 800 }}>Base de conhecimento</Typography><Typography color="textSecondary">Conteúdos textuais autorizados para seus agentes. Associe pelo menos um agente para publicar.</Typography>
    <Grid container spacing={3} style={{ marginTop: 8 }}><Grid item xs={12} md={5}>
      <Typography variant="h6">{form.id ? "Editar conteúdo" : "Novo conteúdo"}</Typography>
      <TextField fullWidth variant="outlined" label="Título" margin="normal" value={form.title} inputProps={{ maxLength: 255 }} onChange={e => setForm({ ...form, title: e.target.value })} />
      <TextField fullWidth multiline rows={8} variant="outlined" label="Conteúdo" value={form.content} inputProps={{ maxLength: 100000 }} onChange={e => setForm({ ...form, content: e.target.value })} />
      <Button component="label" disabled={saving} style={{ marginTop: 8 }}>Importar TXT / Markdown<input type="file" hidden accept=".txt,.md,text/plain,text/markdown" onChange={importText} /></Button>
      <TextField select fullWidth variant="outlined" SelectProps={{ multiple: true }} label="Agentes associados" margin="normal" value={form.agentIds || []} onChange={e => setForm({ ...form, agentIds: e.target.value })}>{agents.map(agent => <MenuItem key={agent.id} value={agent.id}>{agent.name}</MenuItem>)}</TextField>
      <Box display="flex" flexWrap="wrap" alignItems="center" gridGap={8}><FormControlLabel control={<Checkbox checked={form.active} onChange={e => setForm({ ...form, active: e.target.checked })} />} label="Conteúdo ativo" /><Button color="primary" variant="contained" disabled={saving || !form.title.trim() || !form.content.trim() || !form.agentIds?.length} onClick={save}>{saving ? "Salvando…" : "Salvar conteúdo"}</Button>{form.id && <Button disabled={saving} onClick={() => setForm(empty)}>Cancelar edição</Button>}</Box>
    </Grid><Grid item xs={12} md={7}>
      <Box display="flex" gridGap={8} alignItems="center"><TextField fullWidth size="small" variant="outlined" label="Buscar conteúdo" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => e.key === "Enter" && load()} /><Button disabled={loading} onClick={load}>Buscar</Button></Box>
      {loading ? <CircularProgress size={24} style={{ marginTop: 16 }} /> : error ? <Box mt={2} role="alert"><Typography color="error">{error}</Typography><Button onClick={load}>Tentar novamente</Button></Box> : !items.length ? <Typography color="textSecondary" style={{ padding: 24 }}>Nenhum conteúdo encontrado. Cadastre um conteúdo ou revise a busca.</Typography> : items.map(item => <Paper variant="outlined" key={item.id} style={{ padding: 16, marginTop: 12, borderRadius: 12 }}><Typography variant="h6">{item.title}</Typography><Typography variant="body2" style={{ whiteSpace: "pre-wrap", maxHeight: 120, overflowY: "auto" }}>{item.content}</Typography><Typography color="textSecondary" variant="caption">{item.active ? "Ativo" : "Inativo"} · {(item.agents || []).join(", ") || "Sem agentes"}</Typography><Box mt={1}><Button disabled={saving} onClick={() => setForm({ ...empty, ...item })}>Editar</Button><Button disabled={saving} color="secondary" onClick={async () => { if (!window.confirm(`Excluir o conteúdo "${item.title}" de todos os agentes?`)) return; setSaving(true); try { await deleteVoiceKnowledge(item.id); if (form.id === item.id) setForm(empty); await load(); } catch (err) { toast.error(err.response?.data?.error || "Não foi possível excluir."); } finally { setSaving(false); } }}>Excluir</Button></Box></Paper>)}
    </Grid></Grid>
  </Paper>;
}
