import React, { useRef } from "react";
import { Box, Button, TextField, MenuItem, Typography, Grid } from "@material-ui/core";
import { safeHref } from "./siteUtils";
let fieldSequence = 0;
const Field = (props) => {
  const id = useRef(`page-design-${++fieldSequence}`);
  return <TextField id={id.current} fullWidth variant="outlined" size="small" {...props} />;
};
export default function PageDesignEditor({ value = {}, onChange, upload: Upload, params }) {
  const latest = useRef(value);
  latest.current = value;
  const patch = (p) => {
    const next = { ...latest.current, ...p };
    latest.current = next;
    onChange(next);
  };
  return (
    <Box
      style={{
        padding: 20,
        border: "1px solid #dce4ef",
        borderRadius: 16,
        display: "grid",
        gap: 16,
      }}
    >
      <Typography variant="h6">Design da página</Typography>
      <Typography color="textSecondary">
        Personalize a apresentação sem substituir seus textos, vídeo, formulário ou integrações.
      </Typography>
      <Grid container spacing={2}>
        <Grid item xs={12} sm={6}>
          <Field
            select
            label="Composição do topo"
            value={value.layout || "split"}
            onChange={(e) => patch({ layout: e.target.value })}
          >
            <MenuItem value="split">Duas colunas</MenuItem>
            <MenuItem value="center">Centralizado</MenuItem>
          </Field>
        </Grid>
        <Grid item xs={12} sm={6}>
          <Field
            select
            label="Colunas dos cartões"
            value={value.sectionColumns || 2}
            onChange={(e) => patch({ sectionColumns: Number(e.target.value) })}
          >
            {[1, 2, 3].map((n) => (
              <MenuItem key={n} value={n}>
                {n} coluna(s)
              </MenuItem>
            ))}
          </Field>
        </Grid>
      </Grid>
      <Field
        label="Texto acima do título"
        value={value.eyebrow || ""}
        inputProps={{ maxLength: 120 }}
        onChange={(e) => patch({ eyebrow: e.target.value })}
      />
      <Field
        label="Imagem do produto (URL HTTPS ou arquivo do sistema)"
        value={value.heroImage || ""}
        onChange={(e) => patch({ heroImage: e.target.value })}
      />
      {Upload && <Upload
        params={params}
        label="Enviar / substituir imagem do topo"
        onUploaded={(heroImage) => patch({ heroImage })}
      />}
      {safeHref(value.heroImage) && (
        <Box>
          <img
            src={safeHref(value.heroImage)}
            alt={value.heroImageAlt || "Prévia do topo"}
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
            key={value.heroImage}
            style={{
              width: "100%",
              maxHeight: 220,
              objectFit: "contain",
              borderRadius: 12,
            }}
          />
          <Button onClick={() => patch({ heroImage: "", heroImageAlt: "" })}>Remover imagem</Button>
        </Box>
      )}
      <Field
        label="Texto alternativo da imagem"
        value={value.heroImageAlt || ""}
        inputProps={{ maxLength: 250 }}
        onChange={(e) => patch({ heroImageAlt: e.target.value })}
      />
      <Field
        label="Selos do topo (um por linha, até 6)"
        multiline
        rows={3}
        value={(value.badges || []).join("\n")}
        onChange={(e) => patch({ badges: e.target.value.split("\n").slice(0, 6) })}
      />
      <Typography variant="subtitle2">Números e diferenciais do topo</Typography>
      {(value.stats || []).map((s, i) => (
        <Grid container spacing={1} key={i}>
          <Grid item xs={5}>
            <Field
              label="Valor / sigla"
              value={s.value}
              onChange={(e) =>
                patch({
                  stats: value.stats.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)),
                })
              }
            />
          </Grid>
          <Grid item xs={5}>
            <Field
              label="Legenda"
              value={s.label}
              onChange={(e) =>
                patch({
                  stats: value.stats.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
                })
              }
            />
          </Grid>
          <Grid item xs={2}>
            <Button onClick={() => patch({ stats: value.stats.filter((_, j) => j !== i) })}>
              Remover
            </Button>
          </Grid>
        </Grid>
      ))}
      <Button
        disabled={(value.stats || []).length >= 4}
        onClick={() => patch({ stats: [...(value.stats || []), { value: "", label: "" }] })}
      >
        Adicionar diferencial
      </Button>
    </Box>
  );
}
