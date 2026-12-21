export default function ValidateVoiceAgentService(agent: any) {
  const config = agent.config?.voiceAgent || {};
  const checks = [
    { label: "Persona e instruções", ready: !!String(agent.prompt || "").trim(), detail: "Defina objetivo, limites e confirmação antes de ações sensíveis." },
    { label: "Agente ativo", ready: config.active !== false, detail: "Ative o agente para atendimento automático e teste de conversa." },
    { label: "Abertura", ready: !!String(config.welcome || "").trim(), detail: "Inclua identificação da empresa e motivo da chamada." },
    { label: "Duração máxima", ready: Number.isFinite(Number(config.maxDurationMinutes ?? 30)) && Number(config.maxDurationMinutes ?? 30) > 0 && Number(config.maxDurationMinutes ?? 30) <= 120, detail: "Use de 1 a 120 minutos." },
    { label: "Limite de silêncio", ready: Number.isFinite(Number(config.silenceSeconds ?? 20)) && Number(config.silenceSeconds ?? 20) >= 1 && Number(config.silenceSeconds ?? 20) <= 120, detail: "Use de 1 a 120 segundos." }
  ];
  const knowledge = (Array.isArray(agent.knowledgeBase) ? agent.knowledgeBase : []).filter((entry: any) => entry.active !== false);
  const warnings = [
    ...(!agent.voice ? ["Voz não definida no agente: será usada a configuração global do provider."] : []),
    ...(!knowledge.length ? ["Sem conteúdo de conhecimento ativo vinculado."] : []),
    "Esta validação verifica configuração. Não confirma SIP, microfone, geração de áudio nem transferência de voz."
  ];
  return { safe: true, agentId: agent.id, ready: checks.every(check => check.ready), checks, warnings, knowledgeCount: knowledge.length, message: checks.every(check => check.ready) ? "Configuração pronta para teste de conversa." : "Revise as pendências antes do teste." };
}
