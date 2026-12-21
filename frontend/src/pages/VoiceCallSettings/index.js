import React, { useCallback, useContext, useEffect, useState } from "react";
import {
  Box, Button, Chip, FormControl, FormControlLabel, Grid, InputLabel,
  MenuItem, Paper, Select, Switch, Typography,
} from "@material-ui/core";
import QRCode from "qrcode.react";
import { toast } from "react-toastify";
import { AuthContext } from "../../context/Auth/AuthContext";
import { useWebphone } from "../../context/WebphoneContext";
import { usePlanPermissions } from "../../context/PlanPermissionsContext";
import {
  defaultCallProviderSettings,
  getWaCallsVoiceStatus,
  logoutWaCallsVoice,
  pairWaCallsVoice,
  pairWacallsConnection,
  deleteWacallsConnection,
  renameWacallsConnection,
  updateCallProviderSettings,
} from "../../services/callProviderService";
import { listVoiceAgents } from "../../services/voiceCenter";

const VoiceCallSettings = () => {
  const { user } = useContext(AuthContext);
  const { wacalls: canUseWacalls } = usePlanPermissions();
  const wacallsEnabled = canUseWacalls;
  const { callProviderSettings, loadCallProviderSettings, status: sipStatus, currentExtension } = useWebphone();
  const isAdmin = user?.profile === "admin" || user?.profile === "super";
  const [form, setForm] = useState(defaultCallProviderSettings);
  const [saving, setSaving] = useState(false);
  const [pairing, setPairing] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState(null);
  const [statusError, setStatusError] = useState("");
  const [voiceAgents, setVoiceAgents] = useState([]);
  const [newWacallsConnectionId, setNewWacallsConnectionId] = useState(null);

  useEffect(() => {
    setForm({ ...defaultCallProviderSettings, ...(callProviderSettings || {}), defaultProvider: "sip" });
  }, [callProviderSettings]);

  useEffect(() => {
    if (!wacallsEnabled) return undefined;
    listVoiceAgents().then(setVoiceAgents).catch(() => setVoiceAgents([]));
    return undefined;
  }, [wacallsEnabled]);

  const refreshStatus = useCallback(async () => {
    if (!wacallsEnabled) return null;
    try {
      const status = await getWaCallsVoiceStatus();
      setStatusError("");
      setVoiceStatus(status);
      return status;
    } catch (_error) {
      setStatusError("Não foi possível consultar o Wacalls. A conexão não pôde ser confirmada.");
      setVoiceStatus(null);
      return null;
    }
  }, [wacallsEnabled]);

  useEffect(() => {
    if (!wacallsEnabled) return undefined;
    refreshStatus();
    const timer = window.setInterval(refreshStatus, 5000);
    return () => window.clearInterval(timer);
  }, [refreshStatus]);

  const change = field => event => {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    setForm(current => ({ ...current, [field]: value }));
  };

  const save = async () => {
    if (!isAdmin) return;
    setSaving(true);
    try {
      await updateCallProviderSettings({
        defaultProvider: "sip",
        sipEnabled: form.sipEnabled,
        whatsmeowVoipEnabled: form.whatsmeowVoipEnabled,
        rejectCallsDefault: form.rejectCallsDefault,
        businessHoursEnabled: form.businessHoursEnabled,
        settings: {
          ...(form.settings || {}),
          wacallsInboundMode: form.settings?.wacallsInboundMode === "ai" ? "ai" : "webphone",
          wacallsVoiceAgentId: form.settings?.wacallsVoiceAgentId ? Number(form.settings.wacallsVoiceAgentId) : null,
          wacallsOutboundVoiceAgentId: form.settings?.wacallsOutboundVoiceAgentId ? Number(form.settings.wacallsOutboundVoiceAgentId) : null,
        },
      });
      await loadCallProviderSettings();
      toast.success("Configurações de telefonia salvas.");
    } catch (error) {
      toast.error(error?.response?.data?.error || "Não foi possível salvar as configurações.");
    } finally {
      setSaving(false);
    }
  };

  const pair = async () => {
    setPairing(true);
    try {
      const name = window.prompt("Nome do canal Wacalls", "Wacalls voice");
      if (!name) return;
      const created = await pairWaCallsVoice(name);
      if (created?.id) setNewWacallsConnectionId(created.id);
      await refreshStatus();
    } catch (error) {
      toast.error(error?.response?.data?.error || "Falha ao iniciar o pareamento.");
    } finally {
      setPairing(false);
    }
  };

  const unpair = async () => {
    try {
      await logoutWaCallsVoice();
      await refreshStatus();
    } catch (error) {
      toast.error(error?.response?.data?.error || "Falha ao desconectar o número de voz.");
    }
  };

  return (
    <Box display="flex" flexDirection="column" gridGap={16}>
      <Paper style={{ padding: 24, borderRadius: 16 }}>
        <Typography variant="h5" style={{ fontWeight: 800 }}>Configurações de telefonia</Typography>
        <Typography color="textSecondary">Confira registro, pareamento e agente receptivo antes de atender chamadas.</Typography>
        <Typography variant="h6" style={{ fontWeight: 800, marginTop: 16 }}>Prontidão dos canais</Typography>
        <Box display="flex" flexWrap="wrap" gridGap={12} mt={2}>
          <Chip label={`SIP: ${!form.sipEnabled ? "desabilitado" : ["connected", "in-call"].includes(sipStatus) ? "registrado neste navegador" : "registro não confirmado"}`} />
          <Chip label={`Ramal: ${currentExtension?.extension || currentExtension?.number || "não identificado"}`} />
          {wacallsEnabled && <Chip label={`Wacalls: ${form.whatsmeowVoipEnabled ? "habilitado" : "desabilitado"} · ${(voiceStatus?.connections || []).filter(connection => connection.paired).length} número(s) pareado(s)`} />}
        </Box>
        {wacallsEnabled && <Typography variant="body2" style={{ marginTop: 12 }} color="textSecondary">Habilitar Wacalls permite o uso do canal; cada número ainda precisa estar pareado e ter um agente ativo. O status legado não representa o registro SIP do navegador.</Typography>}
        {statusError && <Box mt={2} role="alert"><Typography color="error">{statusError}</Typography><Button onClick={refreshStatus}>Consultar novamente</Button></Box>}
      </Paper>

      <Paper style={{ padding: 24, borderRadius: 16 }}>
        <Typography variant="h6" style={{ fontWeight: 800, marginBottom: 16 }}>Telefonia</Typography>
        <Grid container spacing={2} alignItems="center">
          <Grid item xs={12} md={4}>
            <FormControl variant="outlined" size="small" fullWidth>
              <InputLabel>Provider padrão</InputLabel>
              <Select value={form.defaultProvider || "sip"} onChange={change("defaultProvider")} label="Provider padrão" disabled={!isAdmin || saving}>
                <MenuItem value="sip">SIP / Webphone</MenuItem>
              </Select>
            </FormControl>
            <Typography variant="caption" color="textSecondary">SIP é a linha padrão. Wacalls é selecionado no discador.</Typography>
          </Grid>
          <Grid item xs={12} md={4}>
            <FormControlLabel control={<Switch color="primary" checked={form.sipEnabled !== false} onChange={change("sipEnabled")} disabled={!isAdmin || saving} />} label="SIP ativo" />
          </Grid>
          <Grid item xs={12} md={4} style={{ display: wacallsEnabled ? undefined : "none" }}>
            <FormControlLabel control={<Switch color="primary" checked={Boolean(form.whatsmeowVoipEnabled)} onChange={change("whatsmeowVoipEnabled")} disabled={!isAdmin || saving} />} label="Wacalls ativo" />
          </Grid>
        </Grid>
      </Paper>

      <Paper style={{ padding: 24, borderRadius: 16, display: wacallsEnabled ? undefined : "none" }}>
        <Typography variant="h6" style={{ fontWeight: 800 }}>Número WhatsApp do Wacalls</Typography>
        <Typography color="textSecondary" style={{ marginBottom: 12 }}>Pareie um número dedicado para chamadas. Não utilize o número de produção.</Typography>
        {voiceStatus?.connections?.length ? voiceStatus.connections.map(connection => (
          <Box key={connection.id} display="flex" alignItems="center" flexWrap="wrap" gridGap={12} mb={2}>
            {(() => {
              const legacy = typeof connection.id === "string" && connection.id.startsWith("legacy-");
              return <>
            <Chip label={`${connection.name}${legacy ? " (legado)" : ""}: ${connection.paired ? connection.number || "Pareado" : connection.status || "Não pareado"}`} style={{ background: connection.paired ? "#dcfce7" : "#fef3c7" }} />
            <Typography variant="caption" color={connection.paired && voiceAgents.some(agent => agent.active && String(agent.id) === String(connection.promptId || form.settings?.wacallsVoiceAgentId)) ? "textSecondary" : "error"}>{connection.paired && voiceAgents.some(agent => agent.active && String(agent.id) === String(connection.promptId || form.settings?.wacallsVoiceAgentId)) ? "Agente receptivo configurado" : "Receptivo IA pendente: confira pareamento e agente ativo"}</Typography>
            {connection.qr && <QRCode value={connection.qr} size={260} includeMargin />}
            {!connection.paired && !connection.qr && String(connection.id) === String(newWacallsConnectionId) && <Typography variant="caption">Aguardando o QR ser recebido pelo Wacalls…</Typography>}
            {!legacy && <Button size="small" onClick={async () => { try { await pairWacallsConnection(connection.id); await refreshStatus(); } catch (error) { toast.error(error?.response?.data?.error || "Não foi possível gerar outro QR."); } }}>{connection.paired ? "Reiniciar QR" : "Novo QR"}</Button>}
            {!legacy && <FormControl variant="outlined" size="small" style={{ minWidth: 220 }}>
              <InputLabel>Agente para este número</InputLabel>
              <Select value={connection.promptId || ""} label="Agente para este número" disabled={!isAdmin || !form.whatsmeowVoipEnabled} onChange={async event => {
                try { await renameWacallsConnection(connection.id, connection.name, event.target.value || null); await refreshStatus(); }
                catch (error) { toast.error(error?.response?.data?.error || "Não foi possível salvar o agente do canal."); }
              }}>
                <MenuItem value=""><em>Sem agente atribuído</em></MenuItem>
                {voiceAgents.filter(agent => agent.active).map(agent => <MenuItem key={agent.id} value={agent.id}>{agent.name}</MenuItem>)}
              </Select>
            </FormControl>}
            {!legacy && <Button size="small" color="secondary" onClick={async () => {
              if (!window.confirm(`Excluir o canal ${connection.name}?`)) return;
              try { await deleteWacallsConnection(connection.id); await refreshStatus(); }
              catch (error) { toast.error(error?.response?.data?.error || "Não foi possível excluir o canal."); }
            }} disabled={!isAdmin}>Excluir</Button>}
              </>;
            })()}
          </Box>
        )) : voiceStatus?.paired ? (
          <Box display="flex" alignItems="center" gridGap={12}>
            <Chip label={`Conectado: ${(voiceStatus.jid || "").split("@")[0] || "número"}`} style={{ background: "#dcfce7", color: "#166534" }} />
            <Button variant="outlined" color="secondary" onClick={unpair} disabled={!isAdmin}>Desconectar</Button>
          </Box>
        ) : voiceStatus?.qr ? (
          <Box display="flex" flexDirection="column" alignItems="flex-start" gridGap={8}>
            <QRCode value={voiceStatus.qr} size={200} includeMargin />
            <Typography variant="caption">WhatsApp → Aparelhos conectados → Conectar um aparelho</Typography>
          </Box>
        ) : (
          <Button variant="contained" color="primary" onClick={pair} disabled={!isAdmin || pairing}>{pairing ? "Gerando QR..." : "Parear número de voz"}</Button>
        )}
        {voiceStatus?.connections?.length > 0 && <Button style={{ marginTop: 12 }} variant="outlined" color="primary" onClick={pair} disabled={!isAdmin || pairing}>{pairing ? "Gerando QR..." : "Adicionar outro número"}</Button>}
      </Paper>

      <Paper style={{ padding: 24, borderRadius: 16, display: wacallsEnabled ? undefined : "none" }}>
        <Typography variant="h6" style={{ fontWeight: 800 }}>Chamadas recebidas</Typography>
        <Typography color="textSecondary" style={{ marginBottom: 12 }}>
          Escolha como o número pareado no Wacalls deve atender. No modo Webfone a ligação toca no sistema em qualquer módulo e o operador clica em "Atender chamada".
        </Typography>
        <FormControl variant="outlined" size="small" fullWidth style={{ marginBottom: 16 }}>
          <InputLabel>Atendimento</InputLabel>
          <Select
            value={form.settings?.wacallsInboundMode || "webphone"}
            onChange={(event) => setForm((current) => ({
              ...current,
              settings: { ...(current.settings || {}), wacallsInboundMode: event.target.value },
            }))}
            label="Atendimento"
            disabled={!isAdmin || saving || !form.whatsmeowVoipEnabled}
          >
            <MenuItem value="webphone">Webfone (operador atende)</MenuItem>
            <MenuItem value="ai">Agente de IA (atendimento automático)</MenuItem>
          </Select>
        </FormControl>
        {(form.settings?.wacallsInboundMode || "webphone") === "ai" && (
          <>
            <Typography color="textSecondary" style={{ marginBottom: 12 }}>
              Chamadas recebidas pelo número pareado no Wacalls serão atendidas por este agente. A conversa usa o serviço de voz e as configurações globais de IA.
            </Typography>
            <FormControl variant="outlined" size="small" fullWidth>
              <InputLabel>Agente de voz</InputLabel>
              <Select
                value={form.settings?.wacallsVoiceAgentId || ""}
                onChange={(event) => setForm((current) => ({
                  ...current,
                  settings: { ...(current.settings || {}), wacallsVoiceAgentId: event.target.value },
                }))}
                label="Agente de voz"
                disabled={!isAdmin || saving || !form.whatsmeowVoipEnabled}
              >
                <MenuItem value=""><em>Não atender chamadas automaticamente</em></MenuItem>
                {voiceAgents.filter((agent) => agent.active).map((agent) => (
                  <MenuItem key={agent.id} value={agent.id}>{agent.name}</MenuItem>
                ))}
              </Select>
            </FormControl>
            {!form.settings?.wacallsVoiceAgentId && <Typography color="error" variant="body2" style={{ marginTop: 12 }}>Sem agente receptivo padrão. Números sem agente próprio não estão configurados para atendimento automático por IA.</Typography>}
          </>
        )}
      </Paper>

      <Paper style={{ padding: 24, borderRadius: 16, display: wacallsEnabled ? undefined : "none" }}>
        <Typography variant="h6" style={{ fontWeight: 800 }}>Agente de IA para ligações de saída</Typography>
        <Typography color="textSecondary" style={{ marginBottom: 12 }}>
          Usado quando o operador liga com "Ligar com IA" no Webfone (discador e sequências): o agente faz a chamada e conversa com o lead. Canais sem agente próprio usam este padrão.
        </Typography>
        <FormControl variant="outlined" size="small" fullWidth>
          <InputLabel>Agente de voz (saída)</InputLabel>
          <Select
            value={form.settings?.wacallsOutboundVoiceAgentId || ""}
            onChange={(event) => setForm((current) => ({
              ...current,
              settings: { ...(current.settings || {}), wacallsOutboundVoiceAgentId: event.target.value },
            }))}
            label="Agente de voz (saída)"
            disabled={!isAdmin || saving || !form.whatsmeowVoipEnabled}
          >
            <MenuItem value=""><em>Usar o agente do canal</em></MenuItem>
            {voiceAgents.filter((agent) => agent.active).map((agent) => (
              <MenuItem key={agent.id} value={agent.id}>{agent.name}</MenuItem>
            ))}
          </Select>
        </FormControl>
      </Paper>

      <Paper style={{ padding: 24, borderRadius: 16 }}>
        <Typography variant="h6" style={{ fontWeight: 800 }}>Comportamento de chamadas</Typography>
        <Box display="flex" flexWrap="wrap" gridGap={24}>
          <FormControlLabel control={<Switch color="primary" checked={Boolean(form.rejectCallsDefault)} onChange={change("rejectCallsDefault")} disabled={!isAdmin || saving} />} label="Rejeitar chamadas por padrão" />
          <FormControlLabel control={<Switch color="primary" checked={Boolean(form.businessHoursEnabled)} onChange={change("businessHoursEnabled")} disabled={!isAdmin || saving} />} label="Usar horário comercial" />
        </Box>
        <Box mt={2}><Button variant="contained" color="primary" onClick={save} disabled={!isAdmin || saving}>{saving ? "Salvando..." : "Salvar configurações"}</Button></Box>
      </Paper>
    </Box>
  );
};

export default VoiceCallSettings;
