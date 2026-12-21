import React, { useState, useEffect } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Typography,
  CircularProgress,
} from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";

// Exclusão de etapa do funil com o mesmo comportamento da Configuração de
// Funil: confirma, e se a etapa tiver leads/oportunidades o backend pede uma
// etapa de destino (requiresTargetStage) para mover os registros antes.
//
// Props:
// - stage: etapa a excluir.
// - stages: etapas do mesmo funil (para escolher o destino).
// - onDeleted(stageId): chamado após excluir com sucesso.

const PipelineStageDeleteModal = ({ open, onClose, stage, stages = [], onDeleted }) => {
  const [step, setStep] = useState("confirm"); // confirm | move
  const [counts, setCounts] = useState({ opportunities: 0, leads: 0 });
  const [targetStageId, setTargetStageId] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (open) {
      setStep("confirm");
      setCounts({ opportunities: 0, leads: 0 });
      setTargetStageId("");
      setDeleting(false);
    }
  }, [open, stage?.id]);

  const otherStages = (stages || []).filter((s) => s.id !== stage?.id);

  const finish = (stageId) => {
    if (typeof onDeleted === "function") onDeleted(stageId);
    onClose();
  };

  const requestDelete = async (withTarget) => {
    if (!stage?.id) return;
    if (withTarget && !targetStageId) {
      toast.warning("Escolha uma etapa de destino.");
      return;
    }
    setDeleting(true);
    try {
      await api.delete(`/pipelines/stages/${stage.id}`, withTarget ? { data: { targetStageId } } : undefined);
      toast.success(withTarget ? "Etapa excluída e registros movidos com sucesso." : "Etapa excluída com sucesso!");
      finish(stage.id);
    } catch (err) {
      const data = err?.response?.data;
      if (err?.response?.status === 404) {
        toast.info("Esta etapa já não existe. A tela foi atualizada.");
        finish(stage.id);
        return;
      }
      if (data?.requiresTargetStage) {
        setCounts(data.counts || { opportunities: 0, leads: 0 });
        setTargetStageId("");
        setStep("move");
        return;
      }
      toast.error(data?.error || "Erro ao excluir etapa.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onClose={deleting ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        {step === "move" ? "Mover registros antes de excluir" : `Excluir etapa ${stage?.name || ""}?`}
      </DialogTitle>
      <DialogContent dividers>
        {step === "confirm" ? (
          <Typography>
            Tem certeza que deseja excluir a etapa <b>{stage?.name}</b>? Esta ação não pode ser desfeita.
            <br />
            <br />
            <b>Atenção:</b> se houver oportunidades ou leads vinculados, você poderá escolher para
            qual etapa movê-los antes da exclusão.
          </Typography>
        ) : (
          <>
            <Typography gutterBottom>
              A etapa <b>{stage?.name}</b> possui:
            </Typography>
            <ul>
              <li>{counts.opportunities} oportunidade(s)</li>
              <li>{counts.leads} lead(s)</li>
            </ul>
            <Typography gutterBottom>
              Escolha para qual etapa deseja mover esses registros antes de excluir.
            </Typography>
            <FormControl fullWidth variant="outlined" margin="normal">
              <InputLabel>Etapa de destino</InputLabel>
              <Select
                value={targetStageId}
                onChange={(e) => setTargetStageId(e.target.value)}
                label="Etapa de destino"
              >
                {otherStages.map((s) => (
                  <MenuItem key={s.id} value={s.id}>
                    {s.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            {otherStages.length === 0 && (
              <Typography variant="caption" color="error">
                Este funil não tem outra etapa para receber os registros. Crie uma etapa antes.
              </Typography>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions style={{ padding: 16 }}>
        <Button onClick={onClose} disabled={deleting}>
          Cancelar
        </Button>
        <Button
          color="secondary"
          variant="contained"
          onClick={() => requestDelete(step === "move")}
          disabled={deleting || (step === "move" && otherStages.length === 0)}
          startIcon={deleting ? <CircularProgress size={16} color="inherit" /> : null}
        >
          {step === "move" ? "Mover e excluir" : "Excluir"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default PipelineStageDeleteModal;
