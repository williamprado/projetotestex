import React, { useEffect, useRef, useState } from "react";
import { Box, Button, Typography } from "@material-ui/core";

export default function VoiceMicrophoneCheck({ disabled }) {
  const [busy, setBusy] = useState(false), [result, setResult] = useState("");
  const streamRef = useRef(null), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; streamRef.current?.getTracks().forEach(track => track.stop()); }; }, []);
  const check = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return setResult("O teste exige HTTPS e um navegador com acesso ao microfone.");
    setBusy(true); setResult("");
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const track = stream.getAudioTracks()[0];
      if (mounted.current) setResult(track?.readyState === "live" ? `Microfone acessível: ${track.label || "dispositivo padrão"}. A reprodução será conferida durante a ligação de teste.` : "Nenhum microfone ativo foi encontrado.");
    } catch (err) {
      if (mounted.current) setResult(err.name === "NotAllowedError" ? "Permita o microfone nas configurações do navegador." : err.name === "NotFoundError" ? "Conecte um microfone e tente novamente." : "O microfone pode estar em uso por outro aplicativo ou indisponível.");
    } finally {
      stream?.getTracks().forEach(track => track.stop()); streamRef.current = null;
      if (mounted.current) setBusy(false);
    }
  };
  return <Box mt={1}><Button size="small" disabled={disabled || busy} onClick={check}>{busy ? "Verificando microfone…" : "Verificar microfone"}</Button>{result && <Typography variant="caption" display="block" role="status">{result}</Typography>}</Box>;
}
