import axios from "axios";
import WaVoiceLocalProvider, { resetWaVoiceLocalRuntime } from "../services/AIProviderService/speech/WaVoiceLocalProvider";

jest.mock("axios");
const mockedPost = axios.post as jest.Mock;
const request = () => ({ text: "olá", companyId: 7, signal: new AbortController().signal });

describe("WaVoiceLocalProvider", () => {
  beforeEach(() => {
    resetWaVoiceLocalRuntime();
    process.env.VOICE_ENGINE_INTERNAL_SECRET = "test-secret";
    process.env.WA_VOICE_LOCAL_CIRCUIT_FAILURES = "2";
  });
  afterEach(() => { delete process.env.VOICE_ENGINE_INTERNAL_SECRET; });

  it("falha fechado quando o segredo não existe", async () => {
    delete process.env.VOICE_ENGINE_INTERNAL_SECRET;
    await expect(new WaVoiceLocalProvider().synthesize(request())).rejects.toMatchObject({ code: "LOCAL_TTS_AUTH_MISSING" });
    expect(mockedPost).not.toHaveBeenCalled();
  });

  it("autentica, isola a empresa e devolve áudio", async () => {
    mockedPost.mockResolvedValue({ data: Buffer.from("audio"), headers: { "content-type": "audio/mpeg", "x-wa-model": "piper-test", "x-wa-voice": "pt" } });
    const result = await new WaVoiceLocalProvider().synthesize(request());
    expect(result.audio.toString()).toBe("audio");
    expect(mockedPost.mock.calls[0][2].headers).toMatchObject({ "x-wa-internal-secret": "test-secret", "x-wa-company-id": "7" });
  });

  it("abre o circuit breaker após falhas consecutivas", async () => {
    mockedPost.mockRejectedValue(new Error("offline"));
    const provider = new WaVoiceLocalProvider();
    await expect(provider.synthesize(request())).rejects.toThrow("offline");
    await expect(provider.synthesize(request())).rejects.toThrow("offline");
    await expect(provider.synthesize(request())).rejects.toMatchObject({ code: "LOCAL_TTS_CIRCUIT_OPEN" });
    expect(mockedPost).toHaveBeenCalledTimes(2);
  });
});
