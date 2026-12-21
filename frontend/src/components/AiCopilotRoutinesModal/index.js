import React, { useState, useEffect, useCallback } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  MenuItem,
  Switch,
  FormControlLabel,
  List,
  ListItem,
  ListItemText,
  IconButton,
  Typography,
  Box,
  Chip,
  Tooltip,
  CircularProgress,
  Divider,
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import AddIcon from "@material-ui/icons/Add";
import EditIcon from "@material-ui/icons/Edit";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import PlayArrowIcon from "@material-ui/icons/PlayArrow";
import ScheduleIcon from "@material-ui/icons/Schedule";
import WhatsAppIcon from "@material-ui/icons/WhatsApp";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import ConfirmationModal from "../ConfirmationModal";

const useStyles = makeStyles((theme) => ({
  form: {
    display: "flex",
    flexDirection: "column",
    gap: theme.spacing(1.5),
    marginTop: theme.spacing(1),
  },
  row: {
    display: "flex",
    gap: theme.spacing(1.5),
    "& > *": { flex: 1 },
  },
  routineItem: {
    borderRadius: 8,
    border: `1px solid ${theme.palette.divider}`,
    marginBottom: theme.spacing(1),
  },
  chips: {
    display: "flex",
    gap: 4,
    flexWrap: "wrap",
    marginTop: 4,
  },
}));

const TEMPLATES = [
  { value: "morning_briefing", label: "Briefing da manhã" },
  { value: "eod_summary", label: "Fechamento do dia" },
  { value: "weekly_summary", label: "Resumo semanal" },
  { value: "custom", label: "Personalizada (prompt próprio)" },
];

const FREQUENCIES = [
  { value: "daily", label: "Todos os dias" },
  { value: "weekdays", label: "Dias úteis (seg-sex)" },
  { value: "weekly", label: "Uma vez por semana" },
  { value: "monthly", label: "Uma vez por mês" },
  { value: "once", label: "Data específica (uma vez só)" },
];

// Frequência que cada modelo pede. O relatório semanal nasce semanal, em vez
// de nascer diário e o usuário descobrir depois que recebeu sete vezes.
const TEMPLATE_FREQUENCY = {
  morning_briefing: "daily",
  eod_summary: "daily",
  weekly_summary: "weekly",
};

const WEEKDAYS = [
  { value: 1, label: "Segunda" },
  { value: 2, label: "Terça" },
  { value: 3, label: "Quarta" },
  { value: 4, label: "Quinta" },
  { value: 5, label: "Sexta" },
  { value: 6, label: "Sábado" },
  { value: 0, label: "Domingo" },
];

const emptyForm = {
  name: "",
  template: "morning_briefing",
  prompt: "",
  time: "07:30",
  frequency: "daily",
  weekday: 1,
  monthDay: 1,
  runDate: "",
  deliveryChannel: "whatsapp",
  whatsappNumber: "",
  // Conexão de saída. Vazio = conexão padrão da empresa, que era a única
  // opção antes de a rotina poder escolher o canal.
  whatsappId: "",
  active: true,
};

// Rótulo da conexão na lista: o nome sozinho não diz se é WhatsApp, Instagram
// ou Facebook, e a empresa pode ter várias contas com nomes parecidos.
const CHANNEL_LABELS = {
  instagram: "Instagram",
  facebook: "Facebook",
  whatsapp_oficial: "WhatsApp API",
  email: "E-mail",
};

const connectionLabel = (connection) => {
  const channel = String(connection?.channel || "").toLowerCase();
  const label = CHANNEL_LABELS[channel];
  return label
    ? `${label} · ${connection?.name || "conta"}`
    : connection?.name || "Conexão";
};

const templateLabel = (value) =>
  TEMPLATES.find((template) => template.value === value)?.label || value;

const frequencyLabel = (routine) => {
  if (routine.frequency === "monthly") {
    return `Mensal (dia ${routine.monthDay || 1})`;
  }
  if (routine.frequency === "once") {
    const date = (routine.runDate || "").slice(0, 10).split("-");
    return date.length === 3 ? `Em ${date[2]}/${date[1]}/${date[0]}` : "Data única";
  }
  if (routine.frequency === "weekly") {
    const day = WEEKDAYS.find((weekday) => weekday.value === routine.weekday);
    return `Semanal (${day?.label || "?"})`;
  }
  return FREQUENCIES.find((frequency) => frequency.value === routine.frequency)?.label || routine.frequency;
};

