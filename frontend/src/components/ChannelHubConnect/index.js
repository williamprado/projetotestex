import React, { useCallback, useEffect, useState } from "react";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  Paper,
  Tooltip,
  Typography,
  TextField,
  MenuItem
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import WhatsAppIcon from "@material-ui/icons/WhatsApp";
import InstagramIcon from "@material-ui/icons/Instagram";
import FacebookIcon from "@material-ui/icons/Facebook";
import MusicNoteIcon from "@material-ui/icons/MusicNote";
import LinkOffIcon from "@material-ui/icons/LinkOff";
import RefreshIcon from "@material-ui/icons/Refresh";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import ConfirmationModal from "../ConfirmationModal";

const useStyles = makeStyles(theme => ({
  paper: {
    padding: theme.spacing(2.5),
    borderRadius: 16,
    marginBottom: theme.spacing(2),
    border: "1px solid #e2e8f0"
  },
  channelCard: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    border: "1px solid #e2e8f0",
    borderRadius: 12,
    padding: theme.spacing(1.5, 2),
    minWidth: 240,
    gap: 12
  },
  accountRow: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    marginTop: 4
  },
  usageChip: {
    fontSize: 11,
    fontWeight: 700,
    height: 20,
    marginLeft: 8
  },
  disconnectButton: {
    textTransform: "none",
    fontWeight: 600,
    borderRadius: 8,
    padding: "2px 10px",
    minWidth: 0,
    color: "#b91c1c",
    borderColor: "#fca5a5",
    backgroundColor: "#fef2f2",
    "&:hover": {
      backgroundColor: "#fee2e2",
      borderColor: "#f87171"
    }
  }
}));

const CHANNEL_META = {
  whatsapp: { label: "WhatsApp", icon: <WhatsAppIcon style={{ color: "#25d366" }} /> },
  instagram: { label: "Instagram", icon: <InstagramIcon style={{ color: "#e1306c" }} /> },
  facebook: { label: "Facebook", icon: <FacebookIcon style={{ color: "#1877f2" }} /> },
  tiktok: { label: "TikTok", icon: <MusicNoteIcon /> }
};

