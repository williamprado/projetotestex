import { isInsideVoiceWindow, isRetryEligible, retryDelayMs } from "../services/VoiceCampaignService/VoiceCampaignPolicy";
describe("VoiceCampaignPolicy", () => {
  it("evaluates a tenant window in its configured timezone", () => {
    const instant = new Date("2026-01-15T15:00:00Z");
    expect(isInsideVoiceWindow(instant, "America/Sao_Paulo", "11:00", "13:00")).toBe(true);
    expect(isInsideVoiceWindow(instant, "America/Sao_Paulo", "13:00", "18:00")).toBe(false);
  });
  it("supports overnight windows and bounded exponential backoff", () => {
    expect(isInsideVoiceWindow(new Date("2026-01-15T02:00:00Z"), "UTC", "22:00", "06:00")).toBe(true);
    expect(retryDelayMs(1)).toBe(60_000); expect(retryDelayMs(20)).toBe(30 * 60_000);
  });
  it("retries transient outcomes only", () => { expect(isRetryEligible("busy")).toBe(true); expect(isRetryEligible("rejected")).toBe(false); });
});
