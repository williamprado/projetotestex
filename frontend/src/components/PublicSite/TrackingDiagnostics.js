import React, { useState } from "react";
import { Box, Button, MenuItem, TextField, Typography } from "@material-ui/core";

const rules = {
  meta: [/^\d{5,25}$/, "Meta Pixel"],
  ga4: [/^G-[A-Z0-9]{4,20}$/, "Google Analytics 4"],
  ads: [/^AW-\d{5,20}$/, "Google Ads"],
  adsLabel: [/^[A-Za-z0-9_-]{1,100}$/, "Rótulo Ads"],
  gtm: [/^GTM-[A-Z0-9]{4,15}$/, "Google Tag Manager"],
};
export default function TrackingDiagnostics({ config = {}, pageId }) {
  const [event, setEvent] = useState("page_view"),
    [sample, setSample] = useState(null);
  const conflict = config.gtm && ["meta", "ga4", "ads"].some((key) => config[key]);
  return (
    <Box border="1px solid #dce4ef" borderRadius={8} p={2}>
      <Typography component="h3" variant="subtitle1">
        Diagnóstico de rastreamento
      </Typography>
      {Object.entries(rules).map(([key, [pattern, label]]) => (
        <Typography
          key={key}
          color={config[key] && !pattern.test(config[key]) ? "error" : "textSecondary"}
        >
          {label}:{" "}
          {!config[key]
            ? "não configurado"
            : pattern.test(config[key])
            ? "formato válido"
            : "formato inválido"}
        </Typography>
      ))}
      {conflict && (
        <Typography color="error" role="alert">
          Escolha GTM ou tags diretas para evitar instalação duplicada.
        </Typography>
      )}
      <TextField
        select
        fullWidth
        variant="outlined"
        size="small"
        label="Evento para inspecionar"
        value={event}
        onChange={(e) => {
          setEvent(e.target.value);
          setSample(null);
        }}
      >
        {[
          ["page_view", "Visualização"],
          ["cta_click", "Clique no CTA"],
          ["form_start", "Início do formulário"],
          ["lead", "Cadastro confirmado"],
        ].map(([value, label]) => (
          <MenuItem key={value} value={value}>
            {label}
          </MenuItem>
        ))}
      </TextField>
      <Button
        onClick={() =>
          setSample({
            event,
            page_id: pageId || "rascunho",
            ...(event === "lead"
              ? {
                  event_id: "protocolo-aceito-pelo-servidor",
                  requires: "cadastro persistido; consentimento; deduplicação",
                }
              : {}),
            destinations: config.gtm
              ? ["GTM: analytics e marketing autorizados"]
              : [
                  config.ga4 && "GA4: analytics autorizado",
                  config.meta &&
                    ["page_view", "lead"].includes(event) &&
                    `Meta: ${event === "lead" ? "Lead" : "PageView"}; marketing autorizado`,
                  config.ads && event === "lead" && "Google Ads: marketing autorizado",
                ].filter(Boolean),
          })
        }
      >
        Inspecionar payload de exemplo
      </Button>
      <Typography variant="caption" component="p">
        Simulação local: não envia eventos nem gera conversão. Após publicar, confira o recebimento
        no painel de teste do provedor com o consentimento do visitante.
      </Typography>
      {sample && (
        <Box
          component="pre"
          role="status"
          style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
        >
          {JSON.stringify(sample, null, 2)}
        </Box>
      )}
    </Box>
  );
}
