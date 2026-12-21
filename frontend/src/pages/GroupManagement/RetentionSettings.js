import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  MenuItem,
  Paper,
  TextField,
  Typography
} from "@material-ui/core";
import { toast } from "react-toastify";
import api from "../../services/api";

export default function RetentionSettings({ kind, canEdit }) {
  const [days, setDays] = useState(30);
  const [saved, setSaved] = useState(30);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const { data } = await api.get("/group-management/retention");
      const value = data[`${kind}_days`];
      if (![30, 90, 180].includes(value)) throw new Error("Invalid retention");
      setDays(value);
      setSaved(value);
    } catch (_) {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, [kind]);
  const save = async () => {
    if (
      days < saved &&
      !window.confirm(
        "Ao reduzir o prazo, registros antigos poderão ser excluídos definitivamente na próxima limpeza. Continuar?"
      )
    )
      return;
    setBusy(true);
    try {
      await api.put("/group-management/retention", { kind, days });
      setSaved(days);
      toast.success("Prazo de retenção salvo.");
    } catch (error) {
      toast.error(
        error?.response?.data?.error || "Não foi possível salvar a retenção."
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Paper variant="outlined" style={{ padding: 16, marginBottom: 16 }}>
      <Typography variant="subtitle1">
        Limpeza automática de {kind === "report" ? "relatórios" : "histórico"}
      </Typography>
      <Typography variant="body2">
        Ativa por padrão: 30 dias. Após o prazo, a exclusão é definitiva. A
        limpeza roda a cada 10 minutos em pequenos lotes; aumentar o prazo não
        recupera registros já excluídos.
      </Typography>
      {failed ? (
        <Button onClick={load}>Tentar carregar retenção novamente</Button>
      ) : (
        <Box
          display="flex"
          alignItems="center"
          flexWrap="wrap"
          style={{ gap: 12, marginTop: 12 }}
        >
          <TextField
            select
            id={`group-${kind}-retention`}
            label="Manter por"
            value={days}
            disabled={loading || busy || !canEdit}
            onChange={(event) => setDays(Number(event.target.value))}
            style={{ minWidth: 150 }}
          >
            {[30, 90, 180].map((value) => (
              <MenuItem key={value} value={value}>
                {value} dias
              </MenuItem>
            ))}
          </TextField>
          {canEdit && (
            <Button
              variant="outlined"
              disabled={loading || busy || days === saved}
              onClick={save}
            >
              {busy ? "Salvando..." : "Salvar prazo"}
            </Button>
          )}
        </Box>
      )}
    </Paper>
  );
}
