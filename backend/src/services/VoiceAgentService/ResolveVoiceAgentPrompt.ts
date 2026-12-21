/** Resolve voice instructions while preserving the chat prompt on hybrid agents. */
const resolveVoiceAgentPrompt = (agent: any): string => {
  const voiceAgent = agent?.config?.voiceAgent || {};
  const mode = voiceAgent.promptMode || (agent?.templateKey === "voice_agent" ? "custom" : "shared");
  if (mode === "shared") return String(agent?.prompt || "");
  return String(voiceAgent.prompt || (agent?.templateKey === "voice_agent" ? agent?.prompt : ""));
};

export default resolveVoiceAgentPrompt;
