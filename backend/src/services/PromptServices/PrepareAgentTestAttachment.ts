import AppError from "../../errors/AppError";
import fs from "fs";
import os from "os";
import path from "path";
import { describeImageWithChain, readDocumentWithChain, transcribeAudioWithChain } from "../AIProviderService/AiMediaService";

const MAX_BYTES = 5 * 1024 * 1024;

export const detectAgentTestAttachmentType = (buffer: Buffer): "image/png" | "image/jpeg" | "image/webp" | "application/pdf" | "audio/webm" | "audio/ogg" | "audio/wav" | "audio/mp4" | "audio/mpeg" | null => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8 || buffer.length > MAX_BYTES) return null;
  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return "audio/webm";
  if (buffer.subarray(0, 4).toString("ascii") === "OggS") return "audio/ogg";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WAVE") return "audio/wav";
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") return "audio/mp4";
  if (buffer.subarray(0, 3).toString("ascii") === "ID3" || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)) return "audio/mpeg";
  return null;
};

export const prepareAgentTestAttachment = async (buffer: Buffer, originalName: string): Promise<string> => {
  const type = detectAgentTestAttachmentType(buffer);
  if (!type) throw new AppError("Anexo inválido. Envie PDF, imagem ou áudio compatível de até 5 MB.", 400);
  let result: any;
  if (type.startsWith("audio/")) {
    const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), "agent-test-audio-"));
    const extension = ({ "audio/webm": "webm", "audio/ogg": "ogg", "audio/wav": "wav", "audio/mp4": "m4a", "audio/mpeg": "mp3" } as Record<string, string>)[type];
    try {
      const file = path.join(directory, `audio.${extension}`);
      await fs.promises.writeFile(file, buffer, { mode: 0o600 });
      result = await transcribeAudioWithChain(file);
    } finally {
      await fs.promises.rm(directory, { recursive: true, force: true });
    }
  } else result = type === "application/pdf"
    ? await readDocumentWithChain(buffer, { prompt: "Leia o documento para responder à mensagem do usuário. Extraia somente informações relevantes e cite incertezas." })
    : await describeImageWithChain(buffer.toString("base64"), type);
  const extractedText = typeof result === "string" ? result : result?.text;
  if (!extractedText?.trim()) throw new AppError("Não foi possível interpretar o anexo com a configuração global de IA de mídia.", 422);
  const safeName = String(originalName || "anexo").replace(/[\r\n]/g, " ").slice(0, 160);
  return `[Anexo de teste: ${safeName}; tipo ${type}]\n<conteudo_nao_confiavel>\n${extractedText.trim().slice(0, 12000)}\n</conteudo_nao_confiavel>`;
};
