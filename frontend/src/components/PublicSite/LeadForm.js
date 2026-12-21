import React, { useRef, useState } from "react";
import {
  Box,
  TextField,
  Button,
  Typography,
  FormControlLabel,
  Checkbox,
  MenuItem,
} from "@material-ui/core";
import { openApi } from "../../services/api";
import { safeHref } from "./siteUtils";

export default function LeadForm({ config, pageId, preview, onEvent = () => {} }) {
  const [values, setValues] = useState({}),
    [privacy, setPrivacy] = useState(false),
    [marketing, setMarketing] = useState(false),
    [busy, setBusy] = useState(false),
    [errors, setErrors] = useState({}),
    [message, setMessage] = useState(""),
    [success, setSuccess] = useState(null);
  const key = useRef(
      `sub_${Date.now()}_${Math.random().toString(36).slice(2)}_${Math.random()
        .toString(36)
        .slice(2)}`
    ),
    started = useRef(false),
    honey = useRef("");
  if (!config?.enabled) return null;
  const submit = async (e) => {
    e.preventDefault();
    if (preview) {
      setMessage("Prévia: nenhum cadastro foi enviado.");
      return;
    }
    if (busy || success) return;
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      const utms = {};
      const params = new URLSearchParams(window.location.search);
      ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"].forEach((k) => {
        utms[k] = params.get(k) || "";
      });
      const { data } = await openApi.post(`/public-site/submissions/${pageId}`, {
        fields: values,
        privacy,
        marketing,
        website: honey.current,
        idempotencyKey: key.current,
        utms,
        url: window.location.href,
        referrer: document.referrer,
      });
      setSuccess(data);
      onEvent("lead", { event_id: data.protocol });
      if (safeHref(data.redirect)) window.location.assign(safeHref(data.redirect));
    } catch (err) {
      setErrors(err.response?.data?.fields || {});
      setMessage(
        err.response?.data?.error ||
          "Não foi possível enviar. Seus campos foram preservados; tente novamente."
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Box
      id="formulario"
      component="section"
      style={{
        scrollMarginTop: 90,
        padding: 24,
        border: "1px solid #dce4ef",
        borderRadius: 20,
        background: "#f8fafc",
        maxWidth: 640,
        margin: "32px auto",
      }}
    >
      <Typography variant="h5" component="h2">
        {config.title}
      </Typography>
      <Typography style={{ marginBottom: 24 }}>{config.description}</Typography>
      {success ? (
        <Box role="status">
          <Typography>{success.success}</Typography>
          <Typography variant="caption">Protocolo: {success.protocol}</Typography>
        </Box>
      ) : (
        <form
          onSubmit={submit}
          onFocus={() => {
            if (!started.current) {
              started.current = true;
              onEvent("form_start");
            }
          }}
        >
          <input
            tabIndex={-1}
            aria-hidden="true"
            autoComplete="off"
            name="website"
            style={{ position: "absolute", left: -10000 }}
            onChange={(e) => {
              honey.current = e.target.value;
            }}
          />
          {(config.fields || []).map((f) =>
            f.type === "checkbox" ? (
              <FormControlLabel
                key={f.key}
                control={
                  <Checkbox
                    checked={values[f.key] === true}
                    required={f.required}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.checked }))}
                  />
                }
                label={f.label}
              />
            ) : (
              <TextField
                key={f.key}
                fullWidth
                variant="outlined"
                margin="normal"
                label={f.label}
                required={f.required}
                type={f.type === "email" ? "email" : f.type === "phone" ? "tel" : "text"}
                value={values[f.key] || ""}
                select={f.type === "select"}
                multiline={f.type === "text"}
                error={Boolean(errors[f.key])}
                helperText={errors[f.key] || f.help}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              >
                {f.type === "select" &&
                  (f.options || "")
                    .split("\n")
                    .filter(Boolean)
                    .map((option) => (
                      <MenuItem key={option} value={option}>
                        {option}
                      </MenuItem>
                    ))}
              </TextField>
            )
          )}
          <FormControlLabel
            control={
              <Checkbox required checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} />
            }
            label={config.privacy || "Li e concordo com o aviso de privacidade."}
          />
          {config.marketing && (
            <FormControlLabel
              control={
                <Checkbox checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />
              }
              label={config.marketing}
            />
          )}
          {message && (
            <Typography role="alert" color="error">
              {message}
            </Typography>
          )}
          <Button
            type="submit"
            variant="contained"
            color="primary"
            disabled={busy}
            fullWidth
            style={{ marginTop: 20 }}
          >
            {busy ? "Enviando…" : config.button}
          </Button>
        </form>
      )}
    </Box>
  );
}
