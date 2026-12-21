import React from "react";
import { Box, Typography, TextField, FormControlLabel, Switch, Button } from "@material-ui/core";
import api from "../../services/api";
export default function ExternalWebhookEditor({
  value = {},
  onChange,
  documentId,
  params,
  dirty,
  busy,
  onNotice,
  onError,
}) {
  const [testing, setTesting] = React.useState(false);
  return (
    <Box style={{ borderTop: "1px solid #dce4ef", paddingTop: 24 }}>
      <Typography variant="h6">Webhook externo opcional</Typography>
      <FormControlLabel
        control={
          <Switch
            checked={value.enabled === true}
            onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
          />
        }
        label="Entregar cadastro também a um sistema externo"
      />
      {value.enabled && (
        <Box style={{ display: "grid", gap: 16 }}>
          <TextField
            variant="outlined"
            fullWidth
            label="URL HTTPS"
            value={value.url || ""}
            onChange={(e) => onChange({ ...value, url: e.target.value })}
          />
          <TextField
            variant="outlined"
            fullWidth
            type="password"
            autoComplete="new-password"
            label="Segredo de assinatura HMAC"
            value={value.secret || ""}
            helperText={
              value.secretConfigured
                ? "Configurado. Deixe vazio para preservar o segredo atual."
                : "Defina um segredo compartilhado com o destino."
            }
            onChange={(e) => onChange({ ...value, secret: e.target.value })}
          />
          <Typography variant="caption">
            Entrega pelo backend: assinatura X-Site-Signature (HMAC-SHA256), ID de evento igual ao
            protocolo. O receptor deve deduplicar esse ID. Redes privadas e redirecionamentos são
            bloqueados; falhas entram em novas tentativas.
          </Typography>
          <Button
            variant="outlined"
            disabled={!documentId || dirty || busy || testing}
            onClick={async () => {
              setTesting(true);
              try {
                const { data } = await api.post(
                  `/site-admin/documents/${documentId}/test-webhook`,
                  {},
                  { params }
                );
                onNotice(`Destino confirmou o teste: HTTP ${data.httpStatus}.`);
              } catch (e) {
                onError(e.response?.data?.error || "Falha no teste de entrega.");
              } finally {
                setTesting(false);
              }
            }}
          >
            Testar versão salva
          </Button>
        </Box>
      )}
    </Box>
  );
}
