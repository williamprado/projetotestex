import fs from "fs";
import logger from "../../utils/logger";
import { CategoryChainEntry, getCategoryAiChain } from "./AIProviderService";
import AzureSpeechAdapter from "./speech/AzureSpeechAdapter";
import ElevenLabsSpeechAdapter from "./speech/ElevenLabsSpeechAdapter";
import GeminiSpeechAdapter from "./speech/GeminiSpeechAdapter";
import GroqSpeechAdapter from "./speech/GroqSpeechAdapter";
import OpenAiSpeechAdapter from "./speech/OpenAiSpeechAdapter";
import OpenRouterSpeechAdapter from "./speech/OpenRouterSpeechAdapter";
import WaVoiceLocalProvider from "./speech/WaVoiceLocalProvider";
import { normalizeSpeechMp3 } from "./speech/normalizeSpeechMp3";
import {
  AzureVoiceConfig,
  SpeechAdapter,
  SpeechCancelledError,
  SpeechSynthesisResult,
  SpeechTimeoutError,
  throwIfCancelled
} from "./speech/types";

export * from "./speech/types";

const defaultAdapters = (): Record<string, SpeechAdapter> => {
  const adapters = [
    new AzureSpeechAdapter(),
    new OpenAiSpeechAdapter(),
    new ElevenLabsSpeechAdapter(),
    new GroqSpeechAdapter(),
    new GeminiSpeechAdapter(),
    new OpenRouterSpeechAdapter(),
    new WaVoiceLocalProvider()
  ];
  return Object.fromEntries(adapters.map(adapter => [adapter.provider, adapter]));
};

const elapsedMs = (started: bigint) => Number(process.hrtime.bigint() - started) / 1_000_000;

export const synthesizeSpeech = async ({
  text,
  companyId,
  azure,
  voice,
  signal,
  timeoutMs = 60000,
  chain: suppliedChain,
  adapters = defaultAdapters()
}: {
  text: string;
  companyId?: number;
  azure?: AzureVoiceConfig;
  voice?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  chain?: CategoryChainEntry[];
  adapters?: Record<string, SpeechAdapter>;
}): Promise<SpeechSynthesisResult> => {
  if (!text?.trim()) throw new Error("Texto para síntese não informado.");
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error("Timeout de síntese inválido.");
  const chain = suppliedChain || await getCategoryAiChain("audio");
  // Caso E/compatibilidade: sem configuração global, o Azure do prompt continua disponível.
  const effectiveChain = chain.length ? chain : [{ provider: "azure", model: "", apiKey: "" }];
  const requestedProvider = effectiveChain[0].provider;
  const totalStarted = process.hrtime.bigint();
  const attempts: SpeechSynthesisResult["latencies"]["attempts"] = [];
  let lastError: any;

  for (let fallbackIndex = 0; fallbackIndex < effectiveChain.length; fallbackIndex += 1) {
    throwIfCancelled(signal || new AbortController().signal);
    const entry = effectiveChain[fallbackIndex];
    const adapter = adapters[entry.provider];
    const attemptStarted = process.hrtime.bigint();
    if (!adapter) {
      lastError = new Error(`Provedor de áudio não suportado: ${entry.provider}`);
      attempts.push({ provider: entry.provider, fallbackIndex, durationMs: elapsedMs(attemptStarted), status: "error" });
      continue;
    }

    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener("abort", onExternalAbort, { once: true });
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new SpeechTimeoutError(entry.provider, timeoutMs));
        }, timeoutMs);
      });
      const result = await Promise.race([
        adapter.synthesize({ text, companyId, model: entry.model, voice, apiKey: entry.apiKey, azure: entry.azure || azure, signal: controller.signal }),
        timeout
      ]);
      const providerMs = elapsedMs(attemptStarted);
      attempts.push({ provider: entry.provider, fallbackIndex, durationMs: providerMs, status: "success" });
      return {
        ...result,
        requestedProvider,
        resolvedProvider: entry.provider,
        fallbackIndex,
        latencies: { totalMs: elapsedMs(totalStarted), providerMs, attempts }
      };
    } catch (error: any) {
      const cancelled = Boolean(signal?.aborted) || error instanceof SpeechCancelledError ||
        (controller.signal.aborted && !(error instanceof SpeechTimeoutError));
      if (cancelled) throw new SpeechCancelledError();
      lastError = error;
      attempts.push({
        provider: entry.provider,
        fallbackIndex,
        durationMs: elapsedMs(attemptStarted),
        status: error instanceof SpeechTimeoutError ? "timeout" : "error"
      });
      logger.warn(`[AiSpeech] TTS falhou provider=${entry.provider} fallbackIndex=${fallbackIndex} code=${error?.code || "provider_error"} detail=${String(error?.message || "").slice(0, 180)}; tentando contingência`);
    } finally {
      if (timer) clearTimeout(timer);
      signal?.removeEventListener("abort", onExternalAbort);
    }
  }
  const exhausted = new Error(`Cadeia de síntese esgotada após ${attempts.length} tentativa(s).`);
  (exhausted as any).code = "SPEECH_CHAIN_EXHAUSTED";
  (exhausted as any).cause = lastError;
  (exhausted as any).attempts = attempts;
  throw exhausted;
};

// Wrapper legado usado pelos fluxos WhatsApp: mantém o contrato MP3, mas
// converte o áudio real (o motor local retorna WAV), sem apenas renomeá-lo.
export const synthesizeSpeechWithFallback = async ({
  text,
  companyId,
  fileBase,
  azure,
  signal,
  timeoutMs
}: {
  text: string;
  companyId?: number;
  fileBase: string;
  azure?: AzureVoiceConfig;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<void> => {
  const result = await synthesizeSpeech({ text, companyId, azure, signal, timeoutMs });
  const audio = await normalizeSpeechMp3(result.audio, { signal, timeoutMs });
  if (signal) throwIfCancelled(signal);
  await fs.promises.writeFile(`${fileBase}.mp3`, audio);
};
