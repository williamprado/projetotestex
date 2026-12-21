import { SpeechAdapter, SpeechAdapterRequest, SpeechAdapterResult, throwIfCancelled } from "./types";
import { pcmToWav } from "./pcmToWav";

// TTS do Google Gemini: consome a chave global Gemini já configurada no
// sistema (AiProviderKeys / Setting geminiApiKey / env). A API retorna PCM
// cru (L16) sem contêiner — embrulhamos em WAV para os consumidores
// (ffmpeg do fluxo de voz, normalizeSpeechMp3) detectarem o formato.
const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_MODEL = "gemini-3.8-flash-tts";
const DEFAULT_VOICE = "Kore";

// Vozes prebuilt do Gemini TTS; nomes de outros provedores (ex. Azure no
// prompt.voice) caem no default.
const GEMINI_VOICES = new Set([
  "Zephyr", "Puck", "Charon", "Kore", "Fenrir", "Leda", "Orus", "Aoede",
  "Callirrhoe", "Autonoe", "Enceladus", "Iapetus", "Umbriel", "Algieba",
  "Despina", "Erinome", "Algenib", "Rasalgethi", "Laomedeia", "Achernar",
  "Alnilam", "Schedar", "Gacrux", "Pulcherrima", "Achird", "Zubenelgenubi",
  "Vindemiatrix", "Sadachbia", "Sadaltager", "Sulafat"
]);

const parseSampleRate = (mimeType: string | undefined): number => {
  const match = /rate=(\d+)/i.exec(String(mimeType || ""));
  const rate = match ? Number(match[1]) : NaN;
  return Number.isFinite(rate) && rate > 0 ? rate : 24000;
};

export default class GeminiSpeechAdapter implements SpeechAdapter {
  readonly provider = "gemini";

  async synthesize(request: SpeechAdapterRequest): Promise<SpeechAdapterResult> {
    if (!request.apiKey) throw new Error("Chave Gemini não configurada.");
    throwIfCancelled(request.signal);
    const model = request.model || DEFAULT_MODEL;
    const voice = GEMINI_VOICES.has(String(request.voice || "")) ? String(request.voice) : DEFAULT_VOICE;
    const response = await fetch(
      `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "x-goog-api-key": request.apiKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: request.text }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: voice }
              }
            }
          }
        }),
        signal: request.signal
      }
    );
    throwIfCancelled(request.signal);
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Gemini TTS falhou (${response.status}): ${detail.slice(0, 200)}`);
    }
    const payload: any = await response.json();
    const part = payload?.candidates?.[0]?.content?.parts?.find(
      (candidate: any) => candidate?.inlineData?.data
    );
    if (!part?.inlineData?.data) {
      throw new Error("Gemini TTS não retornou áudio.");
    }
    const pcm = Buffer.from(String(part.inlineData.data), "base64");
    const mime = String(part.inlineData.mimeType || "").toLowerCase();
    // Alguns modelos retornam WAV completo (header RIFF) — só embrulhamos PCM cru.
    const alreadyWav = mime.includes("wav") || pcm.subarray(0, 4).toString("ascii") === "RIFF";
    const sampleRate = parseSampleRate(part.inlineData.mimeType);
    return {
      audio: alreadyWav ? pcm : pcmToWav(pcm, sampleRate),
      contentType: "audio/wav",
      model,
      voice
    };
  }
}
