import { fromBuffer } from "file-type";
import { normalizeSpeechMp3 } from "../services/AIProviderService/speech/normalizeSpeechMp3";
import { SpeechCancelledError, SpeechTimeoutError } from "../services/AIProviderService/speech/types";

const wav = () => {
  const pcm = Buffer.alloc(3200); // 100 ms, mono signed PCM16 at 16 kHz.
  const header = Buffer.alloc(44);
  header.write("RIFF", 0); header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8); header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16000, 24); header.writeUInt32LE(32000, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write("data", 36); header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
};

describe("legacy speech MP3 contract", () => {
  it("transcodes real WAV bytes to MP3 and preserves existing MP3 without re-encoding", async () => {
    const source = wav();
    expect((await fromBuffer(source))?.ext).toBe("wav");
    const mp3 = await normalizeSpeechMp3(source);
    expect((await fromBuffer(mp3))?.mime).toBe("audio/mpeg");
    expect(mp3.equals(source)).toBe(false);
    expect(await normalizeSpeechMp3(mp3)).toBe(mp3);
  });

  it("rejects unsupported data and empty audio instead of labelling it MP3", async () => {
    await expect(normalizeSpeechMp3(Buffer.alloc(0))).rejects.toThrow("vazio");
    await expect(normalizeSpeechMp3(Buffer.alloc(100))).rejects.toThrow("não suportado");
  });

  it("does not convert a cancelled response", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(normalizeSpeechMp3(wav(), { signal: controller.signal })).rejects.toBeInstanceOf(SpeechCancelledError);
  });

  it("fails conversion of a truncated WAV rather than creating a mislabeled MP3", async () => {
    await expect(normalizeSpeechMp3(wav().subarray(0, 44))).rejects.toThrow("Falha na conversão");
  });

  it("terminates conversion when the deadline expires", async () => {
    await expect(normalizeSpeechMp3(wav(), { timeoutMs: 1 })).rejects.toBeInstanceOf(SpeechTimeoutError);
  });
});
