import { voiceActionFingerprint } from "../services/VoiceAgentService/VoiceActionIdempotency";

describe("voice action fingerprint", () => {
  const call = { id: 12, userId: 2, contactId: 3, ticketId: 4 };
  it("is stable across key order and ignores only the outer idempotency key", () => {
    const first = voiceActionFingerprint(1, call, "action", { a: 1, nested: { idempotencyKey: "inner", x: 2 }, idempotencyKey: "one" });
    const same = voiceActionFingerprint(1, call, "action", { idempotencyKey: "two", nested: { x: 2, idempotencyKey: "inner" }, a: 1 });
    const changed = voiceActionFingerprint(1, call, "action", { a: 1, nested: { idempotencyKey: "different", x: 2 } });
    expect(first).toBe(same);
    expect(first).not.toBe(changed);
    expect(first).not.toBe(voiceActionFingerprint(2, call, "action", { a: 1, nested: { idempotencyKey: "inner", x: 2 } }));
  });
});
