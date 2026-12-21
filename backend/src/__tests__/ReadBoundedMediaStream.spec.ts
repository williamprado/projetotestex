import { Readable } from "stream";
import readBoundedMediaStream from "../helpers/readBoundedMediaStream";

describe("readBoundedMediaStream", () => {
  it("collects chunks that fit the configured budget", async () => {
    const result = await readBoundedMediaStream(Readable.from([Buffer.from("abc"), Buffer.from("de")]), 5);
    expect(result.toString()).toBe("abcde");
  });

  it("stops reading media when the byte budget is exceeded", async () => {
    await expect(readBoundedMediaStream(Readable.from([Buffer.from("abc"), Buffer.from("def")]), 5))
      .rejects.toThrow("A mídia excede o limite permitido.");
  });

  it("rejects invalid limits", async () => {
    await expect(readBoundedMediaStream(Readable.from([]), 0)).rejects.toThrow("Limite de mídia inválido.");
  });
});
