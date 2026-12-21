import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  FormControlLabel,
  FormHelperText,
  Grid,
  IconButton,
  InputAdornment,
  Link,
  Switch,
  TextField,
  Typography,
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import BorderColorIcon from "@material-ui/icons/BorderColor";
import VpnKeyIcon from "@material-ui/icons/VpnKey";
import Visibility from "@material-ui/icons/Visibility";
import VisibilityOff from "@material-ui/icons/VisibilityOff";
import SaveIcon from "@material-ui/icons/Save";
import CheckCircleIcon from "@material-ui/icons/CheckCircle";
import ErrorOutlineIcon from "@material-ui/icons/ErrorOutline";
import { toast } from "react-toastify";

import useSettings from "../../hooks/useSettings";
import api from "../../services/api";

// Assinatura eletrônica (Autentique): chave da API e modo sandbox. A chave é
// gerada em painel.autentique.com.br/perfil/api e fica gravada em Settings
// (chave "autentiqueApiKey"), sempre mascarada na leitura. O módulo
// Contratos do Gestor Financeiro IA usa esta chave para enviar contratos
// para assinatura pela API v2 (GraphQL) do Autentique.

export const AUTENTIQUE_API_KEY_SETTING = "autentiqueApiKey";
export const AUTENTIQUE_SANDBOX_SETTING = "autentiqueSandbox";
const AUTENTIQUE_KEYS_URL = "https://painel.autentique.com.br/perfil/api";
const AUTENTIQUE_DOCS_URL = "https://docs.autentique.com.br/api";

const useStyles = makeStyles((theme) => ({
  header: {
    display: "flex",
    alignItems: "center",
    gap: theme.spacing(1.5),
    marginBottom: theme.spacing(2),
  },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(99, 102, 241, 0.12)",
    color: "#4f46e5",
  },
  title: { fontWeight: 700 },
  subtitle: { color: theme.palette.text.secondary, fontSize: 13 },
  infoBox: {
    padding: theme.spacing(1.5),
    marginTop: theme.spacing(2),
    borderRadius: 8,
    border: `1px solid ${theme.palette.divider}`,
    backgroundColor: theme.palette.type === "dark" ? "rgba(255,255,255,0.04)" : "#f8fafc",
    fontSize: 13,
    lineHeight: 1.6,
  },
  statusBox: {
    display: "flex",
    alignItems: "flex-start",
    gap: theme.spacing(1),
    padding: theme.spacing(1.5),
    marginTop: theme.spacing(2),
    borderRadius: 8,
    fontSize: 13,
    lineHeight: 1.5,
  },
  statusOk: {
    border: "1px solid rgba(16, 185, 129, 0.4)",
    backgroundColor: "rgba(16, 185, 129, 0.08)",
    color: theme.palette.type === "dark" ? "#6ee7b7" : "#047857",
  },
  statusError: {
    border: "1px solid rgba(239, 68, 68, 0.4)",
    backgroundColor: "rgba(239, 68, 68, 0.08)",
    color: theme.palette.type === "dark" ? "#fca5a5" : "#b91c1c",
  },
  actions: {
    display: "flex",
    gap: theme.spacing(1),
    flexWrap: "wrap",
    marginTop: theme.spacing(2),
  },
}));

const readSetting = (oldSettings, key) =>
  Array.isArray(oldSettings) ? oldSettings.find((s) => s?.key === key)?.value || "" : "";

