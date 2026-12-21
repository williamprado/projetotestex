import hasInboundAIAttachment from "../helpers/hasInboundAIAttachment";

describe("hasInboundAIAttachment", () => {
  it.each([
    [{ audioMessage: {} }],
    [{ imageMessage: {} }],
    [{ documentMessage: {} }],
    [{ documentWithCaptionMessage: { message: { documentMessage: {} } } }],
    [{ ephemeralMessage: { message: { documentMessage: {} } } }],
    [{ viewOnceMessageV2: { message: { imageMessage: {} } } }]
  ])("recognizes supported media message shapes", message => {
    expect(hasInboundAIAttachment(message)).toBe(true);
  });

  it("does not classify plain text as media", () => {
    expect(hasInboundAIAttachment({ conversation: "Olá" })).toBe(false);
  });
});
