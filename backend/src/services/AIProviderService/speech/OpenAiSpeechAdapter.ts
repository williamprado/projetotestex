import { SpeechAdapter, SpeechAdapterRequest, SpeechAdapterResult, throwIfCancelled } from "./types";

export default class OpenAiSpeechAdapter implements SpeechAdapter {
  readonly provider = "openai";

  async synthesize(request: SpeechAdapterRequest): Promise<SpeechAdapterResult> {
    if (!request.apiKey) throw new Error("Chave OpenAI não configurada.");
    throwIfCancelled(request.signal);
    const model = request.model || "tts-1";
    const voice = request.voice || "alloy";
    const { default: OpenAI } = await import("openai");
    const client = new OpenAI({ apiKey: request.apiKey });
    const response = await client.audio.speech.create({
      model,
      voice,
      input: request.text,
      response_format: "mp3"
    } as any, { signal: request.signal } as any);
    throwIfCancelled(request.signal);
    return {
      audio: Buffer.from(await response.arrayBuffer()),
      contentType: "audio/mpeg",
      model,
      voice
    };
  }
}
