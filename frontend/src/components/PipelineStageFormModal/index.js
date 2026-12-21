import React, { useState, useEffect } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormHelperText,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  TextField,
  CircularProgress,
} from "@material-ui/core";
import { Palette as PaletteIcon } from "@material-ui/icons";
import { toast } from "react-toastify";

import api from "../../services/api";
import ColorPicker from "../ColorPicker";

// Formulário da etapa do funil (nome, cor, SLA, probabilidade, status
// automático do lead). É o mesmo modal da Configuração de Funil e do menu
// da etapa no Kanban: uma tela só para não divergir.
//
// Props:
// - stage: objeto da etapa para editar; null/undefined cria uma nova.
// - pipelineId: funil que recebe a nova etapa (obrigatório ao criar).
// - order: posição da nova etapa (padrão: fim da lista).
// - onSaved(stage, { created }): chamado após salvar com sucesso.

const DEFAULT_FORM = {
  name: "",
  color: "#764ba2",
  slaDays: 2,
  probability: 50,
  linkedStatus: "",
};

const LEAD_STATUS_OPTIONS = [
  { value: "novo", label: "Novo" },
  { value: "contactado", label: "Contactado" },
  { value: "qualificado", label: "Qualificado" },
  { value: "reuniao_agendada", label: "Reunião Agendada" },
  { value: "nao_qualificado", label: "Não Qualificado" },
  { value: "convertido", label: "Convertido" },
  { value: "perdido", label: "Perdido" },
];

const buildForm = (stage) =>
  stage && stage.id
    ? {
        name: stage.name || "",
        color: stage.color || DEFAULT_FORM.color,
        slaDays: stage.slaDays ?? DEFAULT_FORM.slaDays,
        probability: stage.probability ?? DEFAULT_FORM.probability,
        linkedStatus: stage.linkedStatus || "",
      }
    : { ...DEFAULT_FORM };

const PipelineStageFormModal = ({ open, onClose, stage, pipelineId, order, onSaved }) => {
  const [form, setForm] = useState(buildForm(stage));
  const [saving, setSaving] = useState(false);
  const [colorPickerOpen, setColorPickerOpen] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(buildForm(stage));
      setColorPickerOpen(false);
    }
  }, [open, stage]);

  const isEditing = Boolean(stage && stage.id);

  const handleSave = async () => {
    const name = String(form.name || "").trim();
    if (!name) {
      toast.error("O nome da etapa é obrigatório");
      return;
    }
    if (!isEditing && !pipelineId) {
      toast.error("Selecione um funil antes de criar a etapa.");
      return;
    }

    const payload = {
      name,
      color: form.color || DEFAULT_FORM.color,
      slaDays: form.slaDays === "" ? DEFAULT_FORM.slaDays : Number(form.slaDays),
      probability: form.probability === "" ? DEFAULT_FORM.probability : Number(form.probability),
      linkedStatus: form.linkedStatus || "",
    };

    setSaving(true);
    try {
      let saved;
      if (isEditing) {
        const { data } = await api.put(`/pipelines/stages/${stage.id}`, {
          ...payload,
          order: stage.order,
        });
        saved = data;
        toast.success("Etapa atualizada");
      } else {
        const { data } = await api.post(`/pipelines/${pipelineId}/stages`, {
          ...payload,
          order: typeof order === "number" ? order : undefined,
        });
        saved = data;
        toast.success("Etapa criada");
      }
      if (typeof onSaved === "function") {
        await onSaved(saved, { created: !isEditing });
      }
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || "Erro ao salvar etapa");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
        <DialogTitle>{isEditing ? "Editar Etapa" : "Nova Etapa"}</DialogTitle>
        <DialogContent dividers>
          <Grid container spacing={2}>
            <Grid item xs={12}>
              <TextField
                label="Nome da Etapa"
                fullWidth
                variant="outlined"
                autoFocus
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                onKeyPress={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSave();
                  }
                }}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                label="Cor da Etapa"
                fullWidth
                variant="outlined"
                value={form.color}
                onChange={(e) => setForm({ ...form, color: e.target.value })}
                InputProps={{
                  startAdornment: (
                    <div
                      style={{
                        width: 24,
                        height: 24,
                        backgroundColor: form.color || "#ccc",
                        borderRadius: "50%",
                        marginRight: 12,
                        border: "1px solid #ddd",
                      }}
                    />
                  ),
                  endAdornment: (
                    <IconButton size="small" onClick={() => setColorPickerOpen(true)}>
                      <PaletteIcon />
                    </IconButton>
                  ),
                }}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Dias de SLA"
                type="number"
                fullWidth
                variant="outlined"
                value={form.slaDays}
                onChange={(e) => setForm({ ...form, slaDays: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Probabilidade (%)"
                type="number"
                fullWidth
                variant="outlined"
                value={form.probability}
                onChange={(e) => setForm({ ...form, probability: e.target.value })}
              />
            </Grid>
            <Grid item xs={12}>
              <FormControl variant="outlined" fullWidth>
                <InputLabel>Status do Lead (automático)</InputLabel>
                <Select
                  value={form.linkedStatus || ""}
                  onChange={(e) => setForm({ ...form, linkedStatus: e.target.value })}
                  label="Status do Lead (automático)"
                >
                  <MenuItem value="">
                    <em>Nenhum (não alterar status)</em>
                  </MenuItem>
                  {LEAD_STATUS_OPTIONS.map((option) => (
                    <MenuItem key={option.value} value={option.value}>
                      {option.label}
                    </MenuItem>
                  ))}
                </Select>
                <FormHelperText>
                  Ao mover um lead para esta etapa, o status será atualizado automaticamente.
                </FormHelperText>
              </FormControl>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions style={{ padding: 16 }}>
          <Button onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button
            color="primary"
            variant="contained"
            onClick={handleSave}
            disabled={saving}
            startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
          >
            Salvar
          </Button>
        </DialogActions>
      </Dialog>

      {colorPickerOpen && (
        <ColorPicker
          open={colorPickerOpen}
          handleClose={() => setColorPickerOpen(false)}
          currentColor={form.color}
          onChange={(color) => setForm((prev) => ({ ...prev, color }))}
        />
      )}
    </>
  );
};

export default PipelineStageFormModal;