const AiCopilotRoutinesModal = ({ open, onClose }) => {
  const classes = useStyles();
  const [routines, setRoutines] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(null); // null = lista; objeto = form
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [runningId, setRunningId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [connections, setConnections] = useState([]);

  const loadRoutines = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/ai-copilot/routines");
      setRoutines(Array.isArray(data) ? data : []);
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setEditing(null);
      loadRoutines();
      // Conexões disponíveis para o envio da rotina. Vem da mesma listagem
      // usada no restante do sistema, então canais do hub (Instagram,
      // Facebook, WhatsApp oficial) aparecem junto com os do WhatsApp.
      api
        .get("/whatsapp", { params: { session: 0 } })
        .then(({ data }) => setConnections(Array.isArray(data) ? data : []))
        .catch(() => setConnections([]));
    }
  }, [open, loadRoutines]);

  const startCreate = () => {
    setForm(emptyForm);
    setEditing("new");
  };

  const startEdit = (routine) => {
    setForm({
      name: routine.name || "",
      template: routine.template || "morning_briefing",
      prompt: routine.prompt || "",
      time: routine.time || "07:30",
      frequency: routine.frequency || "daily",
      weekday: routine.weekday ?? 1,
      monthDay: routine.monthDay ?? 1,
      runDate: (routine.runDate || "").slice(0, 10),
      deliveryChannel: routine.deliveryChannel || "whatsapp",
      whatsappNumber: routine.whatsappNumber || "",
      whatsappId: routine.whatsappId || "",
      active: Boolean(routine.active),
    });
    setEditing(routine);
  };

  const handleChange = (field) => (event) => {
    const value =
      field === "active" ? event.target.checked : event.target.value;

    setForm((prev) => {
      const next = { ...prev, [field]: value };

      // Trocar o modelo puxa a frequência que ele pede. Sem isso, escolher
      // "Resumo semanal" deixava a rotina em "todos os dias" e o campo de dia
      // da semana nem aparecia — o relatório semanal chegava todo dia.
      if (field === "template" && TEMPLATE_FREQUENCY[value]) {
        next.frequency = TEMPLATE_FREQUENCY[value];
      }

      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = {
        ...form,
        weekday: form.frequency === "weekly" ? Number(form.weekday) : null,
        monthDay: form.frequency === "monthly" ? Number(form.monthDay) : null,
        runDate: form.frequency === "once" ? form.runDate : null,
        prompt: form.template === "custom" ? form.prompt : null,
        whatsappNumber:
          form.deliveryChannel === "whatsapp" ? form.whatsappNumber : null,
        whatsappId:
          form.deliveryChannel === "whatsapp" && form.whatsappId
            ? Number(form.whatsappId)
            : null,
      };

      if (editing === "new") {
        await api.post("/ai-copilot/routines", payload);
        toast.success("Rotina criada.");
      } else {
        await api.put(`/ai-copilot/routines/${editing.id}`, payload);
        toast.success("Rotina atualizada.");
      }
      setEditing(null);
      loadRoutines();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (routine) => {
    try {
      await api.post(`/ai-copilot/routines/${routine.id}/toggle`);
      loadRoutines();
    } catch (err) {
      toastError(err);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/ai-copilot/routines/${deleteTarget.id}`);
      toast.success("Rotina excluída.");
      setDeleteTarget(null);
      loadRoutines();
    } catch (err) {
      toastError(err);
    }
  };

  const handleRunNow = async (routine) => {
    setRunningId(routine.id);
    try {
      await api.post(`/ai-copilot/routines/${routine.id}/run`);
      toast.success(
        routine.deliveryChannel === "whatsapp"
          ? "Rotina executada — relatório enviado no WhatsApp."
          : "Rotina executada — veja a conversa no Copiloto."
      );
      loadRoutines();
    } catch (err) {
      toastError(err);
    } finally {
      setRunningId(null);
    }
  };

  const renderList = () => (
    <>
      <Button
        variant="outlined"
        color="primary"
        startIcon={<AddIcon />}
        onClick={startCreate}
        style={{ marginBottom: 12 }}
      >
        Nova rotina
      </Button>
      {loading ? (
        <Box display="flex" justifyContent="center" padding={3}>
          <CircularProgress size={28} />
        </Box>
      ) : routines.length === 0 ? (
        <Typography variant="body2" color="textSecondary">
          Nenhuma rotina criada. Crie um briefing da manhã e receba o resumo da
          sua operação direto no WhatsApp, todos os dias.
        </Typography>
      ) : (
        <List disablePadding>
          {routines.map((routine) => (
            <ListItem key={routine.id} className={classes.routineItem}>
              <ListItemText
                primary={
                  <Box display="flex" alignItems="center" gridGap={8}>
                    <Typography variant="subtitle2">{routine.name}</Typography>
                    {!routine.active && (
                      <Chip size="small" label="Pausada" variant="outlined" />
                    )}
                  </Box>
                }
                secondary={
                  <span className={classes.chips}>
                    <Chip
                      size="small"
                      icon={<ScheduleIcon style={{ fontSize: 14 }} />}
                      label={`${routine.time} · ${frequencyLabel(routine)}`}
                    />
                    <Chip size="small" label={templateLabel(routine.template)} />
                    {routine.deliveryChannel === "whatsapp" && (
                      <Chip
                        size="small"
                        icon={<WhatsAppIcon style={{ fontSize: 14 }} />}
                        label={routine.whatsappNumber}
                      />
                    )}
                    {routine.lastStatus && (
                      <Tooltip title={routine.lastStatus}>
                        <Chip
                          size="small"
                          variant="outlined"
                          label={
                            routine.lastStatus === "success"
                              ? "Última execução OK"
                              : "Última execução falhou"
                          }
                          style={{
                            color:
                              routine.lastStatus === "success"
                                ? "#2e7d32"
                                : "#c62828",
                          }}
                        />
                      </Tooltip>
                    )}
                  </span>
                }
                secondaryTypographyProps={{ component: "div" }}
              />
              <Tooltip title="Executar agora">
                <span>
                  <IconButton
                    size="small"
                    onClick={() => handleRunNow(routine)}
                    disabled={runningId === routine.id}
                  >
                    {runningId === routine.id ? (
                      <CircularProgress size={18} />
                    ) : (
                      <PlayArrowIcon fontSize="small" />
                    )}
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title={routine.active ? "Pausar" : "Ativar"}>
                <Switch
                  size="small"
                  checked={Boolean(routine.active)}
                  onChange={() => handleToggle(routine)}
                  color="primary"
                />
              </Tooltip>
              <Tooltip title="Editar">
                <IconButton size="small" onClick={() => startEdit(routine)}>
                  <EditIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Tooltip title="Excluir">
                <IconButton size="small" onClick={() => setDeleteTarget(routine)}>
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </ListItem>
          ))}
        </List>
      )}
    </>
  );

  const renderForm = () => (
    <Box className={classes.form}>
      <TextField
        label="Nome da rotina"
        variant="outlined"
        size="small"
        value={form.name}
        onChange={handleChange("name")}
        placeholder="Ex.: Briefing da manhã"
      />
      <Box className={classes.row}>
        <TextField
          select
          label="Modelo"
          variant="outlined"
          size="small"
          value={form.template}
          onChange={handleChange("template")}
        >
          {TEMPLATES.map((template) => (
            <MenuItem key={template.value} value={template.value}>
              {template.label}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          label="Horário (Brasília)"
          type="time"
          variant="outlined"
          size="small"
          value={form.time}
          onChange={handleChange("time")}
          InputLabelProps={{ shrink: true }}
        />
      </Box>
      <Box className={classes.row}>
        <TextField
          select
          label="Frequência"
          variant="outlined"
          size="small"
          value={form.frequency}
          onChange={handleChange("frequency")}
        >
          {FREQUENCIES.map((frequency) => (
            <MenuItem key={frequency.value} value={frequency.value}>
              {frequency.label}
            </MenuItem>
          ))}
        </TextField>
        {form.frequency === "weekly" && (
          <TextField
            select
            label="Dia da semana"
            variant="outlined"
            size="small"
            value={form.weekday}
            onChange={handleChange("weekday")}
          >
            {WEEKDAYS.map((weekday) => (
              <MenuItem key={weekday.value} value={weekday.value}>
                {weekday.label}
              </MenuItem>
            ))}
          </TextField>
        )}
        {form.frequency === "monthly" && (
          <TextField
            select
            label="Dia do mês"
            variant="outlined"
            size="small"
            value={form.monthDay}
            onChange={handleChange("monthDay")}
            helperText="Em meses mais curtos, roda no último dia."
          >
            {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
              <MenuItem key={day} value={day}>
                Dia {day}
              </MenuItem>
            ))}
          </TextField>
        )}
        {form.frequency === "once" && (
          <TextField
            type="date"
            label="Data do envio"
            variant="outlined"
            size="small"
            value={form.runDate}
            onChange={handleChange("runDate")}
            InputLabelProps={{ shrink: true }}
            helperText="Envia uma vez e desativa a rotina."
          />
        )}
      </Box>
      {form.template === "custom" && (
        <TextField
          label="Prompt da rotina"
          variant="outlined"
          size="small"
          multiline
          minRows={3}
          value={form.prompt}
          onChange={handleChange("prompt")}
          placeholder="Descreva o relatório que a IA deve montar consultando os dados da operação..."
        />
      )}
      <Box className={classes.row}>
        <TextField
          select
          label="Entrega"
          variant="outlined"
          size="small"
          value={form.deliveryChannel}
          onChange={handleChange("deliveryChannel")}
        >
          <MenuItem value="whatsapp">Enviar no WhatsApp</MenuItem>
          <MenuItem value="none">Só gravar na conversa do Copiloto</MenuItem>
        </TextField>
        {form.deliveryChannel === "whatsapp" && (
          <TextField
            label="WhatsApp de destino (com DDI)"
            variant="outlined"
            size="small"
            value={form.whatsappNumber}
            onChange={handleChange("whatsappNumber")}
            placeholder="5511999999999"
          />
        )}
      </Box>
      {form.deliveryChannel === "whatsapp" && (
        <TextField
          select
          label="Canal de envio"
          variant="outlined"
          size="small"
          value={form.whatsappId}
          onChange={handleChange("whatsappId")}
          helperText="Por qual conexão o relatório sai. Deixe no padrão se tanto faz."
        >
          <MenuItem value="">Conexão padrão da empresa</MenuItem>
          {connections.map((connection) => (
            <MenuItem key={connection.id} value={connection.id}>
              {connectionLabel(connection)}
            </MenuItem>
          ))}
        </TextField>
      )}
      <FormControlLabel
        control={
          <Switch
            checked={Boolean(form.active)}
            onChange={handleChange("active")}
            color="primary"
          />
        }
        label="Rotina ativa"
      />
    </Box>
  );

  return (
    <>
      <ConfirmationModal
        title={deleteTarget ? `Excluir rotina "${deleteTarget.name}"?` : ""}
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      >
        Esta ação não pode ser desfeita.
      </ConfirmationModal>

      <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
        <DialogTitle>
          {editing
            ? editing === "new"
              ? "Nova rotina"
              : "Editar rotina"
            : "Rotinas do Copiloto"}
        </DialogTitle>
        <DialogContent dividers>
          {editing ? renderForm() : renderList()}
        </DialogContent>
        <Divider />
        <DialogActions>
          {editing ? (
            <>
              <Button onClick={() => setEditing(null)} disabled={saving}>
                Voltar
              </Button>
              <Button
                variant="contained"
                color="primary"
                onClick={handleSave}
                disabled={saving || !form.name.trim()}
              >
                {saving ? <CircularProgress size={20} /> : "Salvar"}
              </Button>
            </>
          ) : (
            <Button onClick={onClose}>Fechar</Button>
          )}
        </DialogActions>
      </Dialog>
    </>
  );
};

export default AiCopilotRoutinesModal;
