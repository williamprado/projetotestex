import React, { useState, useEffect, useCallback } from "react";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Typography,
  TextField,
  MenuItem,
  makeStyles
} from "@material-ui/core";
import PlayCircleOutlineIcon from "@mui/icons-material/PlayCircleOutline";
import StopIcon from "@mui/icons-material/Stop";
import ComputerIcon from "@mui/icons-material/Computer";
import VisibilityIcon from "@mui/icons-material/Visibility";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { toast } from "react-toastify";

const useStyles = makeStyles(() => ({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
    padding: 16,
    borderRadius: 12,
    border: "1px solid rgba(0,0,0,0.07)",
    background: "#fff",
    color: "#111b21"
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: 10
  },
  title: {
    fontSize: 15,
    fontWeight: 800,
    letterSpacing: 0.4,
    textTransform: "uppercase"
  },
  subtitle: {
    fontSize: 12.5,
    color: "#667781",
    marginTop: 2
  },
  screen: {
    position: "relative",
    width: "100%",
    aspectRatio: "16 / 9",
    borderRadius: 10,
    border: "1px solid rgba(0,0,0,0.08)",
    background: "#0b0c10",
    overflow: "hidden",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#64748b",
    fontSize: 13
  },
  canvas: {
    width: "100%",
    height: "100%",
    objectFit: "contain"
  },
  placeholder: {
    textAlign: "center",
    padding: 24
  },
  placeholderIcon: {
    fontSize: 56,
    color: "#334155",
    marginBottom: 10
  },
  controls: {
    display: "flex",
    gap: 8,
    flexWrap: "wrap",
    marginTop: 10
  },
  btnStart: {
    background: "#0b6b52",
    color: "#fff",
    textTransform: "none",
    fontWeight: 700,
    borderRadius: 8,
    "&:hover": { background: "#0a5f49" },
    "&.Mui-disabled": { background: "#cbd5d0" }
  },
  btnStop: {
    background: "#dc2626",
    color: "#fff",
    textTransform: "none",
    fontWeight: 700,
    borderRadius: 8,
    "&:hover": { background: "#b91c1c" }
  },
  btnNew: {
    textTransform: "none",
    fontWeight: 700,
    borderRadius: 8,
    color: "#0b6b52",
    border: "1px solid #0b6b52",
    "&:hover": { background: "#e6f7f1" }
  },
  list: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    marginTop: 10,
    maxHeight: 220,
    overflowY: "auto"
  },
  item: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "8px 12px",
    borderRadius: 8,
    border: "1px solid rgba(0,0,0,0.06)",
    background: "#f6f8f9",
    fontSize: 12.5
  },
  itemInfo: {
    display: "flex",
    alignItems: "center",
    gap: 8
  },
  statusBadge: {
    fontSize: 10,
    fontWeight: 800,
    textTransform: "uppercase",
    borderRadius: 6,
    padding: "2px 8px",
    color: "#fff"
  },
  statusStarting: { background: "#ed6c02" },
  statusRunning: { background: "#059669" },
  statusStopping: { background: "#ea580c" },
  statusStopped: { background: "#64748b" },
  statusError: { background: "#dc2626" },
  dialogPaper: {
    width: "90vw",
    maxWidth: 1100,
    maxHeight: "85vh"
  }
}));

const STATUS_COLOR = {
  starting: "statusStarting",
  running: "statusRunning",
  stopping: "statusStopping",
  stopped: "statusStopped",
  error: "statusError"
};

const STATUS_LABEL = {
  starting: "Iniciando",
  running: "Ao vivo",
  stopping: "Encerrando",
  stopped: "Encerrada",
  error: "Erro"
};

