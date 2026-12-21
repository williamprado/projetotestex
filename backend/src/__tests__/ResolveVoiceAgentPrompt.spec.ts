import resolveVoiceAgentPrompt from "../services/VoiceAgentService/ResolveVoiceAgentPrompt";

describe("resolveVoiceAgentPrompt", () => {
  it("uses the current chat prompt for a shared hybrid agent", () => {
    expect(resolveVoiceAgentPrompt({
      templateKey: "chat_agent",
      prompt: "Chat persona",
      config: { voiceAgent: { promptMode: "shared", prompt: "stale voice copy" } }
    })).toBe("Chat persona");
  });

  it("uses a voice override without replacing the chat prompt", () => {
    expect(resolveVoiceAgentPrompt({
      templateKey: "chat_agent",
      prompt: "Chat persona",
      config: { voiceAgent: { promptMode: "custom", prompt: "Voice persona" } }
    })).toBe("Voice persona");
  });

  it("preserves legacy standalone voice prompts", () => {
    expect(resolveVoiceAgentPrompt({ templateKey: "voice_agent", prompt: "Legacy voice persona", config: {} })).toBe("Legacy voice persona");
  });

  it("defaults legacy hybrid agents to their shared chat prompt", () => {
    expect(resolveVoiceAgentPrompt({ templateKey: "chat_agent", prompt: "Chat persona", config: { capabilities: { voice: true } } })).toBe("Chat persona");
  });
});
