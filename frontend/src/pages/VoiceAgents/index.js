import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, FormControlLabel, Grid, InputLabel, MenuItem, Paper, Select, TextField, Typography } from "@material-ui/core";
import { toast } from "react-toastify";
import { createVoiceAgent, deleteVoiceAgent, duplicateVoiceAgent, endVoiceAgentTest, listChatPromptsForVoice, listVoiceAgents, testVoiceAgent, testVoiceAgentTurn, updateVoiceAgent } from "../../services/voiceCenter";
import { getCompanyAiConfig, updateCompanyAiConfig } from "../../services/companyAiConfig";
import { AuthContext } from "../../context/Auth/AuthContext";

const templates = {
  qualification: { label: "Qualificação comercial", prompt: "Você é um assistente de voz da empresa. Identifique-se, confirme se é um bom momento e descubra a necessidade do contato com uma pergunta por vez. Não invente preços ou condições. Peça confirmação antes de registrar dados ou agendar. Ao fim, resuma o combinado e a próxima ação.", welcome: "Olá! Sou o assistente de atendimento da empresa. Posso falar com você por um momento?" },
  scheduling: { label: "Agendamento", prompt: "Você é um assistente de agendamentos. Identifique-se, entenda a necessidade e confirme contato, data, horário e fuso. Consulte disponibilidade antes de propor um compromisso e use apenas ferramentas autorizadas. Confirme o registro somente depois do sucesso da ferramenta. Não invente horários disponíveis.", welcome: "Olá! Sou o assistente de agendamentos da empresa. Como posso ajudar?" }
};
const providerKeyFields = { openai: "openaiApiKey", gemini: "geminiApiKey", openrouter: "openrouterApiKey", groq: "groqApiKey", claude: "claudeApiKey", nvidia: "nvidiaApiKey", qwen: "qwenApiKey" };
const voiceProviders = [{ value: "openai", label: "OpenAI" }, { value: "gemini", label: "Google Gemini" }, { value: "openrouter", label: "OpenRouter" }, { value: "groq", label: "Groq" }, { value: "claude", label: "Claude" }, { value: "nvidia", label: "NVIDIA NIM" }, { value: "qwen", label: "Qwen" }];
const empty = { name: "", description: "", prompt: "", promptMode: "custom", sourcePromptId: "", knowledgeSourceMode: "private", voice: "", active: true, config: { language: "pt-BR", welcome: "", goodbye: "", maxDurationMinutes: 30, silenceSeconds: 20, bargeIn: true, memoryMessages: 10, aiUsageMode: "company_default", provider: "openai", model: "gpt-4o-mini" } };
function RuntimeInfo({ runtime }) {
  if (!runtime) return null;
  return <Paper variant="outlined" style={{ padding: 12, marginTop: 12 }}>
    <Typography variant="subtitle2">Modelo efetivo: {runtime.provider} · {runtime.model}</Typography>
    <Typography variant="body2">{runtime.usageMode === "system" ? "Configuração central do sistema" : "Configuração da empresa"}</Typography>
    <Typography variant="body2">Entrada estimada: {runtime.estimatedInputTokens} tokens · Reserva de resposta: {runtime.maxOutputTokens} tokens · Limite: {runtime.contextWindow || "não identificado"}</Typography>
    <Typography variant="body2" color="textSecondary">A contagem é aproximada; o provedor confirma o consumo real. O histórico também ocupa contexto.</Typography>
    <Typography variant="body2">Áudio: {(runtime.audioProviders || []).join(" → ") || "provedor não identificado"}</Typography>
    {runtime.contextFits === false && <Typography color="error" role="alert">As instruções e a resposta ultrapassam o contexto deste modelo. Reduza o conteúdo ou solicite a revisão do modelo configurado.</Typography>}
  </Paper>;
}
function VoiceAiSettings({ form, setForm, companyAiConfig, ownApiKey, setOwnApiKey }) {
  const config = form.config || {};
  const setConfig = patch => setForm(current => ({ ...current, config: { ...current.config, ...patch } }));
  const provider = config.provider || "openai";
  const hasOwnKey = Boolean(companyAiConfig?.hasOwnKeys?.[provider]);
  return <Paper variant="outlined" style={{ padding: 12, marginTop: 12 }}>
    <Typography variant="subtitle2">Provedor e credenciais da IA de voz</Typography>
    <Typography variant="body2" color="textSecondary">A voz usa a configuração global de IA ou uma chave já guardada com segurança nas configurações desta empresa.</Typography>
    <FormControl fullWidth margin="dense"><InputLabel id="voice-ai-usage-label">Uso de IA</InputLabel><Select labelId="voice-ai-usage-label" value={config.aiUsageMode || "company_default"} onChange={event => setConfig({ aiUsageMode: event.target.value })}>
      <MenuItem value="company_default">Herdar configuração da empresa</MenuItem><MenuItem value="system">Usar créditos e provedor do sistema</MenuItem><MenuItem value="own">Usar API key da empresa</MenuItem>
    </Select></FormControl>
    {config.aiUsageMode === "own" && <>
      <FormControl fullWidth margin="dense"><InputLabel id="voice-ai-provider-label">Provedor</InputLabel><Select labelId="voice-ai-provider-label" value={provider} onChange={event => { setConfig({ provider: event.target.value, model: "" }); setOwnApiKey(""); }}>
        {voiceProviders.map(item => <MenuItem key={item.value} value={item.value}>{item.label}</MenuItem>)}
      </Select></FormControl>
      <TextField fullWidth required margin="dense" label="Modelo" value={config.model || ""} onChange={event => setConfig({ model: event.target.value })} helperText="Informe o identificador de modelo aceito pelo provedor escolhido." inputProps={{ maxLength: 160 }}/>
      <TextField fullWidth margin="dense" type="password" autoComplete="new-password" label={`Nova API key ${hasOwnKey ? "(opcional para manter a atual)" : "da empresa"}`} value={ownApiKey} onChange={event => setOwnApiKey(event.target.value)} helperText={hasOwnKey ? "Já existe uma chave salva para este provedor. Deixe vazio para mantê-la." : "A chave será salva nas configurações seguras da empresa e nunca será retornada pelo agente."}/>
    </>}
    {config.aiUsageMode === "system" && <Typography variant="body2" color="textSecondary">O provedor e modelo serão definidos pelo Super Admin e o consumo seguirá as regras de créditos do plano.</Typography>}
  </Paper>;
}
export default function VoiceAgents() {
  const { user } = useContext(AuthContext);
  const [validation, setValidation] = useState(null);
  const [companyAiConfig, setCompanyAiConfig] = useState(null), [ownApiKey, setOwnApiKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState([]), [chatPrompts, setChatPrompts] = useState([]), [loading, setLoading] = useState(true), [editing, setEditing] = useState(undefined), [form, setForm] = useState(empty);
  const [liveAgent, setLiveAgent] = useState(null), [listening, setListening] = useState(false), [testBusy, setTestBusy] = useState(false), [testLog, setTestLog] = useState([]);
  const [preflight, setPreflight] = useState(null), [preflightLoading, setPreflightLoading] = useState(false), [preflightError, setPreflightError] = useState("");
  const preflightRequestRef = useRef(0);
  const recognitionRef = useRef(null), audioRef = useRef(null), testSessionRef = useRef(""), busyRef = useRef(false);
  const load = useCallback(async () => { setLoading(true); try { const [agents, prompts] = await Promise.all([listVoiceAgents(), listChatPromptsForVoice()]); setItems(agents); setChatPrompts(prompts); } catch { toast.error("Não foi possível carregar os agentes"); } finally { setLoading(false); } if (user?.companyId) getCompanyAiConfig(user.companyId).then(setCompanyAiConfig).catch(() => {}); }, [user?.companyId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => () => { preflightRequestRef.current += 1; }, []);
  const open = item => { setEditing(item || null); setOwnApiKey(""); setForm(item ? { ...item, config: { ...empty.config, ...item.config } } : { ...empty, config: { ...empty.config } }); };
  const save = async () => {
    const promptRequired = !form.sourcePromptId || form.promptMode === "custom";
    if (saving || !form.name.trim() || (promptRequired && !form.prompt.trim())) return;
    const voiceConfig = form.config || {};
    const providerKey = providerKeyFields[voiceConfig.provider];
    if (voiceConfig.aiUsageMode === "own" && !ownApiKey.trim() && !companyAiConfig?.hasOwnKeys?.[voiceConfig.provider]) {
      toast.error("Informe uma API key da empresa para o provedor selecionado.");
      return;
    }
    setSaving(true);
    try {
      const savedAgent = editing ? await updateVoiceAgent(editing.id, form) : await createVoiceAgent(form);
      if (voiceConfig.aiUsageMode === "own" && ownApiKey.trim()) {
        try {
          await updateCompanyAiConfig(user.companyId, { [providerKey]: ownApiKey.trim() });
          setOwnApiKey("");
        } catch (error) {
          setEditing(savedAgent);
          toast.error("Agente salvo, mas a chave não foi gravada. Confira a chave e tente salvar novamente.");
          return;
        }
      }
      toast.success("Agente salvo"); setEditing(undefined); setForm(empty); await load();
    } catch (e) { toast.error(e?.response?.data?.error || "Revise os campos"); }
    finally { setSaving(false); }
  };
  const openLiveTest = async item => {
    if (!(window.SpeechRecognition || window.webkitSpeechRecognition)) return toast.error("Seu navegador não oferece reconhecimento de fala para este teste.");
    testSessionRef.current = `test_${item.id}_${Math.random().toString(36).slice(2, 12)}`; setTestLog([]); setLiveAgent(item);
    const requestId = ++preflightRequestRef.current;
    setPreflight(null); setPreflightError(""); setPreflightLoading(true);
    try {
      const result = await testVoiceAgent(item.id);
      if (preflightRequestRef.current === requestId) setPreflight(result);
    } catch (error) {
      if (preflightRequestRef.current === requestId) setPreflightError(error?.response?.data?.error || "Não foi possível verificar o modelo do agente. Feche e tente novamente.");
    } finally {
      if (preflightRequestRef.current === requestId) setPreflightLoading(false);
    }
  };
  const testUnavailable = preflightLoading || !!preflightError || !preflight || preflight.runtime?.contextFits === false;
  const speakTurn = async transcript => {
    if (!transcript.trim() || !liveAgent || busyRef.current || testUnavailable) return;
    const sessionId = testSessionRef.current;
    busyRef.current = true;
    setTestBusy(true); setTestLog(log => [...log, { role: "user", text: transcript }]);
    recognitionRef.current?.stop();
    let waitingForAudio = false;
    const resume = () => {
      if (testSessionRef.current !== sessionId) return;
      busyRef.current = false; setTestBusy(false);
      if (recognitionRef.current) { try { recognitionRef.current.start(); } catch (_error) {} }
    };
    try {
      const result = await testVoiceAgentTurn(liveAgent.id, transcript, sessionId);
      if (testSessionRef.current !== sessionId) return;
      setTestLog(log => [...log, { role: "agent", text: result.response }]);
      if (audioRef.current && result.audio) {
        audioRef.current.src = `data:${result.audioContentType};base64,${result.audio}`;
        audioRef.current.onended = resume; audioRef.current.onerror = resume;
        waitingForAudio = true;
        try { await audioRef.current.play(); }
        catch (error) { waitingForAudio = false; throw error; }
      }
    } catch (error) {
      if (testSessionRef.current === sessionId) {
        const message = error?.response?.data?.error || "Falha na conversa de teste.";
        toast.error(message); setPreflightError(message); stopListening();
      }
    }
    finally { if (!waitingForAudio) resume(); }
  };
  const stopListening = () => { recognitionRef.current?.stop(); recognitionRef.current = null; setListening(false); };
  const closeLiveTest = () => {
    preflightRequestRef.current += 1;
    stopListening();
    busyRef.current = false; setTestBusy(false); audioRef.current?.pause();
    if (liveAgent && testSessionRef.current) endVoiceAgentTest(liveAgent.id, testSessionRef.current).catch(() => {});
    testSessionRef.current = "";
    setLiveAgent(null);
  };
  const startListening = () => {
    if (testUnavailable || testBusy) return;
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition; const recognition = new Recognition();
    recognition.lang = "pt-BR"; recognition.interimResults = false; recognition.continuous = true;
    recognition.onresult = event => { const result = event.results[event.results.length - 1]; if (result.isFinal && !busyRef.current) speakTurn(result[0].transcript); };
    recognition.onerror = () => setListening(false); recognition.onend = () => { if (recognitionRef.current === recognition && !busyRef.current) { try { recognition.start(); } catch (_error) {} } };
    recognitionRef.current = recognition; recognition.start(); setListening(true);
  };
  useEffect(() => () => {
    recognitionRef.current?.stop();
    if (liveAgent && testSessionRef.current) endVoiceAgentTest(liveAgent.id, testSessionRef.current).catch(() => {});
  }, [liveAgent]);
  if (loading) return <CircularProgress />;
  return <><Paper style={{ padding: 24 }}><Grid container justifyContent="space-between"><Typography variant="h5">Agentes de voz</Typography><Button color="primary" variant="contained" onClick={() => open(null)}>Novo agente</Button></Grid>
    {!items.length && <Typography color="textSecondary" style={{ marginTop: 24 }}>Nenhum agente de voz configurado.</Typography>}
    {items.map(item => <Paper variant="outlined" key={item.id} style={{ padding: 16, marginTop: 12 }}><Grid container justifyContent="space-between" alignItems="center"><div><Typography variant="h6">{item.name} {item.hybrid ? "· Híbrido" : ""}</Typography><Typography color="textSecondary">{item.active ? "Ativo" : "Inativo"} · {item.description || "Sem descrição"} · {(item.knowledgeBase || []).filter(entry => entry.active !== false).length} base(s) ativa(s) · {(item.toolsEnabled || []).length} ferramenta(s)</Typography></div><div><Button onClick={() => open(item)}>Editar</Button><Button onClick={() => openLiveTest(item)}>Ligar para testar</Button><Button onClick={async () => { await duplicateVoiceAgent(item.id); load(); }}>Duplicar</Button><Button onClick={async () => { try { setValidation(await testVoiceAgent(item.id)); } catch (err) { toast.error(err.response?.data?.error || "Não foi possível validar o agente."); } }}>Validar</Button><Button color="secondary" onClick={async () => { const message = item.hybrid ? "Remover este agente somente dos canais de voz? Ele continuará disponível nos canais de chat." : "Excluir este agente?"; if (window.confirm(message)) { try { await deleteVoiceAgent(item.id); await load(); } catch (err) { toast.error(err?.response?.data?.error || "Não foi possível remover o agente da voz."); } } }}>{item.hybrid ? "Remover da voz" : "Excluir"}</Button></div></Grid></Paper>)}</Paper>
    <Dialog open={editing !== undefined} onClose={() => { if (!saving) { setEditing(undefined); setForm(empty); } }} maxWidth="md" fullWidth><DialogTitle>{editing ? "Editar agente" : "Novo agente"}</DialogTitle><DialogContent><Typography variant="body2" color="textSecondary">Use um agente de chat existente para compartilhar a identidade e as ferramentas, ou crie um agente de voz independente.</Typography><VoiceAiSettings form={form} setForm={setForm} companyAiConfig={companyAiConfig} ownApiKey={ownApiKey} setOwnApiKey={setOwnApiKey}/>{!editing && <FormControl fullWidth margin="dense"><InputLabel id="voice-source-label">Agente de chat (opcional)</InputLabel><Select labelId="voice-source-label" value={form.sourcePromptId || ""} onChange={e => { const sourcePromptId = e.target.value; const selected = chatPrompts.find(item => String(item.id) === String(sourcePromptId)); setForm(current => ({ ...current, sourcePromptId, name: selected ? selected.name : "", description: selected ? selected.description : "", promptMode: sourcePromptId ? "shared" : "custom", knowledgeSourceMode: selected?.knowledgeSourceMode || "private", prompt: "" })); }}><MenuItem value="">Criar agente de voz independente</MenuItem>{chatPrompts.map(item => <MenuItem key={item.id} value={String(item.id)}>{item.name}</MenuItem>)}</Select></FormControl>}{form.sourcePromptId && <FormControl fullWidth margin="dense"><InputLabel id="voice-prompt-mode-label">Instruções de voz</InputLabel><Select labelId="voice-prompt-mode-label" value={form.promptMode} onChange={e => setForm(current => ({ ...current, promptMode: e.target.value, prompt: e.target.value === "shared" ? "" : current.prompt }))}><MenuItem value="shared">Compartilhar prompt do agente de chat</MenuItem><MenuItem value="custom">Usar prompt personalizado de voz</MenuItem></Select></FormControl>}{Object.values(templates).map(template => <Button key={template.label} disabled={Boolean(form.sourcePromptId && form.promptMode === "shared")} onClick={() => { if (form.prompt && !window.confirm("Substituir a persona atual pelo template?")) return; setForm(current => ({ ...current, prompt: template.prompt, promptMode: "custom", config: { ...current.config, welcome: template.welcome } })); }}>{template.label}</Button>)}<TextField fullWidth required label="Nome" margin="dense" disabled={Boolean(form.sourcePromptId && !editing)} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}/><TextField fullWidth label="Descrição" margin="dense" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })}/>{(!form.sourcePromptId || form.promptMode === "custom") ? <TextField fullWidth required multiline rows={6} label={form.sourcePromptId ? "Prompt personalizado de voz" : "Prompt / persona de voz"} margin="dense" value={form.prompt} onChange={e => setForm({ ...form, prompt: e.target.value })}/> : <Typography variant="body2" color="textSecondary" style={{ marginTop: 12 }}>O agente usará o prompt principal do chat. Alterações futuras nesse prompt também serão aplicadas à voz.</Typography>}<FormControl fullWidth margin="dense"><InputLabel id="voice-knowledge-mode-label">Base de conhecimento da voz</InputLabel><Select labelId="voice-knowledge-mode-label" value={form.knowledgeSourceMode || "private"} onChange={e => setForm(current => ({ ...current, knowledgeSourceMode: e.target.value }))}><MenuItem value="private">Base deste agente</MenuItem><MenuItem value="company">Base geral da empresa</MenuItem></Select></FormControl><Typography variant="caption" color="textSecondary">A base geral usa as fontes compartilhadas da empresa. A base deste agente preserva os conteúdos já associados a ele.</Typography><TextField fullWidth label="Identidade de voz (não é provider)" margin="dense" value={form.voice} onChange={e => setForm({ ...form, voice: e.target.value })}/><TextField fullWidth label="Boas-vindas" margin="dense" value={form.config.welcome} onChange={e => setForm({ ...form, config: { ...form.config, welcome: e.target.value } })}/><TextField fullWidth label="Encerramento" margin="dense" value={form.config.goodbye} onChange={e => setForm({ ...form, config: { ...form.config, goodbye: e.target.value } })}/><FormControlLabel control={<Checkbox checked={form.active} onChange={e => setForm({ ...form, active: e.target.checked })}/>} label="Agente ativo"/><FormControlLabel control={<Checkbox checked={form.config.bargeIn} onChange={e => setForm({ ...form, config: { ...form.config, bargeIn: e.target.checked } })}/>} label="Permitir interrupção (barge-in)"/></DialogContent><DialogActions><Button onClick={() => { setEditing(undefined); setForm(empty); }}>Cancelar</Button><Button color="primary" variant="contained" onClick={save} disabled={saving}>Salvar</Button></DialogActions></Dialog>
    <Dialog open={Boolean(liveAgent)} onClose={closeLiveTest} maxWidth="sm" fullWidth><DialogTitle>Teste ao vivo · {liveAgent?.name}</DialogTitle><DialogContent><Typography color="textSecondary">Converse pelo microfone e ouça a resposta sintetizada. Ações externas ficam desativadas durante o teste.</Typography>{preflightLoading && <Typography role="status" style={{ marginTop: 12 }}><CircularProgress size={16}/> Verificando modelo e contexto…</Typography>}{preflightError && <Typography color="error" role="alert" style={{ marginTop: 12 }}>{preflightError}</Typography>}<RuntimeInfo runtime={preflight?.runtime}/>{preflight?.ready === false && <Typography color="error" style={{ marginTop: 12 }}>{preflight.message}</Typography>}{(preflight?.checks || []).filter(check => !check.ready).map(check => <Typography color="error" key={check.label}>{check.label}: {check.detail}</Typography>)}<Paper variant="outlined" style={{ padding: 12, marginTop: 16, maxHeight: 300, overflowY: "auto" }}>{testLog.map((line, index) => <Typography key={index} style={{ margin: 8 }}><b>{line.role === "user" ? "Você" : liveAgent?.name}:</b> {line.text}</Typography>)}{testBusy && <CircularProgress size={20}/>}</Paper><audio ref={audioRef} controls style={{ width: "100%", marginTop: 12 }}/></DialogContent><DialogActions><Button onClick={stopListening} disabled={!listening}>Desligar</Button><Button color="primary" variant="contained" onClick={listening ? stopListening : startListening} disabled={testBusy || testUnavailable}>{listening ? "Pausar microfone" : "Ligar microfone"}</Button><Button onClick={closeLiveTest}>Fechar</Button></DialogActions></Dialog>
  <Dialog open={!!validation} onClose={() => setValidation(null)} fullWidth maxWidth="sm"><DialogTitle>Validação do agente</DialogTitle><DialogContent><Typography variant="h6">{validation?.message}</Typography><RuntimeInfo runtime={validation?.runtime}/>{(validation?.checks || []).map(check => <Paper variant="outlined" key={check.label} style={{ padding: 12, marginTop: 8 }}><Typography color={check.ready ? "textPrimary" : "error"}>{check.ready ? "✓" : "Pendente:"} {check.label}</Typography>{!check.ready && <Typography variant="body2">{check.detail}</Typography>}</Paper>)}{(validation?.warnings || []).map(warning => <Typography variant="body2" color="textSecondary" key={warning} style={{ marginTop: 12 }}>{warning}</Typography>)}</DialogContent><DialogActions><Button onClick={() => setValidation(null)}>Fechar</Button></DialogActions></Dialog></>;
}
