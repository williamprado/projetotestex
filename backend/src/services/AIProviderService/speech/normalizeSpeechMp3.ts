import { spawn } from "child_process";
import { fromBuffer } from "file-type";
import ffmpegInstaller from "@ffmpeg-installer/ffmpeg";
import { SpeechCancelledError, SpeechTimeoutError, throwIfCancelled } from "./types";

const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
const supportedAudio = new Set(["audio/mpeg", "audio/wav", "audio/vnd.wave", "audio/x-wav", "audio/ogg", "audio/opus", "audio/flac", "audio/x-flac", "audio/mp4", "video/mp4"]);

/** The legacy WhatsApp adapter promises MP3, regardless of the TTS provider. */
export const normalizeSpeechMp3 = async (
  audio: Buffer,
  { signal, timeoutMs = 30000 }: { signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<Buffer> => {
  if (signal) throwIfCancelled(signal);
  if (!audio.length || audio.length > MAX_AUDIO_BYTES) throw new Error("Áudio de síntese vazio ou acima do limite.");
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error("Timeout de conversão inválido.");
  const format = await fromBuffer(audio);
  if (signal) throwIfCancelled(signal);
  if (!format || !supportedAudio.has(format.mime)) throw new Error("Formato real do áudio de síntese não suportado.");
  if (format.mime === "audio/mpeg") return audio;

  return new Promise<Buffer>((resolve, reject) => {
    const process = spawn(ffmpegInstaller.path, [
      "-hide_banner", "-loglevel", "error", "-abort_on", "empty_output", "-i", "pipe:0", "-vn",
      "-ac", "1", "-ar", "24000", "-codec:a", "libmp3lame", "-f", "mp3", "pipe:1"
    ], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    let bytes = 0;
    let failure: Error | undefined;
    let settled = false;
    const stop = (error: Error) => {
      failure = failure || error;
      process.kill("SIGKILL");
    };
    const onAbort = () => stop(new SpeechCancelledError());
    const timer = setTimeout(() => stop(new SpeechTimeoutError("audio_conversion", timeoutMs)), timeoutMs);
    const finish = (error?: Error, result?: Buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (error) reject(error); else resolve(result!);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
    process.on("error", () => finish(new Error("Não foi possível iniciar a conversão de áudio.")));
    process.stdin.on("error", () => { /* EPIPE is reported by the process exit. */ });
    process.stderr.on("data", () => { /* Drain without logging customer audio or provider output. */ });
    process.stdout.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > MAX_AUDIO_BYTES) stop(new Error("Áudio convertido acima do limite."));
      else chunks.push(chunk);
    });
    process.on("close", code => {
      if (failure) return finish(failure);
      if (code !== 0 || bytes === 0) return finish(new Error("Falha na conversão do áudio de síntese para MP3."));
      finish(undefined, Buffer.concat(chunks));
    });
    process.stdin.end(audio);
  });
};
