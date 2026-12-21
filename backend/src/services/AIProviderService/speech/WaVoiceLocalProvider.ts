import axios from "axios";
import { readSecret } from "../../../utils/readSecret";
import logger from "../../../utils/logger";
import { SpeechAdapter, SpeechAdapterRequest, SpeechAdapterResult, throwIfCancelled } from "./types";

type CircuitState = { failures: number; openedAt: number | null; active: number; queued: Array<() => void> };
const state: CircuitState = { failures: 0, openedAt: null, active: 0, queued: [] };
const integerEnv = (name: string, fallback: number, minimum: number) => {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= minimum ? value : fallback;
};
const acquire = async (signal: AbortSignal) => {
  const limit = integerEnv("WA_VOICE_LOCAL_CONCURRENCY", 4, 1);
  if (state.active < limit) { state.active += 1; return; }
  await new Promise<void>((resolve, reject) => {
    const enter = () => { signal.removeEventListener("abort", abort); state.active += 1; resolve(); };
    const abort = () => {
      state.queued = state.queued.filter(item => item !== enter);
      reject(Object.assign(new Error("Síntese local cancelada na fila."), { name: "AbortError" }));
    };
    state.queued.push(enter);
    signal.addEventListener("abort", abort, { once: true });
  });
};
const release = () => { state.active = Math.max(0, state.active - 1); state.queued.shift()?.(); };
export const resetWaVoiceLocalRuntime = () => {
  state.failures = 0; state.openedAt = null; state.active = 0; state.queued = [];
};

export default class WaVoiceLocalProvider implements SpeechAdapter {
  readonly provider = "wa_voice_local";
  async synthesize(request: SpeechAdapterRequest): Promise<SpeechAdapterResult> {
    let secret: string;
    try { secret = readSecret("VOICE_ENGINE_INTERNAL_SECRET"); }
    catch { throw Object.assign(new Error("VOICE_ENGINE_INTERNAL_SECRET não configurado."), { code: "LOCAL_TTS_AUTH_MISSING" }); }
    if (!request.companyId || !Number.isInteger(request.companyId) || request.companyId <= 0) {
      throw Object.assign(new Error("companyId obrigatório para síntese local."), { code: "LOCAL_TTS_SCOPE_MISSING" });
    }
    const maxChars = integerEnv("WA_VOICE_LOCAL_MAX_CHARS", 4000, 1);
    if (request.text.length > maxChars) throw Object.assign(new Error(`Texto excede o limite local de ${maxChars} caracteres.`), { code: "LOCAL_TTS_PAYLOAD_TOO_LARGE" });
    const resetMs = integerEnv("WA_VOICE_LOCAL_CIRCUIT_RESET_MS", 30000, 100);
    const threshold = integerEnv("WA_VOICE_LOCAL_CIRCUIT_FAILURES", 3, 1);
    if (state.openedAt && Date.now() - state.openedAt < resetMs) throw Object.assign(new Error("Circuit breaker do TTS local está aberto."), { code: "LOCAL_TTS_CIRCUIT_OPEN" });
    if (state.openedAt) { state.openedAt = null; state.failures = 0; }
    throwIfCancelled(request.signal);
    await acquire(request.signal);
    const started = Date.now();
    try {
      const { data, headers } = await axios.post(
        `${(process.env.VOICE_ENGINE_URL || "http://voice-engine:8000").replace(/\/$/, "")}/v1/tts`,
        { text: request.text, model: request.model || undefined, voice: request.voice || undefined },
        { headers: { "x-wa-internal-secret": secret, "x-wa-company-id": String(request.companyId), "Content-Type": "application/json" }, responseType: "arraybuffer", signal: request.signal, maxContentLength: integerEnv("WA_VOICE_LOCAL_MAX_AUDIO_BYTES", 10 * 1024 * 1024, 1024) }
      );
      state.failures = 0;
      logger.info(`[WaVoiceLocal] success companyId=${request.companyId} durationMs=${Date.now() - started} bytes=${data?.byteLength || 0}`);
      return { audio: Buffer.from(data), contentType: String(headers["content-type"] || "audio/mpeg").split(";")[0], model: String(headers["x-wa-model"] || request.model || "local"), voice: String(headers["x-wa-voice"] || request.voice || "default") };
    } catch (error: any) {
      state.failures += 1;
      if (state.failures >= threshold) state.openedAt = Date.now();
      logger.warn(`[WaVoiceLocal] error companyId=${request.companyId} durationMs=${Date.now() - started} code=${error?.code || error?.response?.status || "request_failed"} failures=${state.failures} circuit=${state.openedAt ? "open" : "closed"}`);
      throw error;
    } finally { release(); }
  }
}
