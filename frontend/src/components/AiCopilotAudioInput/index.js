import React, { useEffect, useRef, useState } from "react";
import { CircularProgress, IconButton, Tooltip } from "@material-ui/core";
import MicIcon from "@material-ui/icons/Mic";
import StopIcon from "@material-ui/icons/Stop";
import { toast } from "react-toastify";
import api from "../../services/api";

// A transcrição entra no campo editável; o usuário decide quando enviar.
export default function AiCopilotAudioInput({ onText, disabled }) {
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  const starting = useRef(false);
  const recorderRef = useRef(null);
  const timer = useRef(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
    mounted.current = false;
    clearTimeout(timer.current);
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    recorder?.stream?.getTracks().forEach(track => track.stop());
    };
  }, []);
  const start = async () => {
    if (starting.current || recorderRef.current || busy) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("Gravação indisponível neste navegador."); return;
    }
    starting.current = true;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); return; }
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      const chunks = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = async () => {
        clearTimeout(timer.current);
        stream.getTracks().forEach(track => track.stop());
        recorderRef.current = null;
        if (!mounted.current) return;
        setRecording(false);
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (!blob.size || blob.size > 5 * 1024 * 1024) { toast.error("Áudio vazio ou acima de 5 MB."); return; }
        setBusy(true);
        try {
          const form = new FormData();
          form.append("file", blob, "gravacao");
          const { data } = await api.post("/ai-copilot/transcribe", form);
          if (mounted.current && typeof data.text === "string") onText(data.text);
        } catch (err) {
          if (mounted.current) toast.error(typeof err.response?.data?.error === "string" ? err.response.data.error : "Não foi possível transcrever o áudio.");
        } finally { if (mounted.current) setBusy(false); }
      };
      recorder.start(); setRecording(true);
      timer.current = setTimeout(() => { if (recorder.state === "recording") recorder.stop(); }, 60000);
    } catch (_) { stream?.getTracks().forEach(track => track.stop()); toast.error("Não foi possível acessar o microfone."); }
    finally { starting.current = false; }
  };
  return <Tooltip title={recording ? "Parar gravação" : "Gravar áudio (até 60 segundos). A chamada de transcrição consome 1 crédito, inclusive em falha do provedor; a resposta pode consumir crédito adicional."}><span><IconButton size="small" aria-label={recording ? "Parar gravação" : "Gravar áudio"} disabled={busy || (disabled && !recording)} onClick={() => recording ? recorderRef.current?.stop() : start()}>{busy ? <CircularProgress size={20} /> : recording ? <StopIcon color="secondary" /> : <MicIcon />}</IconButton></span></Tooltip>;
}
