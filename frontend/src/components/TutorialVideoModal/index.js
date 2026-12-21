import React, { useEffect, useRef, useState } from "react";
import { Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Grid, IconButton, MenuItem, Switch, TextField, Typography } from "@material-ui/core";
import CloseIcon from "@material-ui/icons/Close";
import { toast } from "react-toastify";
import { createTutorialVideo, updateTutorialVideo } from "../../services/tutorialVideoService";
import { GUIDE_ACTIONS, guideVideo } from "../../pages/SetupGuide/guideHelpers";

const empty = { title: "", description: "", videoUrl: "", thumbnailUrl: "", contentText: "", actionPath: "", categoryId: "", sortOrder: 0, isActive: true };
export default function TutorialVideoModal({ open, onClose, tutorialVideo = null, onSuccess, categories = [] }) {
  const [form, setForm] = useState(empty), [saving, setSaving] = useState(false);
  const mounted = useRef(false), epoch = useRef(0), savingRef = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; epoch.current++; };
  }, []);
  useEffect(() => {
    epoch.current++;
    savingRef.current = false;
    setSaving(false);
    if (open) setForm({ ...empty, ...tutorialVideo,
      title: tutorialVideo?.title || "", description: tutorialVideo?.description || "",
      videoUrl: tutorialVideo?.videoUrl || "", thumbnailUrl: tutorialVideo?.thumbnailUrl || "",
      contentText: tutorialVideo?.contentText || "", actionPath: tutorialVideo?.actionPath || "",
      categoryId: tutorialVideo?.categoryId || "", sortOrder: tutorialVideo?.sortOrder || 0,
      isActive: tutorialVideo?.isActive !== false
    });
    return () => { epoch.current++; };
  }, [open, tutorialVideo]);
  const field = (name, value) => setForm(previous => ({ ...previous, [name]: value }));
  const close = () => { if (!savingRef.current) { epoch.current++; onClose(); } };
  const valid = form.title.trim() && (form.videoUrl.trim() || form.contentText.trim() || form.actionPath) && form.description.length <= 300 && form.contentText.length <= 12000;
  const save = async () => {
    if (!valid || !open || !mounted.current || savingRef.current) return;
    if (form.videoUrl && !guideVideo(form.videoUrl)) return toast.error("Informe uma URL HTTPS válida para o vídeo.");
    if (form.thumbnailUrl && !guideVideo(form.thumbnailUrl)) return toast.error("Informe uma URL HTTPS válida para a imagem.");
    const operationEpoch = epoch.current;
    const current = () => mounted.current && epoch.current === operationEpoch;
    savingRef.current = true; setSaving(true);
    try {
      const payload = { title: form.title.trim(), description: form.description.trim(), videoUrl: form.videoUrl.trim(), thumbnailUrl: form.thumbnailUrl.trim(), contentText: form.contentText.trim(), actionPath: form.actionPath || "", categoryId: form.categoryId ? Number(form.categoryId) : null, sortOrder: Number(form.sortOrder), isActive: form.isActive };
      const result = tutorialVideo ? await updateTutorialVideo(tutorialVideo.id, payload) : await createTutorialVideo(payload);
      // The write may have committed after this editor was closed, replaced,
      // or unmounted during a tenant change. Do not invoke an old parent's
      // reload callback or imply that the uncertain server write was undone.
      if (!current()) return;
      toast.success("Conteúdo salvo.");
      if (current()) onSuccess?.(result.data);
      if (current()) onClose();
    } catch (error) { if (current()) toast.error(error.response?.data?.error || error.response?.data?.message || "Não foi possível salvar o conteúdo."); }
    finally { if (current()) { savingRef.current = false; setSaving(false); } }
  };
  return <Dialog open={open} onClose={close} fullWidth maxWidth="md" aria-labelledby="guide-editor-title">
    <DialogTitle id="guide-editor-title" disableTypography><Box display="flex" alignItems="center" justifyContent="space-between"><Typography variant="h6">{tutorialVideo ? "Editar conteúdo do guia" : "Novo conteúdo do guia"}</Typography><IconButton aria-label="Fechar editor" disabled={saving} onClick={close}><CloseIcon /></IconButton></Box></DialogTitle>
    <DialogContent dividers>
      <Grid container spacing={2}>
        <Grid item xs={12}><TextField fullWidth required variant="outlined" size="small" label="Título" value={form.title} inputProps={{ maxLength: 255 }} onChange={event => field("title", event.target.value)} disabled={saving} /></Grid>
        <Grid item xs={12} sm={8}><TextField select fullWidth variant="outlined" size="small" label="Módulo / categoria" value={form.categoryId} onChange={event => field("categoryId", event.target.value)} disabled={saving}><MenuItem value="">Primeiros passos (sem categoria)</MenuItem>{categories.map(category => <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>)}</TextField></Grid>
        <Grid item xs={12} sm={4}><TextField fullWidth type="number" variant="outlined" size="small" label="Ordem de exibição" value={form.sortOrder} inputProps={{ min: 0, max: 100000 }} onChange={event => field("sortOrder", event.target.value)} disabled={saving} /></Grid>
        <Grid item xs={12}><TextField fullWidth multiline rows={2} variant="outlined" size="small" label="Resumo" value={form.description} helperText={`${form.description.length}/300 caracteres`} error={form.description.length > 300} onChange={event => field("description", event.target.value)} disabled={saving} /></Grid>
        <Grid item xs={12}><TextField fullWidth multiline rows={6} variant="outlined" size="small" label="Orientação passo a passo" value={form.contentText} helperText={`${form.contentText.length}/12000 caracteres. Texto simples; nenhum HTML é executado.`} error={form.contentText.length > 12000} onChange={event => field("contentText", event.target.value)} disabled={saving} /></Grid>
        <Grid item xs={12}><TextField fullWidth variant="outlined" size="small" label="URL do vídeo (HTTPS, opcional)" value={form.videoUrl} helperText="YouTube ou vídeo direto. Adicione uma orientação em texto quando não houver vídeo." onChange={event => field("videoUrl", event.target.value)} disabled={saving} /></Grid>
        <Grid item xs={12}><TextField fullWidth variant="outlined" size="small" label="URL da capa (HTTPS, opcional)" value={form.thumbnailUrl} onChange={event => field("thumbnailUrl", event.target.value)} disabled={saving} /></Grid>
        <Grid item xs={12}><TextField select fullWidth variant="outlined" size="small" label="Atalho para o módulo" value={form.actionPath} onChange={event => field("actionPath", event.target.value)} disabled={saving}>{GUIDE_ACTIONS.map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}</TextField></Grid>
        <Grid item xs={12}><FormControlLabel control={<Switch checked={form.isActive} onChange={event => field("isActive", event.target.checked)} color="primary" disabled={saving} />} label="Publicado para os usuários" /></Grid>
      </Grid>
    </DialogContent><DialogActions><Button disabled={saving} onClick={close}>Cancelar</Button><Button color="primary" variant="contained" disabled={saving || !valid} onClick={save}>{saving ? <CircularProgress size={20} /> : "Salvar conteúdo"}</Button></DialogActions>
  </Dialog>;
}
