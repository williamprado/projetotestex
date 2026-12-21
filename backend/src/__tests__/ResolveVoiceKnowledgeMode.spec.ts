import resolveVoiceKnowledgeMode from "../services/VoiceAgentService/ResolveVoiceKnowledgeMode";

describe("resolveVoiceKnowledgeMode", () => {
  it("honors a voice-specific choice without changing the chat knowledge mode", () => {
    expect(resolveVoiceKnowledgeMode({
      knowledgeSourceMode: "private",
      config: { voiceAgent: { knowledgeSourceMode: "company" } }
    })).toBe("company");
  });

  it("inherits the prompt knowledge mode for existing voice agents", () => {
    expect(resolveVoiceKnowledgeMode({ knowledgeSourceMode: "company", config: { voiceAgent: {} } })).toBe("company");
  });

  it("defaults legacy records to their private agent knowledge", () => {
    expect(resolveVoiceKnowledgeMode({ config: {} })).toBe("private");
  });
});
