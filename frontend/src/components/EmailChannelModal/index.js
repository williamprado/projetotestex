import React, { useEffect, useState } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Grid,
  TextField,
  Switch,
  FormControlLabel,
  Button,
  CircularProgress,
  Typography,
  Box
} from "@material-ui/core";
import Alert from "@material-ui/lab/Alert";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";

const initialState = {
  name: "",
  status: "CONNECTED",
  emailAddress: "",
  emailDisplayName: "",
  emailSignature: "",
  emailUseCompanySmtp: true,
  emailSmtpHost: "",
  emailSmtpPort: 587,
  emailSmtpSecure: false,
  emailSmtpUser: "",
  emailSmtpPassword: "",
  emailImapHost: "",
  emailImapPort: 993,
  emailImapSecure: true,
  emailImapUser: "",
  emailImapPassword: "",
  emailSyncEnabled: true
};

const EmailChannelModal = ({ open, onClose, emailChannelId }) => {
  const [state, setState] = useState(initialState);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [syncInfo, setSyncInfo] = useState(null);

  useEffect(() => {
    if (!open) return;
    if (!emailChannelId) {
      setState(initialState);
      return;
    }

    const load = async () => {
      setLoading(true);
      try {
        const { data } = await api.get(`/email-channels/${emailChannelId}`);
        setState({
          ...initialState,
          ...data,
          // Switches precisam de boolean: null/undefined vindo do banco viravam
          // "desligado" na tela sem refletir o comportamento real do backend.
          emailUseCompanySmtp: data.emailUseCompanySmtp !== false,
          emailSmtpSecure: Boolean(data.emailSmtpSecure),
          emailImapSecure: data.emailImapSecure !== false,
          emailSyncEnabled: data.emailSyncEnabled !== false,
          emailSmtpPort: data.emailSmtpPort || 587,
          emailImapPort: data.emailImapPort || 993,
          emailImapPassword: "",
          emailSmtpPassword: ""
        });
        setSyncInfo({ lastSyncAt: data.emailLastSyncAt, lastSyncError: data.emailSyncError });
        setTestResult(null);
      } catch (err) {
        toastError(err);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [open, emailChannelId]);

  const handleChange = e => {
    const { name, value, type, checked } = e.target;
    setState(prev => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value
    }));
  };

  const handleTest = async () => {
    if (!emailChannelId) {
      toast.info("Salve o canal antes de testar a conexão.");
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const { data } = await api.post(`/email-channels/${emailChannelId}/test`, state);
      setTestResult(data);
      if (data.smtp?.ok && data.imap?.ok) toast.success("SMTP e IMAP conectados com sucesso.");
      else if (data.smtp?.ok) toast.warn("SMTP OK. IMAP com problema: veja o detalhe abaixo.");
      else toast.error("Falha no SMTP: veja o detalhe abaixo.");
    } catch (err) {
      toastError(err);
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async e => {
    e.preventDefault();
    setSaving(true);
    try {
      if (emailChannelId) {
        await api.put(`/email-channels/${emailChannelId}`, state);
        toast.success("Canal de e-mail atualizado.");
      } else {
        await api.post("/email-channels", state);
        toast.success("Canal de e-mail criado.");
      }
      onClose();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>{emailChannelId ? "Editar canal de e-mail" : "Novo canal de e-mail"}</DialogTitle>
      <DialogContent dividers>
        {loading ? (
          <div style={{ display: "flex", justifyContent: "center", padding: 24 }}>
            <CircularProgress />
          </div>
        ) : (
          <form id="email-channel-form" onSubmit={handleSubmit}>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth name="name" label="Nome do canal" value={state.name} onChange={handleChange} required />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth name="emailAddress" label="E-mail do canal" value={state.emailAddress} onChange={handleChange} required />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth name="emailDisplayName" label="Nome exibicao do remetente" value={state.emailDisplayName} onChange={handleChange} />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth name="status" label="Status" value={state.status} onChange={handleChange} />
              </Grid>
              <Grid item xs={12}>
                <TextField fullWidth multiline rows={2} name="emailSignature" label="Assinatura" value={state.emailSignature} onChange={handleChange} />
              </Grid>

              <Grid item xs={12}>
                <FormControlLabel
                  control={<Switch checked={Boolean(state.emailUseCompanySmtp)} onChange={handleChange} name="emailUseCompanySmtp" color="primary" />}
                  label="Usar SMTP da empresa (configurado em Sistema > SMTP (E-mail))"
                />
                <Typography variant="caption" color="textSecondary" style={{ display: "block", marginTop: -6 }}>
                  Envio: com a chave ligada, usa o SMTP da empresa. Desligada, usa o SMTP próprio abaixo; se ele estiver incompleto, o sistema recorre ao SMTP da empresa.
                  Recebimento: depende do IMAP e da "Sincronização de caixa de entrada" ligada (Gmail exige senha de app com verificação em duas etapas).
                </Typography>
              </Grid>

              {!state.emailUseCompanySmtp && (
                <>
                  <Grid item xs={12} sm={4}>
                    <TextField fullWidth name="emailSmtpHost" label="SMTP host" value={state.emailSmtpHost} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={2}>
                    <TextField fullWidth name="emailSmtpPort" label="SMTP porta" type="number" value={state.emailSmtpPort} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={3}>
                    <TextField fullWidth name="emailSmtpUser" label="SMTP usuario" value={state.emailSmtpUser} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={3}>
                    <TextField fullWidth name="emailSmtpPassword" label="SMTP senha" type="password" value={state.emailSmtpPassword} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12}>
                    <FormControlLabel
                      control={<Switch checked={Boolean(state.emailSmtpSecure)} onChange={handleChange} name="emailSmtpSecure" color="primary" />}
                      label="SMTP seguro (SSL/TLS)"
                    />
                  </Grid>
                </>
              )}

              <Grid item xs={12} sm={4}>
                <TextField fullWidth name="emailImapHost" label="IMAP host" value={state.emailImapHost} onChange={handleChange} />
              </Grid>
              <Grid item xs={12} sm={2}>
                <TextField fullWidth name="emailImapPort" label="IMAP porta" type="number" value={state.emailImapPort} onChange={handleChange} />
              </Grid>
              <Grid item xs={12} sm={3}>
                <TextField fullWidth name="emailImapUser" label="IMAP usuario" value={state.emailImapUser} onChange={handleChange} />
              </Grid>
              <Grid item xs={12} sm={3}>
                <TextField fullWidth name="emailImapPassword" label="IMAP senha" type="password" value={state.emailImapPassword} onChange={handleChange} />
              </Grid>
              <Grid item xs={12} sm={6}>
                <FormControlLabel
                  control={<Switch checked={Boolean(state.emailImapSecure)} onChange={handleChange} name="emailImapSecure" color="primary" />}
                  label="IMAP seguro (SSL/TLS)"
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <FormControlLabel
                  control={<Switch checked={Boolean(state.emailSyncEnabled)} onChange={handleChange} name="emailSyncEnabled" color="primary" />}
                  label="Sincronizacao de caixa de entrada ativa"
                />
              </Grid>
              {(syncInfo?.lastSyncAt || syncInfo?.lastSyncError) && (
                <Grid item xs={12}>
                  <Alert severity={syncInfo.lastSyncError ? "warning" : "success"}>
                    Última sincronização: {syncInfo.lastSyncAt ? new Date(syncInfo.lastSyncAt).toLocaleString("pt-BR") : "nunca"}
                    {syncInfo.lastSyncError ? ` · erro: ${syncInfo.lastSyncError}` : " · sem erros"}
                  </Alert>
                </Grid>
              )}
              {testResult && (
                <Grid item xs={12}>
                  <Box display="flex" flexDirection="column" style={{ gap: 8 }}>
                    <Alert severity={testResult.smtp?.ok ? "success" : "error"}>
                      Envio (SMTP): {testResult.smtp?.ok
                        ? `conectado em ${testResult.smtp.host} (${testResult.smtp.source === "company" ? "SMTP da empresa" : "SMTP do canal"})`
                        : testResult.smtp?.error}
                    </Alert>
                    <Alert severity={testResult.imap?.ok ? "success" : "warning"}>
                      Recebimento (IMAP): {testResult.imap?.ok ? `conectado em ${testResult.imap.host}` : testResult.imap?.error}
                    </Alert>
                  </Box>
                </Grid>
              )}
            </Grid>
          </form>
        )}
      </DialogContent>
      <DialogActions>
        {emailChannelId && (
          <Button onClick={handleTest} disabled={testing || saving || loading} style={{ marginRight: "auto" }}>
            {testing ? <CircularProgress size={18} /> : "Testar conexão"}
          </Button>
        )}
        <Button onClick={onClose} disabled={saving}>Cancelar</Button>
        <Button type="submit" form="email-channel-form" color="primary" variant="contained" disabled={saving || loading}>
          {saving ? <CircularProgress size={20} color="inherit" /> : "Salvar"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default EmailChannelModal;

