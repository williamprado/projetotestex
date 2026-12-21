export interface AzureVoiceConfig {
  key?: string;
  region?: string;
  voice?: string;
}

export interface SpeechAdapterRequest {
  text: string;
  companyId?: number;
  model?: string;
  voice?: string;
  apiKey?: string;
  azure?: AzureVoiceConfig;
  signal: AbortSignal;
}

export interface SpeechAdapterResult {
  audio: Buffer;
  contentType: string;
  model: string;
  voice: string;
}

export interface SpeechAdapter {
  readonly provider: string;
  synthesize(request: SpeechAdapterRequest): Promise<SpeechAdapterResult>;
}

export interface SpeechAttemptLatency {
  provider: string;
  fallbackIndex: number;
  durationMs: number;
  status: "success" | "error" | "timeout";
}

export interface SpeechSynthesisResult extends SpeechAdapterResult {
  requestedProvider: string;
  resolvedProvider: string;
  fallbackIndex: number;
  latencies: {
    totalMs: number;
    providerMs: number;
    attempts: SpeechAttemptLatency[];
  };
}

export class SpeechCancelledError extends Error {
  code = "SPEECH_CANCELLED";
  constructor() {
    super("Síntese de voz cancelada.");
    this.name = "SpeechCancelledError";
  }
}

export class SpeechTimeoutError extends Error {
  code = "SPEECH_TIMEOUT";
  constructor(public readonly provider: string, public readonly timeoutMs: number) {
    super(`Síntese de voz excedeu ${timeoutMs}ms no provedor ${provider}.`);
    this.name = "SpeechTimeoutError";
  }
}

export const throwIfCancelled = (signal: AbortSignal) => {
  if (signal.aborted) throw new SpeechCancelledError();
};
