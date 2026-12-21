import {
  SpeechAdapter,
  SpeechCancelledError,
  SpeechTimeoutError,
  synthesizeSpeech
} from "../services/AIProviderService/AiSpeechService";

const adapter = (provider: string, implementation: SpeechAdapter["synthesize"]): SpeechAdapter => ({
  provider,
  synthesize: implementation
});
const ok = (provider: string, value = provider) => adapter(provider, async () => ({
  audio: Buffer.from(value), contentType: "audio/mpeg", model: `${provider}-model`, voice: `${provider}-voice`
}));
const chain = (providers: string[]) => providers.map(provider => ({ provider, model: "", apiKey: "key" }));

describe("AiSpeechService", () => {
  it("caso A: retorna o principal e metadados completos", async () => {
    const result = await synthesizeSpeech({ text: "olá", chain: chain(["primary"]), adapters: { primary: ok("primary") } });
    expect(result).toMatchObject({ requestedProvider: "primary", resolvedProvider: "primary", fallbackIndex: 0, contentType: "audio/mpeg", model: "primary-model", voice: "primary-voice" });
    expect(result.audio.toString()).toBe("primary");
    expect(result.latencies.attempts).toHaveLength(1);
  });

  it("passa credenciais de Azure resolvidas na cadeia global ao adaptador", async () => {
    const synthesize = jest.fn(async () => ({
      audio: Buffer.from("azure"), contentType: "audio/mpeg", model: "neural", voice: "pt-BR"
    }));
    const result = await synthesizeSpeech({
      text: "olá",
      chain: [{ provider: "azure", model: "neural", apiKey: "", azure: { key: "global-key", region: "brazilsouth", voice: "pt-BR" } }],
      adapters: { azure: adapter("azure", synthesize) }
    });

    expect(result.resolvedProvider).toBe("azure");
    expect(synthesize).toHaveBeenCalledWith(expect.objectContaining({
      azure: { key: "global-key", region: "brazilsouth", voice: "pt-BR" }
    }));
  });

  it("caso B: usa contingência quando o principal falha", async () => {
    const primary = adapter("primary", async () => { throw new Error("indisponível"); });
    const result = await synthesizeSpeech({ text: "olá", chain: chain(["primary", "backup"]), adapters: { primary, backup: ok("backup") } });
    expect(result).toMatchObject({ requestedProvider: "primary", resolvedProvider: "backup", fallbackIndex: 1 });
    expect(result.latencies.attempts.map(item => item.status)).toEqual(["error", "success"]);
  });

  it("caso C: informa cadeia esgotada sem esconder tentativas", async () => {
    const fail = (provider: string) => adapter(provider, async () => { throw new Error(provider); });
    await expect(synthesizeSpeech({ text: "olá", chain: chain(["one", "two"]), adapters: { one: fail("one"), two: fail("two") } }))
      .rejects.toMatchObject({ code: "SPEECH_CHAIN_EXHAUSTED", attempts: expect.any(Array) });
  });

  it("caso D: timeout efetivo aborta o adapter e permite contingência", async () => {
    let aborted = false;
    const slow = adapter("slow", ({ signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => { aborted = true; reject(new SpeechTimeoutError("slow", 5)); });
    }));
    const result = await synthesizeSpeech({ text: "olá", timeoutMs: 5, chain: chain(["slow", "backup"]), adapters: { slow, backup: ok("backup") } });
    expect(aborted).toBe(true);
    expect(result.resolvedProvider).toBe("backup");
    expect(result.latencies.attempts[0].status).toBe("timeout");
  });

  it("cancelamento não aciona contingência", async () => {
    const controller = new AbortController();
    const backup = jest.fn(ok("backup").synthesize);
    const slow = adapter("slow", ({ signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new SpeechCancelledError()));
    }));
    const pending = synthesizeSpeech({ text: "olá", signal: controller.signal, chain: chain(["slow", "backup"]), adapters: { slow, backup: adapter("backup", backup) } });
    controller.abort();
    await expect(pending).rejects.toBeInstanceOf(SpeechCancelledError);
    expect(backup).not.toHaveBeenCalled();
  });
});
