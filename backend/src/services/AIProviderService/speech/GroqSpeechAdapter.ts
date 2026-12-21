import { SpeechAdapter, SpeechAdapterRequest, SpeechAdapterResult, throwIfCancelled } from "./types";

// TTS da Groq (endpoint compatível com OpenAI): consome a chave global Groq
// já configurada no sistema (AiProviderKeys / Setting groqApiKey / env).
// Obs.: os modelos Orpheus da Groq sintetizam apenas inglês (v1-english) ou
// árabe, aceitam só response_format wav e limitam o input a 200 caracteres.
const GROQ_SPEECH_URL = "https://api.groq.com/openai/v1/audio/speech";
const DEFAULT_MODEL = "canopylabs/orpheus-v1-english";
const DEFAULT_VOICE = "hannah";
const MAX_INPUT_CHARS = 200;

// Vozes válidas do Orpheus; nomes de outros provedores (ex. Azure no
// prompt.voice) caem no default.
const GROQ_VOICES = new Set([
  "autumn", "diana", "hannah", "austin", "daniel", "troy",
  "abdullah", "fahad", "sultan", "lulwa", "noura", "aisha"
]);

export default class GroqSpeechAdapter implements SpeechAdapter {
  readonly provider = "groq";

  async synthesize(request: SpeechAdapterRequest): Promise<SpeechAdapterResult> {
    if (!request.apiKey) throw new Error("Chave Groq não configurada.");
    throwIfCancelled(request.signal);
    const model = request.model || DEFAULT_MODEL;
    const voice = GROQ_VOICES.has(String(request.voice || "").toLowerCase())
      ? String(request.voice).toLowerCase()
      : DEFAULT_VOICE;
    const response = await fetch(GROQ_SPEECH_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${request.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        voice,
        input: request.text.slice(0, MAX_INPUT_CHARS),
        response_format: "wav"
      }),
      signal: request.signal
    });
    throwIfCancelled(request.signal);
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Groq TTS falhou (${response.status}): ${detail.slice(0, 200)}`);
    }
    return {
      audio: Buffer.from(await response.arrayBuffer()),
      contentType: "audio/wav",
      model,
      voice
    };
  }
}
