import React, { useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  FormHelperText,
  Grid,
  TextField,
  Typography,
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import ReceiptIcon from "@material-ui/icons/Receipt";
import OpenInNewIcon from "@material-ui/icons/OpenInNew";
import SaveIcon from "@material-ui/icons/Save";
import { toast } from "react-toastify";

import useSettings from "../../hooks/useSettings";

// Emissão de nota fiscal (NFS-e): configuração geral do sistema. Por
// enquanto não há integração com API fiscal: a empresa configura a URL do
// emissor (padrão: Emissor Nacional da NFS-e do gov.br), o usuário abre o
// site pelo Gestor Financeiro IA, emite a nota e anexa o PDF/XML na fatura.
// Gravado em Settings com a chave "nfseEmissorUrl".

export const NFSE_URL_SETTING_KEY = "nfseEmissorUrl";
export const DEFAULT_NFSE_EMISSOR_URL =
  "https://www.nfse.gov.br/EmissorNacional/Login?ReturnUrl=%2fEmissorNacional";

const isSafeHttpUrl = (value) => {
  try {
    const url = new URL(String(value || "").trim());
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.includes(".");
  } catch (err) {
    return false;
  }
};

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
    backgroundColor: "rgba(16, 185, 129, 0.12)",
    color: "#059669",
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
  actions: {
    display: "flex",
    gap: theme.spacing(1),
    flexWrap: "wrap",
    marginTop: theme.spacing(2),
  },
}));

const findInitialUrl = (oldSettings) => {
  if (!Array.isArray(oldSettings)) return DEFAULT_NFSE_EMISSOR_URL;
  const saved = oldSettings.find((s) => s?.key === NFSE_URL_SETTING_KEY)?.value;
  return isSafeHttpUrl(saved) ? saved : DEFAULT_NFSE_EMISSOR_URL;
};

const NfseSettings = ({ oldSettings }) => {
  const classes = useStyles();
  const { update } = useSettings();
  const [url, setUrl] = useState(() => findInitialUrl(oldSettings));
  const [savedUrl, setSavedUrl] = useState(() => findInitialUrl(oldSettings));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const initial = findInitialUrl(oldSettings);
    setUrl(initial);
    setSavedUrl(initial);
  }, [oldSettings]);

  const valid = useMemo(() => isSafeHttpUrl(url), [url]);
  const dirty = url.trim() !== savedUrl;

  const handleSave = async () => {
    const trimmed = url.trim();
    if (!isSafeHttpUrl(trimmed)) {
      toast.error("Informe um link válido, começando com http:// ou https://.");
      return;
    }
    setSaving(true);
    try {
      await update({ key: NFSE_URL_SETTING_KEY, value: trimmed });
      setSavedUrl(trimmed);
      setUrl(trimmed);
      toast.success("Link do emissor de NFS-e salvo.");
    } catch (err) {
      toast.error("Não foi possível salvar o link do emissor.");
    } finally {
      setSaving(false);
    }
  };

  const handleOpen = () => {
    if (!valid) return;
    window.open(url.trim(), "_blank", "noopener,noreferrer");
  };

  return (
    <Box>
      <Box className={classes.header}>
        <Box className={classes.headerIcon}>
          <ReceiptIcon />
        </Box>
        <Box>
          <Typography className={classes.title}>Emissor de NFS-e</Typography>
          <Typography className={classes.subtitle}>
            Link do site onde a empresa emite a nota fiscal de serviço. O Gestor Financeiro IA abre este
            link no botão "Gerar NFS-e"; depois de emitida, a nota é anexada à fatura no módulo Notas Fiscais.
          </Typography>
        </Box>
      </Box>

      <Grid container spacing={2}>
        <Grid item xs={12}>
          <TextField
            fullWidth
            variant="outlined"
            margin="dense"
            label="URL do emissor de NFS-e"
            placeholder={DEFAULT_NFSE_EMISSOR_URL}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            error={Boolean(url) && !valid}
          />
          <FormHelperText>
            {!valid
              ? "Use um endereço completo, começando com https://."
              : dirty
              ? "Alteração pendente: clique em Salvar para aplicar."
              : url.trim() === DEFAULT_NFSE_EMISSOR_URL
              ? "Em uso: Emissor Nacional da NFS-e (gov.br), o padrão do sistema."
              : "Link em uso pelo Gestor Financeiro IA."}
          </FormHelperText>
        </Grid>
      </Grid>

      <Box className={classes.infoBox}>
        <b>Como funciona por enquanto:</b> o sistema ainda não integra com uma API de emissão. No módulo
        Notas Fiscais do Gestor Financeiro IA, as faturas pagas aparecem em "Aguardando emissão"; o botão
        "Gerar NFS-e" abre este link em nova aba para emitir a nota no site oficial. Depois é só anexar o
        PDF (e o XML, se tiver) à fatura, com número, valor e data de emissão.
      </Box>

      <Box className={classes.actions}>
        <Button variant="outlined" startIcon={<OpenInNewIcon />} onClick={handleOpen} disabled={!valid}>
          Abrir emissor
        </Button>
        <Button
          variant="outlined"
          onClick={() => setUrl(DEFAULT_NFSE_EMISSOR_URL)}
          disabled={saving || url.trim() === DEFAULT_NFSE_EMISSOR_URL}
        >
          Usar padrão (gov.br)
        </Button>
        <Button
          variant="contained"
          color="primary"
          startIcon={<SaveIcon />}
          onClick={handleSave}
          disabled={saving || !dirty || !valid}
        >
          {saving ? "Salvando..." : "Salvar"}
        </Button>
      </Box>
    </Box>
  );
};

export default NfseSettings;
