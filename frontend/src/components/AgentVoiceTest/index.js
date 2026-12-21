import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Typography } from "@material-ui/core";
import { endVoiceAgentTest, testVoiceAgent, testVoiceAgentTurn } from "../../services/voiceCenter";

// Este laboratório usa os mesmos endpoints de teste do módulo de Chamadas.
export default function AgentVoiceTest({ agentId, open, onClose }) {
  const [preflight, setPreflight] = useState(null), [error, setError] = useState(""), [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false), [busy, setBusy] = useState(false), [messages, setMessages] = useState([]);
  const session = useRef(null), recognition = useRef(null), audio = useRef(null), busyRef = useRef(false), resumeRef = useRef(null);
  // O TTS tocando com o microfone aberto faz o navegador transcrever a própria
  // voz do agente e devolver o texto como se fosse do usuário (loop de eco).
  const audioPlaying = () => {
    const element = audio.current;
    return Boolean(element && !element.paused && !element.ended && element.currentTime > 0 && element.duration > 0);
  };
  const stop = useCallback(() => {
    const current = recognition.current;
    recognition.current = null;
    if (current) { current.onend = null; current.onresult = null; try { current.stop(); } catch (_) {} }
    setListening(false);
  }, []);
  useEffect(() => {
    if (!open || !agentId) return undefined;
    const id = `test_${agentId}_${Math.random().toString(36).slice(2, 12)}`;
    const current = { id, agentId, active: true };
    session.current = current;
    setPreflight(null); setError(""); setMessages([]); setLoading(true); setBusy(false); busyRef.current = false;
    // Pausar manualmente pelo <audio controls> não dispara onended; sem esse
    // hook o busyRef trava e o microfone fica mudo até reabrir o diálogo.
    if (audio.current) audio.current.onpause = () => {
      if (busyRef.current && resumeRef.current) resumeRef.current();
    };
    testVoiceAgent(agentId).then(result => { if (current.active) setPreflight(result); }).catch(err => {
      if (current.active) setError(err?.response?.data?.error || "Não foi possível verificar o agente de voz.");
    }).finally(() => { if (current.active) setLoading(false); });
    return () => {
      current.active = false;
      if (session.current === current) session.current = null;
      const listener = recognition.current; recognition.current = null;
      if (listener) { listener.onend = null; listener.onresult = null; try { listener.stop(); } catch (_) {} }
      if (audio.current) { audio.current.pause(); audio.current.removeAttribute("src"); audio.current.onpause = null; }
      resumeRef.current = null;
      endVoiceAgentTest(agentId, id).catch(() => {});
    };
  }, [open, agentId]);
  const sandboxReady = preflight?.sandboxReady ?? preflight?.ready;
  const unavailable = loading || !!error || !preflight || sandboxReady === false || preflight.runtime?.contextFits === false;
  const speak = async transcript => {
    const current = session.current;
    if (!current || !current.active || !transcript.trim() || busyRef.current || unavailable) return;
    busyRef.current = true; setBusy(true); setMessages(rows => [...rows, { role: "Você", text: transcript }]);
    const listener = recognition.current;
    if (listener) { try { listener.stop(); } catch (_) {} }
    const resume = () => {
      if (!current.active) return;
      busyRef.current = false; setBusy(false);
      if (recognition.current !== listener || !listener) return;
      // Reabre o microfone um pouco após o fim do áudio: o navegador ainda
      // entrega transcrições em atraso depois do onended.
      window.setTimeout(() => {
        if (!current.active || busyRef.current || recognition.current !== listener || audioPlaying()) return;
        try { listener.start(); setListening(true); } catch (_) {}
      }, 400);
    };
    resumeRef.current = resume;
    let playing = false;
    try {
      const result = await testVoiceAgentTurn(agentId, transcript, current.id);
      if (!current.active) return;
      setMessages(rows => [...rows, { role: "Agente", text: result.response }]);
      if (audio.current && result.audio) {
        audio.current.src = `data:${result.audioContentType};base64,${result.audio}`;
        audio.current.onended = resume; audio.current.onerror = resume;
        playing = true;
        try { await audio.current.play(); } catch (_) { playing = false; stop(); setError("Não foi possível reproduzir o áudio da resposta."); }
      }
    } catch (err) {
      if (current.active) { setError(err?.response?.data?.error || "Falha na conversa de teste."); stop(); }
    } finally {
      if (!current.active) endVoiceAgentTest(agentId, current.id).catch(() => {});
      else if (!playing) resume();
    }
  };
  const start = () => {
    if (unavailable || busy || recognition.current) return;
    if (audioPlaying()) { setError("O áudio da resposta ainda está tocando. Aguarde o fim antes de reativar o microfone."); return; }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) { setError("Este navegador não oferece reconhecimento de fala para o teste."); return; }
    const listener = new Recognition();
    listener.lang = "pt-BR"; listener.interimResults = false; listener.continuous = true;
    listener.onresult = event => { const result = event.results[event.results.length - 1]; if (result.isFinal && !busyRef.current) speak(result[0].transcript); };
    listener.onerror = () => { if (recognition.current === listener) { recognition.current = null; setListening(false); setError("Não foi possível usar o reconhecimento de fala. Verifique o microfone e a permissão do navegador."); } };
    listener.onend = () => { if (recognition.current === listener && !busyRef.current && !audioPlaying()) { try { listener.start(); } catch (_) { recognition.current = null; setListening(false); } } };
    recognition.current = listener;
    try { listener.start(); setListening(true); } catch (_) { recognition.current = null; setError("Não foi possível iniciar o microfone."); }
  };
  return <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
    <DialogTitle>Teste de voz do agente salvo</DialogTitle>
    <DialogContent>
      <Typography color="textSecondary">Este teste usa a configuração salva do agente. Salve alterações antes de testar. A fala é reconhecida pelo navegador e a resposta é sintetizada pelo servidor; não é uma chamada real nem um teste do motor de voz em tempo real. Ações externas não são executadas e podem ser consumidos créditos de IA.</Typography>
      {loading && <Typography role="status"><CircularProgress size={16} /> Verificando agente…</Typography>}
      {error && <Typography color="error" role="alert">{error}</Typography>}
      {sandboxReady === false && <Typography color="error">Revise as instruções, o estado do agente e o contexto antes de testar.</Typography>}
      {sandboxReady === true && preflight?.ready === false && <Typography color="textSecondary">O teste está disponível. As pendências abaixo se referem à configuração para chamadas.</Typography>}
      {preflight?.runtime?.contextFits === false && <Typography color="error">O contexto excede o limite do modelo configurado.</Typography>}
      {(preflight?.checks || []).filter(check => !check.ready).map(check => <Typography color={sandboxReady === true ? "textSecondary" : "error"} key={check.label}>{check.label}: {check.detail}</Typography>)}
      {(preflight?.warnings || []).map((warning, index) => <Typography color="textSecondary" key={index}>{warning}</Typography>)}
      <Paper variant="outlined" style={{ padding: 12, marginTop: 16, maxHeight: 250, overflowY: "auto" }} aria-live="polite">{messages.map((line, index) => <Typography key={index}><b>{line.role}:</b> {line.text}</Typography>)}{busy && <CircularProgress size={20} />}</Paper>
      <audio ref={audio} controls style={{ width: "100%", marginTop: 12 }} />
    </DialogContent>
    <DialogActions><Button onClick={stop} disabled={!listening}>Pausar microfone</Button><Button color="primary" variant="contained" onClick={start} disabled={unavailable || busy || listening}>Iniciar microfone</Button><Button onClick={onClose}>Fechar</Button></DialogActions>
  </Dialog>;
}
