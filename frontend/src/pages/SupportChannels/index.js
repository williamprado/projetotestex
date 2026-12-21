import React, { useContext, useEffect, useRef, useState } from "react";
import {
  Button,
  Paper,
  TextField,
  Typography,
  Switch,
  FormControlLabel,
  MenuItem,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  IconButton,
  InputAdornment,
} from "@material-ui/core";
import PaletteIcon from "@material-ui/icons/Palette";
import api from "../../services/api";
import { AuthContext } from "../../context/Auth/AuthContext";
import ColorPicker from "../../components/ColorPicker";
import { useSocket } from "../../context/SocketContext";

const empty = {
  name: "",
  allowedOrigins: [],
  knowledgeUrls: [],
  welcomeMessage: "Olá! Como podemos ajudar?",
  promptId: null,
  queueId: null,
  internalGlobal: true,
  enabled: true,
  widgetConfig: {
    title: "Olá! Como podemos ajudar?",
    subtitle: "",
    accentColor: "#087f8c",
    helpUrl: "",
    announcements: [],
    quickActions: [],
  },
};
export default function SupportChannels() {
  const { user } = useContext(AuthContext);
  const isSuper = Boolean(user?.super);
  const { isReady, on } = useSocket();
  const [channels, setChannels] = useState([]);
  const listVersion = useRef(0);
  const [form, setForm] = useState(() => ({
    ...empty,
    internalGlobal: isSuper,
  }));
  const [prompts, setPrompts] = useState([]);
  const [queues, setQueues] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [agentOpen, setAgentOpen] = useState(false);
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [deleteChannel, setDeleteChannel] = useState(null);
  const [agent, setAgent] = useState({
    name: "",
    prompt:
      "Você é o assistente de suporte. Responda com base nas fontes do canal e encaminhe ao atendente quando necessário.",
  });
  const createAgent = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/support-channels/agents", agent);
      setPrompts((previous) => [...previous, data]);
      setForm((previous) => ({ ...previous, promptId: data.id }));
      setAgentOpen(false);
    } catch (err) {
      setError(err.response?.data?.error || "Não foi possível criar o agente.");
    } finally {
      setBusy(false);
    }
  };
  const load = async () => {
    const version = ++listVersion.current;
    const { data } = await api.get("/support-channels");
    if (version === listVersion.current) setChannels(data);
  };
  useEffect(() => {
    if (!isSuper) return;
    let active = true, pending = false, queued = false;
    const refresh = async () => {
      if (!active) return;
      if (pending) { queued = true; return; }
      pending = true;
      const version = ++listVersion.current;
      try {
        const { data } = await api.get("/support-channels");
        if (active && version === listVersion.current) {
          setChannels(data);
          setForm(previous => previous.id && !data.some(channel => String(channel.id) === String(previous.id)) ? { ...empty, internalGlobal: isSuper } : previous);
        }
      } catch (_) { if (active) setError("Não foi possível carregar os canais."); }
      finally { pending = false; if (active && queued) { queued = false; refresh(); } }
    };
    refresh();
    const changed = () => { refresh(); window.dispatchEvent(new Event("wa-support-channels-changed")); };
    window.addEventListener("focus", refresh);
    const unsubscribe = isReady && user?.companyId ? on(`company-${user.companyId}-support-channel`, changed) : () => {};
    api
      .get("/support-channels/resources")
      .then(({ data }) => {
        if (active) { setPrompts(data.prompts || []); setQueues(data.queues || []); }
      })
      .catch(() => { if (active) setError("Não foi possível carregar agentes e filas."); });
    return () => { active = false; listVersion.current++; window.removeEventListener("focus", refresh); unsubscribe(); };
  }, [isSuper, isReady, user?.companyId, on]);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api[form.id ? "put" : "post"](
        `/support-channels${form.id ? `/${form.id}` : ""}`,
        {
          ...form,
          allowedOrigins: form.allowedOrigins
            .map((v) => v.trim())
            .filter(Boolean),
          knowledgeUrls: form.knowledgeUrls
            .map((v) => v.trim())
            .filter(Boolean),
        }
      );
      setForm({ ...empty, internalGlobal: isSuper });
      window.dispatchEvent(new Event("wa-support-channels-changed"));
      await load();
    } catch (err) {
      setError(err.response?.data?.error || "Não foi possível salvar o canal.");
    } finally {
      setBusy(false);
    }
  };
  const field = (key, value) =>
    setForm((previous) => ({ ...previous, [key]: value }));
  const removeChannel = async () => {
    if (!deleteChannel || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.delete(`/support-channels/${deleteChannel.id}`);
      listVersion.current++;
      setChannels((previous) => previous.filter((item) => item.id !== deleteChannel.id));
      if (form.id === deleteChannel.id) setForm({ ...empty, internalGlobal: isSuper });
      setDeleteChannel(null);
      window.dispatchEvent(new Event("wa-support-channels-changed"));
    } catch (err) {
      setError(err.response?.data?.error || "Não foi possível excluir o canal. Tente novamente.");
    } finally {
      setBusy(false);
    }
  };
  const embed = (channel) =>
    `<script defer src="${window.location.origin}/support-widget.js?v=20261027-theme" data-channel="${channel.publicId}" data-accent-color="${/^#[0-9a-f]{6}$/i.test(channel.widgetConfig?.accentColor || "") ? channel.widgetConfig.accentColor : "#0f766e"}"></script>`;
  if (!isSuper) return <p>Acesso exclusivo do Super Admin.</p>;
  return (
    <main
      style={{ padding: 24, maxWidth: 1000, width: "100%", overflow: "auto" }}
    >
      <Typography variant="h5">Suporte</Typography>
      <Typography>
        Gerencie o suporte oficial da plataforma. Seus clientes acessam somente
        o widget; as conversas chegam ao atendimento desta empresa. Ative o
        widget nas páginas públicas desejadas.
      </Typography>
      <Typography>
        Canais de suporte com widget, IA e atendimento humano na caixa de
        conversas.
      </Typography>
      {error && (
        <p role="alert" style={{ color: "#b91c1c" }}>
          {error}
        </p>
      )}
      <Paper
        component="form"
        onSubmit={save}
        style={{ padding: 20, margin: "20px 0", display: "grid", gap: 16 }}
      >
        <Typography variant="h6">
          {form.id ? "Editar canal" : "Novo canal de suporte"}
        </Typography>
        <TextField
          required
          label="Nome"
          value={form.name}
          onChange={(e) => field("name", e.target.value)}
          inputProps={{ maxLength: 100 }}
        />
        <TextField
          label="Origens autorizadas (uma por linha)"
          helperText="Exemplo: https://suaempresa.com.br. Informe somente a origem, sem caminhos."
          multiline
          value={form.allowedOrigins.join("\n")}
          onChange={(e) => field("allowedOrigins", e.target.value.split("\n"))}
        />
        <TextField
          select
          label="Agente de IA"
          value={form.promptId || ""}
          onChange={(e) => field("promptId", e.target.value || null)}
        >
          <MenuItem value="">Somente atendimento humano</MenuItem>
          {Array.isArray(prompts) &&
            prompts.map((item) => (
              <MenuItem key={item.id} value={item.id}>
                {item.name}
              </MenuItem>
            ))}
        </TextField>
        <Button onClick={() => setAgentOpen(true)}>
          Criar agente de suporte
        </Button>
        <TextField
          select
          label="Fila de atendimento humano"
          value={form.queueId || ""}
          onChange={(e) => field("queueId", e.target.value || null)}
        >
          <MenuItem value="">Sem fila</MenuItem>
          {queues.map((item) => (
            <MenuItem key={item.id} value={item.id}>
              {item.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          label="URLs de suporte (uma por linha)"
          multiline
          helperText="Até 4 fontes públicas HTTPS usadas pela IA neste canal."
          value={form.knowledgeUrls.join("\n")}
          onChange={(e) => field("knowledgeUrls", e.target.value.split("\n"))}
        />
        <TextField
          label="Mensagem de boas-vindas"
          multiline
          value={form.welcomeMessage}
          onChange={(e) => field("welcomeMessage", e.target.value)}
        />
        <Typography variant="h6">Aparência do widget</Typography>
        {[
          ["title", "Título de boas-vindas", 100],
          ["subtitle", "Texto de apresentação", 240],
          ["helpUrl", "Link da central de ajuda (HTTPS)", 500],
        ].map(([key, label, maxLength]) => (
          <TextField
            key={key}
            label={label}
            value={form.widgetConfig?.[key] || ""}
            inputProps={{ maxLength }}
            onChange={(e) =>
              field("widgetConfig", {
                ...form.widgetConfig,
                [key]: e.target.value,
              })
            }
          />
        ))}
        <TextField
          id="support-widget-accent-color"
          label="Cor principal do widget"
          value={form.widgetConfig?.accentColor || ""}
          inputProps={{ maxLength: 7 }}
          helperText="Escolha na paleta ou informe uma cor hexadecimal, como #087f8c."
          onClick={() => setColorPickerOpen(true)}
          onChange={(e) => field("widgetConfig", { ...form.widgetConfig, accentColor: e.target.value })}
          InputProps={{
            startAdornment: <InputAdornment position="start"><span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: 6, border: "1px solid #cbd5e1", backgroundColor: /^#[0-9a-f]{6}$/i.test(form.widgetConfig?.accentColor || "") ? form.widgetConfig.accentColor : "#087f8c" }} /></InputAdornment>,
            endAdornment: <InputAdornment position="end"><IconButton aria-label="Abrir paleta de cores do widget" onClick={() => setColorPickerOpen(true)}><PaletteIcon /></IconButton></InputAdornment>,
          }}
        />
        {colorPickerOpen && <ColorPicker
          open={colorPickerOpen}
          currentColor={form.widgetConfig?.accentColor || "#087f8c"}
          handleClose={() => setColorPickerOpen(false)}
          onChange={(accentColor) => setForm((previous) => ({ ...previous, widgetConfig: { ...previous.widgetConfig, accentColor } }))}
        />}
        <Typography variant="subtitle2">Atalhos da tela inicial</Typography>
        <Typography variant="body2">
          Sem personalização, o widget exibe pergunta, relato de problema e
          sugestão de melhoria.
        </Typography>
        {(form.widgetConfig?.quickActions || []).map((item, index) => (
          <Paper key={index} style={{ padding: 12, display: "grid", gap: 8 }}>
            {[
              ["label", "Nome do atalho", 100],
              ["description", "Descrição", 240],
            ].map(([key, label, maxLength]) => (
              <TextField
                key={key}
                label={label}
                value={item[key] || ""}
                inputProps={{ maxLength }}
                onChange={(e) =>
                  field("widgetConfig", {
                    ...form.widgetConfig,
                    quickActions: form.widgetConfig.quickActions.map(
                      (entry, i) =>
                        i === index
                          ? { ...entry, [key]: e.target.value }
                          : entry
                    ),
                  })
                }
              />
            ))}
            <Button
              onClick={() =>
                field("widgetConfig", {
                  ...form.widgetConfig,
                  quickActions: form.widgetConfig.quickActions.filter(
                    (_, i) => i !== index
                  ),
                })
              }
            >
              Remover atalho
            </Button>
          </Paper>
        ))}
        <Button
          disabled={(form.widgetConfig?.quickActions || []).length >= 3}
          onClick={() =>
            field("widgetConfig", {
              ...form.widgetConfig,
              quickActions: [
                ...(form.widgetConfig?.quickActions || []),
                { id: `action_${Date.now()}`, label: "", description: "" },
              ],
            })
          }
        >
          Adicionar atalho
        </Button>
        <Typography variant="subtitle2">Novidades e orientações</Typography>
        {(form.widgetConfig?.announcements || []).map((item, index) => (
          <Paper key={index} style={{ padding: 12, display: "grid", gap: 8 }}>
            {[
              ["title", "Título", 100],
              ["text", "Texto", 500],
              ["url", "Link HTTPS (opcional)", 500],
            ].map(([key, label, maxLength]) => (
              <TextField
                key={key}
                label={label}
                value={item[key] || ""}
                inputProps={{ maxLength }}
                onChange={(e) =>
                  field("widgetConfig", {
                    ...form.widgetConfig,
                    announcements: form.widgetConfig.announcements.map(
                      (entry, i) =>
                        i === index
                          ? { ...entry, [key]: e.target.value }
                          : entry
                    ),
                  })
                }
              />
            ))}
            <Button
              onClick={() =>
                field("widgetConfig", {
                  ...form.widgetConfig,
                  announcements: form.widgetConfig.announcements.filter(
                    (_, i) => i !== index
                  ),
                })
              }
            >
              Remover novidade
            </Button>
          </Paper>
        ))}
        <Button
          disabled={(form.widgetConfig?.announcements || []).length >= 4}
          onClick={() =>
            field("widgetConfig", {
              ...form.widgetConfig,
              announcements: [
                ...(form.widgetConfig?.announcements || []),
                { title: "", text: "", url: "" },
              ],
            })
          }
        >
          Adicionar novidade
        </Button>
        <FormControlLabel
          control={
            <Switch
              checked={form.enabled}
              onChange={(e) => field("enabled", e.target.checked)}
            />
          }
          label="Canal ativo"
        />
        {isSuper && (
          <FormControlLabel
            control={
              <Switch
                checked={Boolean(form.internalGlobal)}
                onChange={(e) => field("internalGlobal", e.target.checked)}
              />
            }
            label="Suporte global: todas as empresas e páginas oficiais do sistema"
          />
        )}
        <div>
          <Button
            type="submit"
            color="primary"
            variant="contained"
            disabled={busy}
          >
            Salvar canal
          </Button>
          {form.id && (
            <Button
              onClick={() => setForm({ ...empty, internalGlobal: isSuper })}
            >
              Cancelar edição
            </Button>
          )}
        </div>
      </Paper>
      <Dialog
        open={agentOpen}
        onClose={() => !busy && setAgentOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Criar agente de suporte</DialogTitle>
        <DialogContent>
          <Typography variant="body2">
            Usa a IA global configurada pelo Super Admin e o consumo da empresa.
            As URLs são configuradas no canal.
          </Typography>
          <TextField
            fullWidth
            label="Nome do agente"
            value={agent.name}
            inputProps={{ maxLength: 100 }}
            onChange={(e) =>
              setAgent((previous) => ({ ...previous, name: e.target.value }))
            }
          />
          <TextField
            fullWidth
            multiline
            rows={6}
            label="Instruções"
            value={agent.prompt}
            inputProps={{ maxLength: 12000 }}
            onChange={(e) =>
              setAgent((previous) => ({ ...previous, prompt: e.target.value }))
            }
          />
          {error && <p role="alert">{error}</p>}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setAgentOpen(false)}>
            Cancelar
          </Button>
          <Button
            disabled={busy || !agent.name.trim() || !agent.prompt.trim()}
            onClick={createAgent}
            color="primary"
          >
            Criar agente
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={Boolean(deleteChannel)} onClose={() => !busy && setDeleteChannel(null)} aria-labelledby="delete-support-channel-title" fullWidth maxWidth="sm">
        <DialogTitle id="delete-support-channel-title">Excluir canal de suporte?</DialogTitle>
        <DialogContent>
          <Typography>O canal “{deleteChannel?.name}” será excluído. O widget e suas sessões deixarão de funcionar. Os tickets e as mensagens existentes serão preservados para consulta. Esta ação não pode ser desfeita.</Typography>
          {error && <p role="alert" style={{ color: "#b91c1c" }}>{error}</p>}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setDeleteChannel(null)}>Cancelar</Button>
          <Button disabled={busy} onClick={removeChannel} style={{ color: "#b91c1c" }}>Excluir canal</Button>
        </DialogActions>
      </Dialog>
      {channels.map((channel) => (
        <Paper key={channel.id} style={{ padding: 20, marginBottom: 16 }}>
          <Typography variant="h6">
            {channel.name} · {channel.enabled ? "Ativo" : "Desativado"}
          </Typography>
          <Typography variant="body2">
            As conversas deste canal aparecem em Canais e na caixa de
            atendimento.
          </Typography>
          <TextField
            fullWidth
            label="Código HTML para incorporar no site"
            value={embed(channel)}
            InputProps={{ readOnly: true }}
            style={{ margin: "16px 0" }}
          />
          <Button
            onClick={() =>
              navigator.clipboard
                .writeText(embed(channel))
                .catch(() => setError("Copie o código no campo acima."))
            }
          >
            Copiar código
          </Button>
          <Button disabled={busy} onClick={() => setForm({ ...empty, ...channel })}>
            Editar
          </Button>
          <Button disabled={busy} style={{ color: "#b91c1c" }} onClick={() => { setError(""); setDeleteChannel(channel); }}>
            Excluir canal
          </Button>
        </Paper>
      ))}
    </main>
  );
}
