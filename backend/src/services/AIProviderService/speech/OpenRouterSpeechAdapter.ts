import { SpeechAdapter, SpeechAdapterRequest, SpeechAdapterResult, throwIfCancelled } from "./types";
import { pcmToWav } from "./pcmToWav";

// O OpenRouter NÃO tem endpoint de speech com modelos TTS dedicados (testado em
// produção: /api/v1/audio/speech rejeita qualquer modelo com "does not exist").
// A síntese de voz acontece via chat/completions com modalities ["text","audio"]
// (modelos openai/gpt-audio*). A API exige stream=true e format "pcm16",
// retornando PCM16 cru em chunks base64 no delta.audio — embrulhamos em WAV
// (24 kHz mono, taxa nativa da saída de áudio dos gpt-audio).
const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "openai/gpt-audio-mini";
const DEFAULT_VOICE = "alloy";
const OUTPUT_SAMPLE_RATE = 24000;

// Vozes estilo OpenAI; nomes de outros provedores (ex. Azure no prompt.voice)
// caem no default.
const OPENROUTER_VOICES = new Set([
  "alloy", "echo", "fable", "onyx", "nova", "shimmer", "ash", "ballad",
  "coral", "sage", "verse"
]);

export default class OpenRouterSpeechAdapter implements SpeechAdapter {
  readonly provider = "openrouter";

  async synthesize(request: SpeechAdapterRequest): Promise<SpeechAdapterResult> {
    if (!request.apiKey) throw new Error("Chave OpenRouter não configurada.");
    throwIfCancelled(request.signal);
    const model = request.model || DEFAULT_MODEL;
    const voice = OPENROUTER_VOICES.has(String(request.voice || "")) ? String(request.voice) : DEFAULT_VOICE;
    const response = await fetch(OPENROUTER_CHAT_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${request.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        modalities: ["text", "audio"],
        audio: { voice, format: "pcm16" },
        stream: true,
        messages: [
          {
            role: "user",
            content: `Leia o texto a seguir em voz alta, exatamente como está, sem acrescentar nenhuma outra palavra:\n\n${request.text}`
          }
        ]
      }),
      signal: request.signal
    });
    throwIfCancelled(request.signal);
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`OpenRouter TTS falhou (${response.status}): ${detail.slice(0, 200)}`);
    }
    if (!response.body) throw new Error("OpenRouter TTS não retornou stream.");

    // Consome o SSE acumulando os chunks de áudio (delta.audio.data, base64).
    const chunks: string[] = [];
    let streamError: string | null = null;
    const handleLine = (line: string): boolean => {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) return true;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") return true;
      let parsed: any;
      try {
        parsed = JSON.parse(payload);
      } catch {
        return true;
      }
      if (parsed?.error) {
        streamError = String(parsed.error?.message || JSON.stringify(parsed.error)).slice(0, 200);
        return false;
      }
      const audioDelta = parsed?.choices?.[0]?.delta?.audio;
      if (audioDelta?.data) chunks.push(String(audioDelta.data));
      return true;
    };
    const reader = (response.body as unknown as AsyncIterable<Uint8Array>)[Symbol.asyncIterator]();
    try {
      let buffer = "";
      while (true) {
        const { done, value } = await reader.next();
        if (done) break;
        buffer += Buffer.from(value).toString("utf-8");
        let newlineIndex: number;
        while ((newlineIndex = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, newlineIndex);
          buffer = buffer.slice(newlineIndex + 1);
          if (!handleLine(line)) break;
        }
        throwIfCancelled(request.signal);
        if (streamError) break;
      }
      // Último evento sem terminador não deve ser perdido.
      handleLine(buffer);
    } finally {
      reader.return?.(undefined as never)?.catch(() => {});
    }
    throwIfCancelled(request.signal);
    if (streamError) throw new Error(`OpenRouter TTS falhou: ${streamError}`);

    const pcm = Buffer.from(chunks.join(""), "base64");
    if (!pcm.length) throw new Error("OpenRouter TTS não retornou áudio.");
    return {
      audio: pcmToWav(pcm, OUTPUT_SAMPLE_RATE),
      contentType: "audio/wav",
      model,
      voice
    };
  }
}
