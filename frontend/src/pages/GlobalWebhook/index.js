import React, { useContext, useEffect, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  InputAdornment,
  Switch,
  TextField,
  Typography
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import SaveIcon from "@material-ui/icons/Save";
import PlayArrowIcon from "@material-ui/icons/PlayArrow";
import LinkIcon from "@material-ui/icons/Link";
import { toast } from "react-toastify";

import api from "../../services/api";
import { AuthContext } from "../../context/Auth/AuthContext";
import ForbiddenPage from "../../components/ForbiddenPage";
import toastError from "../../errors/toastError";

const useStyles = makeStyles(theme => ({
  root: {
    padding: theme.spacing(3),
    height: "100%",
    overflow: "auto"
  },
  header: {
    marginBottom: theme.spacing(3)
  },
  card: {
    borderRadius: 8,
    marginBottom: theme.spacing(2)
  }
}));

const isSuperAdminUser = user =>
  Boolean(user?.super) || user?.profile === "super" ||
  (user?.profile === "admin" && Number(user?.companyId) === 1);

// Módulo Webhook (superadmin): webhook geral N8N que recebe eventos de
// mensagens de TODAS as empresas/tenants. Antes vivia dentro da tela de IA;
// agora é um módulo próprio no menu Administração.
const GlobalWebhook = () => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState(["MESSAGE_RECEIVED", "MESSAGE_SENT"]);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await api.get("/admin/ai/global-webhook");
        if (data) {
          setEnabled(!!data.enabled);
          setUrl(data.url || "");
          setEvents(data.events || ["MESSAGE_RECEIVED", "MESSAGE_SENT"]);
        }
      } catch (err) {
        toastError(err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (user && !isSuperAdminUser(user)) return <ForbiddenPage />;

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.put("/admin/ai/global-webhook", { enabled, url, events });
      toast.success("Webhook Geral salvo com sucesso.");
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!url) {
      toast.error("Informe a URL antes de testar.");
      return;
    }
    setTesting(true);
    try {
      const { data } = await api.post("/admin/ai/global-webhook/test", { url });
      if (data.success) {
        toast.success(`Webhook respondeu com sucesso (status ${data.status}).`);
      } else {
        toast.error(`Webhook falhou: ${data.error || `status ${data.status}`}`);
      }
    } catch (err) {
      toastError(err);
    } finally {
      setTesting(false);
    }
  };

  const handleToggleEvent = event => {
    setEvents(prev =>
      prev.includes(event) ? prev.filter(e => e !== event) : [...prev, event]
    );
  };

  if (loading) {
    return (
      <Box className={classes.root} display="flex" alignItems="center" justifyContent="center">
        <CircularProgress />
      </Box>
    );
  }

  return (
    <div className={classes.root}>
      <div className={classes.header}>
        <Typography variant="h5" style={{ fontWeight: 700 }}>
          Webhook
        </Typography>
        <Typography variant="body2" color="textSecondary">
          Webhook geral do sistema: envia eventos de mensagens de todas as empresas para a sua automação (n8n, Make, etc.).
        </Typography>
      </div>

      <Card className={classes.card}>
        <CardContent>
          <Box display="flex" alignItems="center" style={{ gap: 10, marginBottom: 4 }}>
            <LinkIcon style={{ color: "#2563eb" }} />
            <Typography variant="h6" style={{ fontWeight: 700 }}>Webhook Geral N8N</Typography>
          </Box>
          <Typography variant="body2" color="textSecondary" style={{ marginBottom: 20 }}>
            Recebe eventos de mensagens de <strong>todas as empresas/tenants</strong>. Ideal para manter uma única arquitetura de IA no n8n.
          </Typography>

          <FormControlLabel
            control={
              <Switch
                checked={enabled}
                onChange={e => setEnabled(e.target.checked)}
                color="primary"
              />
            }
            label="Ativar Webhook Geral"
            style={{ marginBottom: 16 }}
          />

          <TextField
            label="URL do Webhook Geral"
            value={url}
            onChange={e => setUrl(e.target.value)}
            variant="outlined"
            fullWidth
            placeholder="https://seu-n8n.com/webhook/ia-global"
            disabled={!enabled}
            style={{ marginBottom: 16 }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <LinkIcon style={{ fontSize: 18, color: "#94a3b8" }} />
                </InputAdornment>
              )
            }}
          />

          <Typography variant="body2" style={{ fontWeight: 600, marginBottom: 8, color: "#475569" }}>
            Eventos
          </Typography>
          <Box style={{ display: "flex", gap: 16, marginBottom: 20 }}>
            {[
              { key: "MESSAGE_RECEIVED", label: "Mensagem recebida" },
              { key: "MESSAGE_SENT", label: "Mensagem enviada" },
            ].map(({ key, label }) => (
              <FormControlLabel
                key={key}
                control={
                  <Checkbox
                    checked={events.includes(key)}
                    onChange={() => handleToggleEvent(key)}
                    color="primary"
                    disabled={!enabled}
                  />
                }
                label={label}
              />
            ))}
          </Box>

          <Box display="flex" style={{ gap: 12 }}>
            <Button
              variant="outlined"
              startIcon={testing ? <CircularProgress size={14} /> : <PlayArrowIcon />}
              onClick={handleTest}
              disabled={!url || testing}
            >
              Testar Webhook
            </Button>
            <Button
              variant="contained"
              color="primary"
              startIcon={saving ? <CircularProgress size={14} /> : <SaveIcon />}
              onClick={handleSave}
              disabled={saving}
            >
              Salvar
            </Button>
          </Box>
        </CardContent>
      </Card>
    </div>
  );
};

export default GlobalWebhook;