export default function AgentComputerPanel({ open, onClose, onSessionStarted }) {
  const classes = useStyles();
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [agentKey, setAgentKey] = useState("geral");

  const fetchSessions = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/agent-computer/sessions");
      setSessions(Array.isArray(data) ? data : []);
      const running = data.find((s) => s.status === "running");
      if (running) setActiveSessionId(running.id);
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSessions();
    // eslint-disable-next-line no-console
  }, [fetchSessions]);

  const handleStart = async () => {
    setCreating(true);
    try {
      const session = await api.post("/agent-computer/sessions", { agentKey });
      setActiveSessionId(session.data.id);
      setSessions((prev) => [session.data, ...prev]);
      if (onSessionStarted) onSessionStarted(session.data);
      toast.success("Sessao do Computador do Agente iniciada.");
    } catch (err) {
      toastError(err);
    } finally {
      setCreating(false);
    }
  };

  const handleStop = async (id) => {
    try {
      await api.delete(`/agent-computer/sessions/${id}`);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeSessionId === id) setActiveSessionId(null);
      toast.success("Sessao encerrada.");
    } catch (err) {
      toastError(err);
    }
  };

  const session = sessions.find((s) => s.id === activeSessionId);
  const isRunning = session && session.status === "running";

  return (
    <Box>
      <Box className={classes.header}>
        <ComputerIcon style={{ fontSize: 22, color: "#0b6b52" }} />
        <Box>
          <Typography className={classes.title}>Computador do Agente</Typography>
          <Typography className={classes.subtitle}>
            Sessao de navegador controlada por IA com transmissao ao vivo da tela
          </Typography>
        </Box>
      </Box>

      <Box className={classes.controls}>
        <Button
          className={classes.btnStart}
          variant="contained"
          startIcon={<PlayCircleOutlineIcon fontSize="small" />}
          disabled={creating || loading || sessions.length > 0}
          onClick={handleStart}
        >
          {creating ? <CircularProgress size={18} style={{ color: "#fff" }} /> : "Iniciar sessao"}
        </Button>
        {session && (
          <Button
            className={classes.btnStop}
            variant="contained"
            startIcon={<StopIcon fontSize="small" />}
            disabled={session.status === "stopped" || session.status === "stopping"}
            onClick={() => handleStop(session.id)}
          >
            Encerrar sessao
          </Button>
        )}
      </Box>

      {loading && (
        <Typography variant="caption" color="textSecondary">
          Carregando sessoes…
        </Typography>
      )}

      {sessions.length > 0 && (
        <Box className={classes.list}>
          {sessions.map((s) => (
            <Box key={s.id} className={classes.item}>
              <Box className={classes.itemInfo}>
                <Chip
                  size="small"
                  label={s.agentKey === "geral" ? "Geral" : s.agentKey}
                  variant="outlined"
                  style={{ height: 18, fontSize: 10 }}
                />
                <Typography variant="body2">
                  {new Date(s.createdAt).toLocaleString("pt-BR", {
                    hour: "2-digit",
                    minute: "2-digit"
                  })}
                </Typography>
              </Box>
              <Chip
                size="small"
                label={STATUS_LABEL[s.status] || s.status}
                className={`${classes.statusBadge} ${STATUS_COLOR[s.status] || ""}`}
              />
            </Box>
          ))}
        </Box>
      )}

      <Dialog
        open={open}
        onClose={onClose}
        classes={{ paper: classes.dialogPaper }}
        maxWidth="xl"
        fullWidth
      >
        <DialogTitle>
          <ComputerIcon style={{ fontSize: 24, marginRight: 8, verticalAlign: "middle" }} />
          Live screen — Computador do Agente
        </DialogTitle>
        <DialogContent dividers>
          <Box className={classes.screen}>
            {isRunning && session?.streamUrl ? (
              <img
                className={classes.canvas}
                src={session.streamUrl}
                alt="Tela do agente ao vivo"
              />
            ) : (
              <Box className={classes.placeholder}>
                <VisibilityIcon className={classes.placeholderIcon} />
                <Typography variant="body2" color="textSecondary">
                  {isRunning ? "Transmitindo tela do agente…" : "Nenhuma sessao ao vivo"}
                </Typography>
                {!isRunning && (
                  <Typography variant="caption" color="textSecondary">
                    Inicie uma sessao acima para assistir o agente executando tarefas no navegador.
                  </Typography>
                )}
              </Box>
            )}
          </Box>

          <Box mt={2}>
            <TextField
              select
              size="small"
              value={agentKey}
              onChange={(e) => setAgentKey(e.target.value)}
              label="Agente da sessao"
              helperText="Qual especialista controla o navegador"
            >
              <MenuItem value="geral">Geral</MenuItem>
              <MenuItem value="vendas">Vendas</MenuItem>
              <MenuItem value="atendimento">Atendimento</MenuItem>
              <MenuItem value="campanhas">Campanhas</MenuItem>
            </TextField>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Fechar</Button>
          <Button
            variant="contained"
            startIcon={<PlayCircleOutlineIcon />}
            disabled={creating || loading}
            onClick={handleStart}
          >
            Iniciar sessao ao vivo
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
