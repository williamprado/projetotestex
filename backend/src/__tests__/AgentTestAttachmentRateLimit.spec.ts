import { enforceAgentTestAttachmentRateLimit } from "../services/PromptServices/AgentTestAttachmentRateLimit";

describe("agent test media limit", () => {
  it("uses a separate atomic counter per company", async () => {
    const redis = { eval: jest.fn().mockResolvedValue(1) };
    await enforceAgentTestAttachmentRateLimit(redis, 11);
    await enforceAgentTestAttachmentRateLimit(redis, 12);
    expect(redis.eval.mock.calls[0][2]).toBe("agent-test:media:11");
    expect(redis.eval.mock.calls[1][2]).toBe("agent-test:media:12");
    expect(redis.eval.mock.calls[0][0]).toContain("EXPIRE");
  });
  it("rejects requests above the limit", async () => {
    await expect(enforceAgentTestAttachmentRateLimit({ eval: jest.fn().mockResolvedValue(11) }, 11))
      .rejects.toMatchObject({ statusCode: 429 });
  });
  it("fails closed if Redis is unavailable or returns an invalid counter", async () => {
    await expect(enforceAgentTestAttachmentRateLimit({ eval: jest.fn().mockRejectedValue(new Error("offline")) }, 11))
      .rejects.toMatchObject({ statusCode: 503 });
    await expect(enforceAgentTestAttachmentRateLimit({ eval: jest.fn().mockResolvedValue(null) }, 11))
      .rejects.toMatchObject({ statusCode: 503 });
  });
});
