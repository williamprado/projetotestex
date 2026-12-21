import React, { useState, useEffect, useCallback } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  List,
  ListItem,
  ListItemText,
  IconButton,
  Typography,
  Box,
  Chip,
  Tooltip,
  CircularProgress,
  Switch,
  Tabs,
  Tab,
} from "@material-ui/core";
import AddIcon from "@material-ui/icons/Add";
import EditIcon from "@material-ui/icons/Edit";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import WifiTetheringIcon from "@material-ui/icons/WifiTethering";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import ConfirmationModal from "../ConfirmationModal";
import AiCopilotWebhooksPanel from "../AiCopilotWebhooksPanel";

const emptyForm = { name: "", url: "", authToken: "", active: true };

const AiCopilotMcpModal = ({ open, onClose }) => {
  const [servers, setServers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  // "mcp": servidores MCP; "webhooks": URLs de entrada com instruções.
  const [tab, setTab] = useState("mcp");

  const loadServers = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/ai-copilot/mcp-servers");
      setServers(Array.isArray(data) ? data : []);
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setEditing(null);
      loadServers();
    }
  }, [open, loadServers]);

  const handleSave = async () => {
    setSaving(true);
    try {
      if (editing === "new") {
        await api.post("/ai-copilot/mcp-servers", form);
        toast.success("Integração adicionada.");
      } else {
        await api.put(`/ai-copilot/mcp-servers/${editing.id}`, form);
        toast.success("Integração atualizada.");
      }
      setEditing(null);
      loadServers();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (server) => {
    setTestingId(server.id);
    try {
      const { data } = await api.post(`/ai-copilot/mcp-servers/${server.id}/test`);
      if (data.ok) {
        toast.success(`Conectado — ${data.toolCount} ferramenta(s) disponível(is).`);
      } else {
        toast.error(`Falha na conexão: ${data.error}`);
      }
      loadServers();
    } catch (err) {
      toastError(err);
    } finally {
      setTestingId(null);
    }
  };

  const handleToggle = async (server) => {
    try {
      await api.put(`/ai-copilot/mcp-servers/${server.id}`, {
        name: server.name,
        url: server.url,
        active: !server.active,
      });
      loadServers();
    } catch (err) {
      toastError(err);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/ai-copilot/mcp-servers/${deleteTarget.id}`);
      toast.success("Integração removida.");
      setDeleteTarget(null);
      loadServers();
    } catch (err) {
      toastError(err);
    }
  };

  return (
    <>
      <ConfirmationModal
        title={deleteTarget ? `Remover integração "${deleteTarget.name}"?` : ""}
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      >
        O Copiloto deixará de usar as ferramentas deste servidor.
      </ConfirmationModal>

      <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
        <DialogTitle>Integrações do Copiloto</DialogTitle>
        <Tabs
          value={tab}
          onChange={(_, value) => {
            setTab(value);
            setEditing(null);
          }}
          indicatorColor="primary"
          textColor="primary"
          variant="fullWidth"
        >
          <Tab value="mcp" label="Servidores MCP" />
          <Tab value="webhooks" label="Webhooks de entrada" />
        </Tabs>
        <DialogContent dividers>
          {tab === "webhooks" ? (
            <AiCopilotWebhooksPanel />
          ) : editing ? (
            <Box display="flex" flexDirection="column" gridGap={12}>
              <TextField
                label="Nome"
                variant="outlined"
                size="small"
                value={form.name}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, name: event.target.value }))
                }
                placeholder="Ex.: ERP, Google Calendar, n8n"
              />
              <TextField
                label="URL do servidor MCP (HTTPS)"
                variant="outlined"
                size="small"
                value={form.url}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, url: event.target.value }))
                }
                placeholder="https://mcp.exemplo.com/mcp"
              />
              <TextField
                label={
                  editing === "new"
                    ? "Token de autenticação (opcional)"
                    : "Token (deixe vazio para manter o atual)"
                }
                variant="outlined"
                size="small"
                type="password"
                value={form.authToken}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, authToken: event.target.value }))
                }
              />
              <Typography variant="caption" color="textSecondary">
                As ferramentas deste servidor ficam disponíveis para o
                especialista Geral do Copiloto. Conecte apenas servidores
                confiáveis — eles recebem os dados enviados pela IA.
              </Typography>
            </Box>
          ) : loading ? (
            <Box display="flex" justifyContent="center" padding={3}>
              <CircularProgress size={28} />
            </Box>
          ) : (
            <>
              <Button
                variant="outlined"
                color="primary"
                startIcon={<AddIcon />}
                onClick={() => {
                  setForm(emptyForm);
                  setEditing("new");
                }}
                style={{ marginBottom: 12 }}
              >
                Nova integração
              </Button>
              {servers.length === 0 ? (
                <Typography variant="body2" color="textSecondary">
                  Nenhuma integração MCP configurada. Conecte servidores MCP
                  (ERP, agenda, planilhas, n8n...) para o Copiloto usar as
                  ferramentas deles nas conversas.
                </Typography>
              ) : (
                <List dense>
                  {servers.map((server) => (
                    <ListItem key={server.id} divider>
                      <ListItemText
                        primary={server.name}
                        secondary={
                          <span>
                            {server.url}
                            {server.lastStatus && (
                              <Chip
                                size="small"
                                variant="outlined"
                                label={
                                  server.lastStatus === "ok"
                                    ? "Conectado"
                                    : "Erro na última conexão"
                                }
                                style={{
                                  marginLeft: 8,
                                  color:
                                    server.lastStatus === "ok"
                                      ? "#2e7d32"
                                      : "#c62828",
                                }}
                              />
                            )}
                          </span>
                        }
                        secondaryTypographyProps={{ component: "div" }}
                      />
                      <Tooltip title="Testar conexão">
                        <span>
                          <IconButton
                            size="small"
                            onClick={() => handleTest(server)}
                            disabled={testingId === server.id}
                          >
                            {testingId === server.id ? (
                              <CircularProgress size={18} />
                            ) : (
                              <WifiTetheringIcon fontSize="small" />
                            )}
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Switch
                        size="small"
                        checked={Boolean(server.active)}
                        onChange={() => handleToggle(server)}
                        color="primary"
                      />
                      <IconButton
                        size="small"
                        onClick={() => {
                          setForm({
                            name: server.name,
                            url: server.url,
                            authToken: "",
                            active: server.active,
                          });
                          setEditing(server);
                        }}
                      >
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        onClick={() => setDeleteTarget(server)}
                      >
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </ListItem>
                  ))}
                </List>
              )}
            </>
          )}
        </DialogContent>
        <DialogActions>
          {tab === "webhooks" ? (
            <Button onClick={onClose}>Fechar</Button>
          ) : editing ? (
            <>
              <Button onClick={() => setEditing(null)} disabled={saving}>
                Voltar
              </Button>
              <Button
                variant="contained"
                color="primary"
                onClick={handleSave}
                disabled={saving || !form.name.trim() || !form.url.trim()}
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

export default AiCopilotMcpModal;
