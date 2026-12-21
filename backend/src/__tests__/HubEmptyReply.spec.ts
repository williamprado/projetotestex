import { countSentHubMedia, HUB_EMPTY_REPLY, resolveHubEmptyReply } from "../services/ChannelHubService/HubEmptyReply";

describe("hub empty reply", () => {
  it.each(["", "  ", "\n"])("returns a neutral fallback for an empty response", value => {
    expect(resolveHubEmptyReply(value, 0)).toBe(HUB_EMPTY_REPLY);
  });

  it("keeps a media-only response silent", () => {
    expect(resolveHubEmptyReply("", 1)).toBe("");
  });

  it("preserves an actual answer", () => {
    expect(resolveHubEmptyReply("  Qual horário prefere?  ", 0)).toBe("Qual horário prefere?");
  });

  it("uses the fallback when every attachment fails", async () => {
    const errors = jest.fn();
    const sent = await countSentHubMedia(["a", "b"], async () => { throw new Error("send failed"); }, errors);
    expect(errors).toHaveBeenCalledTimes(2);
    expect(resolveHubEmptyReply("", sent)).toBe(HUB_EMPTY_REPLY);
  });

  it("keeps media-only replies silent only if an attachment was sent", async () => {
    const send = jest.fn().mockRejectedValueOnce(new Error("send failed")).mockResolvedValueOnce(undefined);
    const sent = await countSentHubMedia(["a", "b"], send, jest.fn());
    expect(sent).toBe(1);
    expect(resolveHubEmptyReply("", sent)).toBe("");
  });
});