const AutentiqueSettings = ({ oldSettings }) => {
  const classes = useStyles();
  const { update } = useSettings();
  const [apiKey, setApiKey] = useState(() => readSetting(oldSettings, AUTENTIQUE_API_KEY_SETTING));
  const [savedKey, setSavedKey] = useState(() => readSetting(oldSettings, AUTENTIQUE_API_KEY_SETTING));
  const [sandbox, setSandbox] = useState(() => readSetting(oldSettings, AUTENTIQUE_SANDBOX_SETTING) === "enabled");
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    const key = readSetting(oldSettings, AUTENTIQUE_API_KEY_SETTING);
    setApiKey(key);
    setSavedKey(key);
    setSandbox(readSetting(oldSettings, AUTENTIQUE_SANDBOX_SETTING) === "enabled");
  }, [oldSettings]);

  const keyIsMasked = apiKey.includes("****");
  const dirty = apiKey.trim() !== savedKey;
  const configured = Boolean(savedKey);

  const handleSaveKey = async () => {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      toast.error("Cole a chave da API do Autentique.");
      return;
    }
    if (trimmed.includes("****")) {
      toast.info("A chave salva continua a mesma. Cole uma chave nova para substituir.");
      return;
    }
    setSaving(true);
    try {
      const saved = await update({ key: AUTENTIQUE_API_KEY_SETTING, value: trimmed });
      const masked = saved?.value || trimmed;
      setApiKey(masked);
      setSavedKey(masked);
      setTestResult(null);
      toast.success("Chave do Autentique salva.");
    } catch (err) {
      toast.error("Não foi possível salvar a chave do Autentique.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSandbox = async (event) => {
    const next = Boolean(event.target.checked);
    setSandbox(next);
    try {
      await update({ key: AUTENTIQUE_SANDBOX_SETTING, value: next ? "enabled" : "disabled" });
      toast.success(next ? "Modo sandbox ligado: contratos de teste, sem consumir créditos." : "Modo sandbox desligado: contratos reais.");
    } catch (err) {
      setSandbox(!next);
      toast.error("Não foi possível alterar o modo sandbox.");
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const { data } = await api.post("/financeiro/contratos/integracao/testar");
      setTestResult({ ok: true, ...data });
      toast.success("Conexão com o Autentique confirmada.");
    } catch (err) {
      const message = err?.response?.data?.error || err?.response?.data?.message || "Não foi possível validar a chave.";
      setTestResult({ ok: false, message });
      toast.error(message);
    } finally {
      setTesting(false);
    }
  };

  return (
    <Box>
      <Box className={classes.header}>
        <Box className={classes.headerIcon}>
          <BorderColorIcon />
        </Box>
        <Box>
          <Typography className={classes.title}>Autentique (assinatura eletrônica)</Typography>
          <Typography className={classes.subtitle}>
            Chave da API usada pelo módulo Contratos do Gestor Financeiro IA para enviar contratos para
            assinatura eletrônica. Gere a chave em{" "}
            <Link href={AUTENTIQUE_KEYS_URL} target="_blank" rel="noopener noreferrer">
              painel.autentique.com.br › Perfil › API
            </Link>
            .
          </Typography>
        </Box>
      </Box>

      <Grid container spacing={2}>
        <Grid item xs={12} md={8}>
          <TextField
            fullWidth
            variant="outlined"
            margin="dense"
            label="Chave da API (token)"
            placeholder="Cole aqui a chave gerada no painel do Autentique"
            type={showKey && !keyIsMasked ? "text" : "password"}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            autoComplete="off"
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <VpnKeyIcon color="action" />
                </InputAdornment>
              ),
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton size="small" onClick={() => setShowKey((v) => !v)} disabled={keyIsMasked}>
                    {showKey ? <VisibilityOff /> : <Visibility />}
                  </IconButton>
                </InputAdornment>
              ),
            }}
          />
          <FormHelperText>
            {configured && !dirty
              ? "Chave configurada (exibida mascarada). Cole uma chave nova para substituir."
              : dirty
              ? "Alteração pendente: clique em Salvar chave."
              : "Nenhuma chave configurada. Sem ela, o módulo Contratos não envia documentos para assinatura."}
          </FormHelperText>
        </Grid>
        <Grid item xs={12} md={4}>
          <FormControlLabel
            control={<Switch checked={sandbox} onChange={handleToggleSandbox} color="primary" />}
            label="Modo sandbox (testes)"
          />
          <FormHelperText>
            Ligado: os contratos são criados como documentos de teste no Autentique, sem consumir créditos
            (são apagados por lá após alguns dias). Desligue para enviar contratos reais.
          </FormHelperText>
        </Grid>
      </Grid>

      {testResult && (
        <Box className={`${classes.statusBox} ${testResult.ok ? classes.statusOk : classes.statusError}`}>
          {testResult.ok ? <CheckCircleIcon fontSize="small" /> : <ErrorOutlineIcon fontSize="small" />}
          {testResult.ok ? (
            <span>
              Conectado como <b>{testResult.conta?.nome || testResult.conta?.email}</b>
              {testResult.conta?.organizacao ? ` (${testResult.conta.organizacao})` : ""}.
              {testResult.plano?.documentos !== null && testResult.plano?.documentos !== undefined
                ? ` Documentos disponíveis: ${testResult.plano.documentos}.`
                : ""}
              {testResult.sandbox ? " Modo sandbox ligado." : ""}
            </span>
          ) : (
            <span>{testResult.message}</span>
          )}
        </Box>
      )}

      <Box className={classes.infoBox}>
        <b>Como funciona:</b> no Gestor Financeiro IA › Contratos, o usuário preenche as partes, o objeto,
        valores, prazos, cláusulas e signatários; o sistema monta o contrato e o envia pela API do Autentique.
        Cada signatário recebe o link por e-mail, WhatsApp ou SMS, e o status das assinaturas é acompanhado
        no próprio módulo. Documentação da API:{" "}
        <Link href={AUTENTIQUE_DOCS_URL} target="_blank" rel="noopener noreferrer">
          docs.autentique.com.br/api
        </Link>
        .
      </Box>

      <Box className={classes.actions}>
        <Button variant="outlined" onClick={handleTest} disabled={testing || !configured || dirty}>
          {testing ? "Testando..." : "Testar conexão"}
        </Button>
        <Button
          variant="contained"
          color="primary"
          startIcon={<SaveIcon />}
          onClick={handleSaveKey}
          disabled={saving || !dirty || !apiKey.trim()}
        >
          {saving ? "Salvando..." : "Salvar chave"}
        </Button>
      </Box>
    </Box>
  );
};

export default AutentiqueSettings;
