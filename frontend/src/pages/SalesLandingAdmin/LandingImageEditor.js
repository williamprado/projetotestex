import React, { useState } from "react";
import { Box, Button, TextField, Typography } from "@material-ui/core";
import api from "../../services/api";
import LandingImage from "../SalesLanding/LandingImage";
let imageEditorSequence = 0;
export default function LandingImageEditor({ value, alt, onImage, onAlt, onBusy, avatar = false }) {
  const [fieldId] = useState(() => `landing-image-${++imageEditorSequence}`);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const upload = async event => {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    if (!["image/png", "image/webp"].includes(file.type) || file.size > 1048576) { setError("Envie PNG ou WebP de até 1 MB e até 4096 px."); return; }
    setBusy(true); onBusy?.(true); setError("");
    try { const data = new FormData(); data.append("asset", file); const response = await api.post("/site-admin/legacy-assets", data); onImage(response.data.url); }
    catch { setError("Não foi possível enviar a imagem. Verifique formato e permissão de Super Admin."); }
    finally { setBusy(false); onBusy?.(false); }
  };
  return <Box style={{ width: "100%", display: "grid", gap: 8 }}>
    <TextField id={`${fieldId}-url`} fullWidth size="small" variant="outlined" label="URL da imagem (HTTPS ou caminho interno)" value={value || ""} onChange={e => onImage(e.target.value)} inputProps={{ maxLength: 2048 }} />
    <TextField id={`${fieldId}-alt`} fullWidth size="small" variant="outlined" label="Texto alternativo da imagem" value={alt || ""} onChange={e => onAlt(e.target.value)} inputProps={{ maxLength: 300 }} />
    <Box style={{ maxWidth: avatar ? 44 : 420 }}><LandingImage src={value} alt={alt} avatar={avatar}><Typography variant="caption">Sem imagem / iniciais</Typography></LandingImage></Box>
    <Box display="flex" flexWrap="wrap" style={{ gap: 8 }}><Button component="label" variant="outlined" disabled={busy}>{busy ? "Enviando..." : "Enviar / substituir imagem"}<input hidden type="file" accept="image/png,image/webp" onChange={upload} disabled={busy} /></Button><Button disabled={busy || !value} onClick={() => onImage("")}>Remover imagem</Button></Box>
    <Typography variant="caption">PNG/WebP, até 1 MB e 4096 px. Imagens de personagens ou geradas por IA são ilustrativas, não fotos de clientes reais.</Typography>
    {error && <Typography color="error" role="alert">{error}</Typography>}
  </Box>;
}
