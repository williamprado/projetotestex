import {
  ResultReason,
  SpeechConfig,
  SpeechSynthesisOutputFormat,
  SpeechSynthesizer
} from "microsoft-cognitiveservices-speech-sdk";
import {
  SpeechAdapter,
  SpeechAdapterRequest,
  SpeechAdapterResult,
  SpeechCancelledError,
  throwIfCancelled
} from "./types";

export default class AzureSpeechAdapter implements SpeechAdapter {
  readonly provider = "azure";

  synthesize(request: SpeechAdapterRequest): Promise<SpeechAdapterResult> {
    const { azure = {}, signal } = request;
    if (!azure.key || !azure.region) {
      return Promise.reject(new Error("Credenciais Azure (voz) não configuradas no prompt."));
    }
    throwIfCancelled(signal);
    const voice = request.voice || azure.voice || "pt-BR-FabioNeural";
    const model = request.model || "azure-neural-tts";
    const config = SpeechConfig.fromSubscription(azure.key, azure.region);
    config.speechSynthesisVoiceName = voice;
    config.speechSynthesisOutputFormat = SpeechSynthesisOutputFormat.Audio16Khz32KBitRateMonoMp3;
    const synthesizer = new SpeechSynthesizer(config);

    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (callback: () => void) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", onAbort);
        synthesizer.close();
        callback();
      };
      const onAbort = () => finish(() => reject(new SpeechCancelledError()));
      signal.addEventListener("abort", onAbort, { once: true });
      synthesizer.speakTextAsync(
        request.text,
        result => finish(() => {
          if (!result || result.reason !== ResultReason.SynthesizingAudioCompleted) {
            reject(new Error("Azure TTS não retornou áudio completo."));
            return;
          }
          resolve({
            audio: Buffer.from(result.audioData),
            contentType: "audio/mpeg",
            model,
            voice
          });
        }),
        error => finish(() => reject(new Error(String(error))))
      );
    });
  }
}
