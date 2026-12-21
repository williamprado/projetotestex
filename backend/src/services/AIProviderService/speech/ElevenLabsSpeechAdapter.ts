import axios from "axios";
import { getElevenLabsVoiceId } from "../AIProviderService";
import { SpeechAdapter, SpeechAdapterRequest, SpeechAdapterResult, throwIfCancelled } from "./types";

export default class ElevenLabsSpeechAdapter implements SpeechAdapter {
  readonly provider = "elevenlabs";

  async synthesize(request: SpeechAdapterRequest): Promise<SpeechAdapterResult> {
    if (!request.apiKey) throw new Error("Chave ElevenLabs não configurada.");
    throwIfCancelled(request.signal);
    const voice = request.voice || await getElevenLabsVoiceId();
    const model = request.model || "eleven_multilingual_v2";
    const { data } = await axios.post(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`,
      { text: request.text, model_id: model },
      {
        headers: { "xi-api-key": request.apiKey, "Content-Type": "application/json" },
        responseType: "arraybuffer",
        signal: request.signal
      }
    );
    return { audio: Buffer.from(data), contentType: "audio/mpeg", model, voice };
  }
}
