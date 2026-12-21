import React, { useEffect, useState } from "react";
import { Box, Button, CircularProgress, TextField, Typography } from "@material-ui/core";
import api from "../../services/api";

export default function VoiceLeadPicker({ disabled, onSelect }) {
  const [search, setSearch] = useState(""), [leads, setLeads] = useState([]), [loading, setLoading] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    if (search.trim().length < 2) { setLeads([]); setLoading(false); setError(""); return undefined; }
    let active = true; setLoading(true); setError("");
    const timer = setTimeout(() => api.get("/crm/leads", { params: { searchParam: search.trim(), pageNumber: 1 } }).then(({ data }) => { if (active) setLeads(data.leads || []); }).catch(() => { if (active) setError("Não foi possível buscar os leads."); }).finally(() => { if (active) setLoading(false); }), 350);
    return () => { active = false; clearTimeout(timer); };
  }, [search]);
  return <Box mb={2}><TextField fullWidth size="small" variant="outlined" label="Selecionar lead na Central" value={search} disabled={disabled} onChange={event => setSearch(event.target.value)} helperText="Busque nome ou telefone (mínimo de 2 caracteres)." />
    {loading ? <CircularProgress size={18} /> : error ? <Typography color="error" role="alert">{error}</Typography> : search.trim().length >= 2 && !leads.length ? <Typography variant="caption">Nenhum lead encontrado.</Typography> : leads.slice(0, 10).map(lead => <Button fullWidth key={lead.id} disabled={disabled || !lead.phone} onClick={() => { onSelect(lead); setSearch(""); }}>{lead.name} · {lead.phone || "Sem telefone"}</Button>)}
  </Box>;
}