// Seção "API Canais" (hub Zernio) na aba Canais da empresa: mostra os canais
// liberados pelo superadmin e conecta plug-and-play via OAuth hosted.
// Só renderiza quando o plano tem "API Canais" E a empresa tem chave atribuída.
const ChannelHubConnect = () => {
  const classes = useStyles();
  const [selectedSettings, setSelectedSettings] = useState({});
  const [state, setState] = useState(null);
  const [connecting, setConnecting] = useState("");
  const [disconnecting, setDisconnecting] = useState("");
  const [accountToDisconnect, setAccountToDisconnect] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/channel-hub/my");
      setState(data);
      if (data.enabled) await api.post("/channel-hub/sync-connections").catch(toastError);
    } catch (_err) {
      setState({ enabled: false });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // O popup de conexão avisa quando concluir (página /hub-conectado) —
  // atualizamos as contas automaticamente, sem o usuário clicar em nada.
  useEffect(() => {
    const onMessage = event => {
      if (event.origin === window.location.origin && event.data?.type === "channel-hub-connected") {
        toast.success("Conta conectada!");
        load();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [load]);

  if (!state?.enabled) return null;

  const handleConnect = async platform => {
    setConnecting(platform);
    try {
      const selected = (state.configurations || []).find(item => item.id === selectedSettings[platform] && item.channelUsage.some(usage => usage.channel === platform && usage.canConnect));
      const { data } = await api.post("/channel-hub/connect-link", { platform, settingId: selected?.id });
      if (data?.url) {
        // Popup centrado estilo modal (a Meta bloqueia OAuth em iframe):
        // o usuário autoriza e a janela fecha sozinha de volta ao AtendZappy
        const width = 560;
        const height = 720;
        const left = Math.max(0, (window.screen.width - width) / 2);
        const top = Math.max(0, (window.screen.height - height) / 2);
        window.open(
          data.url,
          "hub-connect",
          `width=${width},height=${height},left=${left},top=${top},toolbar=no,menubar=no,location=no,status=no`
        );
      }
    } catch (err) {
      toastError(err);
    } finally {
      setConnecting("");
    }
  };

  const handleDisconnect = async () => {
    const account = accountToDisconnect;
    if (!account) return;

    setDisconnecting(account.id);
    try {
      await api.post("/channel-hub/disconnect", { accountId: account.id });
      toast.success("Conta desconectada.");
      await load();
    } catch (err) {
      toastError(err);
    } finally {
      setDisconnecting("");
      setAccountToDisconnect(null);
    }
  };

  const accounts = state.accounts || [];

  // O backend manda, por canal, o limite contratado e quantas contas ja estao
  // em uso (channelUsage). Empresas salvas antes dos limites por canal nao tem
  // esse campo: nesse caso caimos no teto global accountLimit, que era a unica
  // regra existente — assim a tela nunca deixa de funcionar.
  const usageByChannel = (state.channelUsage || []).reduce((acc, item) => {
    acc[item.channel] = item;
    return acc;
  }, {});

  const resolveUsage = (channel, channelAccounts) => {
    const fromApi = usageByChannel[channel];
    if (fromApi) return fromApi;

    const limit = Number.isFinite(state.accountLimit) ? state.accountLimit : 0;
    return {
      channel,
      limit,
      used: channelAccounts.length,
      canConnect: accounts.length < limit
    };
  };

  return (
    <Paper className={classes.paper} elevation={0}>
      <Box display="flex" alignItems="center" justifyContent="space-between" mb={1.5}>
        <Box>
          <Typography variant="subtitle1" style={{ fontWeight: 700 }}>
            🌐 Canais Sociais (Hub)
          </Typography>
          <Typography variant="body2" color="textSecondary">
            Conecte suas contas oficiais — {accounts.length}/{state.accountLimit} conta(s) em uso
          </Typography>
        </Box>
        <Tooltip title="Atualizar contas conectadas">
          <IconButton size="small" onClick={load}>
            <RefreshIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>

      {state.configurations?.some(item => !item.available) && <Typography color="error" variant="body2">Uma configuração Zernio não pôde ser consultada. Verifique a chave e atualize novamente.</Typography>}
      <Box display="flex" flexWrap="wrap" style={{ gap: 12 }}>
        {(state.channels || []).map(channel => {
          const meta = CHANNEL_META[channel] || { label: channel, icon: null };
          const channelAccounts = accounts.filter(account => account.platform === channel);
          const usage = resolveUsage(channel, channelAccounts);
          const choices = (state.configurations || []).filter(item => item.channelUsage.some(entry => entry.channel === channel && entry.canConnect));
          const canConnect = usage.canConnect;
          const blockedByGlobal =
            !canConnect && usage.used < usage.limit;
          return (
            <Box key={channel} className={classes.channelCard}>
              <Box display="flex" alignItems="center" style={{ gap: 10 }}>
                {meta.icon}
                <Box>
                  <Box display="flex" alignItems="center">
                    <Typography style={{ fontWeight: 600 }}>{meta.label}</Typography>
                    <Chip
                      size="small"
                      className={classes.usageChip}
                      label={`${usage.used}/${usage.limit}`}
                      style={
                        usage.used >= usage.limit
                          ? { backgroundColor: "#fee2e2", color: "#b91c1c" }
                          : { backgroundColor: "#e0f2fe", color: "#0369a1" }
                      }
                    />
                  </Box>
                  {choices.length > 1 && (
                    <TextField select size="small" label="Configuração Zernio" value={choices.some(item => item.id === selectedSettings[channel]) ? selectedSettings[channel] : ""} onChange={event => setSelectedSettings(previous => ({ ...previous, [channel]: event.target.value }))}>
                      <MenuItem value="">Automática (com vaga)</MenuItem>
                      {choices.map(item => <MenuItem key={item.id} value={item.id}>Configuração #{item.id}</MenuItem>)}
                    </TextField>
                  )}
                  {channel === "tiktok" && <Typography variant="caption" display="block" color="textSecondary">Mensagens: conta Business; respostas em até 48h. Texto ou imagem JPG/PNG até 3 MB.</Typography>}
                  {channelAccounts.length ? (
                    channelAccounts.map(account => (
                      <Box key={account.id} className={classes.accountRow}>
                        <Chip
                          size="small"
                          label={`${account.username || "conectado"} · #${account.settingId}`}
                          style={{ backgroundColor: "#dcfce7", color: "#166534" }}
                        />
                        <Button
                          size="small"
                          variant="outlined"
                          className={classes.disconnectButton}
                          startIcon={<LinkOffIcon style={{ fontSize: 15 }} />}
                          disabled={disconnecting === account.id}
                          onClick={() => setAccountToDisconnect(account)}
                        >
                          {disconnecting === account.id ? (
                            <CircularProgress size={12} />
                          ) : (
                            "Desconectar"
                          )}
                        </Button>
                      </Box>
                    ))
                  ) : (
                    <Typography variant="caption" color="textSecondary">
                      Não conectado
                    </Typography>
                  )}
                </Box>
              </Box>
              {canConnect ? (
                <Button
                  size="small"
                  variant="contained"
                  color="primary"
                  disabled={Boolean(connecting)}
                  onClick={() => handleConnect(channel)}
                >
                  {connecting === channel ? (
                    <CircularProgress size={14} />
                  ) : channelAccounts.length ? (
                    "Conectar outra"
                  ) : (
                    "Conectar"
                  )}
                </Button>
              ) : (
                <Tooltip
                  title={
                    blockedByGlobal
                      ? "Limite total de contas da empresa atingido. Desconecte uma conta de outro canal ou contrate mais contas."
                      : `Limite de ${usage.limit} conta(s) neste canal atingido. Desconecte uma conta ou contrate mais contas deste canal.`
                  }
                >
                  <span>
                    <Button size="small" variant="contained" color="primary" disabled>
                      Conectar
                    </Button>
                  </span>
                </Tooltip>
              )}
            </Box>
          );
        })}
      </Box>

      <ConfirmationModal
        title="Desconectar conta"
        open={Boolean(accountToDisconnect)}
        onClose={() => setAccountToDisconnect(null)}
        onConfirm={handleDisconnect}
      >
        {`A conta ${
          accountToDisconnect?.username || accountToDisconnect?.platform || ""
        } será desconectada do hub. As conversas já recebidas continuam no sistema, mas novas mensagens deixam de chegar até você conectar de novo.`}
      </ConfirmationModal>
    </Paper>
  );
};

export default ChannelHubConnect;
