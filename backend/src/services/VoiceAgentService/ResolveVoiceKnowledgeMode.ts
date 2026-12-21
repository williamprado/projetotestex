const resolveVoiceKnowledgeMode = (agent: any): "company" | "private" => {
  const voiceMode = agent?.config?.voiceAgent?.knowledgeSourceMode;
  if (voiceMode === "company" || voiceMode === "private") return voiceMode;
  return agent?.knowledgeSourceMode === "company" ? "company" : "private";
};

export default resolveVoiceKnowledgeMode;
