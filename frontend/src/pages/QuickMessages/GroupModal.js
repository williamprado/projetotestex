import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Box,
} from "@material-ui/core";
import api from "../../services/api";
import { toast } from "react-toastify";
import toastError from "../../errors/toastError";

const GroupModal = ({
  open,
  onClose,
  group,
  onSaved,
  type = "group",
  groupId,
}) => {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sortOrder, setSortOrder] = useState("");
  const [busy, setBusy] = useState(false);
  const stage = type === "stage",
    label = stage ? "etapa" : "funil";

  useEffect(() => {
    setSortOrder(group?.sortOrder ?? "");
    if (group) {
      setName(group.name || "");
      setDescription(group.description || "");
      return;
    }
    setName("");
    setDescription("");
  }, [group, open]);

  const handleSave = async () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    try {
      const payload = {
        name,
        description,
        groupId,
        ...(sortOrder !== "" ? { sortOrder: Number(sortOrder) } : {}),
      };
      const endpoint = stage ? "/quick-reply-stages" : "/quick-reply-groups";
      let saved;
      if (group) {
        saved = (await api.put(`${endpoint}/${group.id}`, payload)).data;
      } else {
        saved = (await api.post(endpoint, payload)).data;
      }
      toast.success(`${stage ? "Etapa" : "Funil"} salvo com sucesso!`);
      if (onSaved) {
        await onSaved(saved);
      }
      onClose();
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle>
        {group ? `Editar ${label}` : stage ? "Nova etapa" : "Novo funil"}
      </DialogTitle>
      <DialogContent dividers>
        <Box display="flex" flexDirection="column" gap={2}>
          <TextField
            id="quick-reply-organization-name"
            label={stage ? "Nome da etapa" : "Nome do funil"}
            fullWidth
            variant="outlined"
            value={name}
            onChange={(e) => setName(e.target.value)}
            inputProps={{ maxLength: 120 }}
            style={{ marginBottom: 16 }}
          />
          <TextField
            id="quick-reply-organization-description"
            label="Descrição"
            fullWidth
            variant="outlined"
            multiline
            minRows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            inputProps={{ maxLength: 1000 }}
          />
          <TextField
            type="number"
            id="quick-reply-organization-order"
            label="Ordenação (menores primeiro)"
            variant="outlined"
            fullWidth
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            inputProps={{ min: 0, max: 1000000 }}
            helperText="Deixe vazio para adicionar ao final."
          />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy} color="secondary">
          Cancelar
        </Button>
        <Button
          onClick={handleSave}
          disabled={busy || !name.trim()}
          color="primary"
          variant="contained"
        >
          {busy ? "Salvando…" : "Salvar"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default GroupModal;
