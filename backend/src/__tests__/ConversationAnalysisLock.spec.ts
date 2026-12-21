import { acquireConversationAnalysisLock } from "../services/ConversationAnalysisService/ConversationAnalysisLock";

describe("conversation analysis distributed lock", () => {
  it("is bounded, exclusive and releases only with its private token", async () => {
    const redis = { set: jest.fn().mockResolvedValueOnce("OK").mockResolvedValueOnce(null), eval: jest.fn().mockResolvedValue(1) };
    const first = await acquireConversationAnalysisLock(redis as any, "analysis:1", 5000);
    const concurrent = await acquireConversationAnalysisLock(redis as any, "analysis:1", 5000);
    expect(first).not.toBeNull();
    expect(concurrent).toBeNull();
    expect(redis.set).toHaveBeenCalledWith("analysis:1", expect.stringMatching(/^[a-f0-9]{48}$/), "PX", 5000, "NX");
    await first?.release();
    await first?.release();
    expect(redis.eval).toHaveBeenCalledTimes(1);
    expect(redis.eval.mock.calls[0][3]).toMatch(/^[a-f0-9]{48}$/);
  });
});
