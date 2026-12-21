import { voiceActionResponse } from "../services/VoiceAgentService/VoiceActionResponse";

describe("voice action response", () => {
  it("does not claim a live transfer for a successful legacy handoff", () => {
    expect(voiceActionResponse({ handoff: true }, { success: true }, false)).toContain("transferência da chamada não foi confirmada");
  });
  it("does not encourage repeating an action with an uncertain outcome", () => {
    expect(voiceActionResponse({ appointment: {} }, { success: false, reason: "execution_failed" }, false)).toContain("antes de solicitar novamente");
  });
});
