import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControlLabel,
  Paper,
  Typography
} from "@material-ui/core";
import { toast } from "react-toastify";
import api from "../../services/api";
import RetentionSettings from "./RetentionSettings";

export default function HistoryPanel({
  initialRows,
  canDelete,
  onChanged,
  resource = "history"
}) {
  const isReport = resource === "reports";
  const label = isReport ? "relatório" : "registro";
  const explanation = isReport
    ? "Excluir remove o relatório da listagem definitivamente e agenda a limpeza dos resultados detalhados. A configuração da campanha, seus indicadores básicos, templates e mensagens são preservados. Logs seguem o prazo do Histórico."
    : "A exclusão remove apenas registros do histórico. Campanhas e mensagens são preservadas.";
  const [rows, setRows] = useState(initialRows);
  const [selected, setSelected] = useState([]);
  const [confirmation, setConfirmation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(
    initialRows.length === (isReport ? 200 : 300)
  );
  useEffect(() => {
    setRows(initialRows);
    setSelected([]);
    setMore(initialRows.length === (isReport ? 200 : 300));
  }, [initialRows, isReport]);
  const toggle = (id) =>
    setSelected((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id]
    );
  const remove = async () => {
    setBusy(true);
    try {
      const { data } = await api.post(
        `/group-management/${resource}/bulk-delete`,
        {
          ids: selected
        }
      );
      toast.success(`${data.deleted} ${label}(s) excluído(s).`);
      setConfirmation(false);
      await onChanged();
    } catch (error) {
      toast.error(
        error?.response?.data?.error ||
          (isReport
            ? "Não foi possível excluir os relatórios."
            : "Não foi possível excluir o histórico.")
      );
    } finally {
      setBusy(false);
    }
  };
  const loadMore = async () => {
    setBusy(true);
    try {
      const { data } = await api.get(`/group-management/${resource}`, {
        params: { limit: 100, offset: rows.length }
      });
      const items = isReport ? data.campaigns : data;
      setRows((current) => [
        ...current,
        ...items.filter((row) => !current.some((item) => item.id === row.id))
      ]);
      setMore(items.length === 100);
    } catch (_) {
      toast.error("Não foi possível carregar mais registros.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <RetentionSettings
        kind={isReport ? "report" : "history"}
        canEdit={canDelete}
      />
      <Paper variant="outlined" style={{ padding: 16 }}>
        <Typography variant="h6">
          {isReport
            ? "Relatórios de campanhas concluídas"
            : "Histórico da operação"}
        </Typography>
        <Typography variant="body2">{explanation}</Typography>
        {canDelete && (
          <Box display="flex" alignItems="center" flexWrap="wrap" my={1}>
            <FormControlLabel
              label={`Selecionar exibidos (até 500) · ${selected.length} selecionado(s)`}
              control={
                <Checkbox
                  disabled={busy || !rows.length}
                  checked={
                    rows.length > 0 &&
                    selected.length === Math.min(rows.length, 500)
                  }
                  indeterminate={
                    selected.length > 0 &&
                    selected.length < Math.min(rows.length, 500)
                  }
                  onChange={(_, checked) =>
                    setSelected(
                      checked ? rows.slice(0, 500).map((row) => row.id) : []
                    )
                  }
                />
              }
            />
            <Button
              color="secondary"
              disabled={busy || !selected.length}
              onClick={() => setConfirmation(true)}
            >
              Excluir selecionados
            </Button>
          </Box>
        )}
        {rows.map((row) => (
          <Box
            key={row.id}
            display="flex"
            alignItems="center"
            borderBottom="1px solid #e2e8f0"
            py={1}
          >
            {canDelete && (
              <Checkbox
                inputProps={{ "aria-label": `Selecionar ${label} ${row.id}` }}
                checked={selected.includes(row.id)}
                disabled={
                  busy || (!selected.includes(row.id) && selected.length >= 500)
                }
                onChange={() => toggle(row.id)}
              />
            )}
            <Box flexGrow={1}>
              <Typography variant="body2">
                {row.name || row.message || row.type}
              </Typography>
              <Typography variant="caption">
                {new Date(row.completedAt || row.createdAt).toLocaleString(
                  "pt-BR"
                )}
                {isReport &&
                  ` · ${row.status} · ${row.successCount || 0} sucesso(s) · ${
                    row.failedCount || 0
                  } falha(s)`}
              </Typography>
            </Box>
            {canDelete && (
              <Button
                color="secondary"
                disabled={busy}
                onClick={() => {
                  setSelected([row.id]);
                  setConfirmation(true);
                }}
                aria-label={`Excluir ${label} ${row.id}`}
              >
                Excluir
              </Button>
            )}
          </Box>
        ))}
        {!rows.length && <Typography>Nenhum registro encontrado.</Typography>}
        {more && (
          <Button disabled={busy} onClick={loadMore}>
            Carregar mais registros
          </Button>
        )}
        <Dialog
          open={confirmation}
          aria-labelledby="group-history-delete-title"
          onClose={() => !busy && setConfirmation(false)}
        >
          <DialogTitle id="group-history-delete-title">
            Excluir {selected.length} {label}(s)?
          </DialogTitle>
          <DialogContent>
            Esta exclusão é definitiva. {explanation}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={() => setConfirmation(false)}>
              Cancelar
            </Button>
            <Button color="secondary" disabled={busy} onClick={remove}>
              Confirmar exclusão
            </Button>
          </DialogActions>
        </Dialog>
      </Paper>
    </>
  );
}
