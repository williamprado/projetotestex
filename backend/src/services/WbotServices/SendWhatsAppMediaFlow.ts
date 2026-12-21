// @ts-nocheck
import { WAMessage, AnyMessageContent, WAPresence } from "@whiskeysockets/baileys";
import * as Sentry from "@sentry/node";
import fs from "fs";
import { exec } from "child_process";
import path from "path";
import ffmpegPath from "@ffmpeg-installer/ffmpeg";
import AppError from "../../errors/AppError";
import GetTicketWbot from "../../helpers/GetTicketWbot";
import Ticket from "../../models/Ticket";
import mime from "mime-types";
import Contact from "../../models/Contact";
import Whatsapp from "../../models/Whatsapp";
import { ProviderFactory } from "../whatsapp/providers/ProviderFactory";

interface Request {
  media: Express.Multer.File;
  ticket: Ticket;
  body?: string;
}

interface RequestFlow {
  media: string;
  ticket: Ticket;
  body?: string;
  isFlow?: boolean;
  isRecord?: boolean;
}

const publicFolder = path.resolve(__dirname, "..", "..", "..", "public");

const processAudio = async (audio: string): Promise<string> => {
  const outputAudio = `${publicFolder}/${new Date().getTime()}.ogg`;
  return new Promise((resolve, reject) => {
    exec(
      `${ffmpegPath.path} -i "${audio}" -c:a libopus -b:a 32k -ar 48000 -ac 1 "${outputAudio}" -y`,
      (error, _stdout, _stderr) => {
        if (error) {
          console.error("Erro no processamento de áudio PTT:", error);
          reject(error);
        } else {
          console.log("Áudio PTT processado com sucesso:", outputAudio);
          resolve(outputAudio);
        }
      }
    );
  });
};

const processAudioFile = async (audio: string): Promise<string> => {
  const outputAudio = `${publicFolder}/${new Date().getTime()}.m4a`;
  return new Promise((resolve, reject) => {
    exec(
      `${ffmpegPath.path} -i "${audio}" -c:a aac -b:a 128k -ar 44100 -ac 2 -f mp4 "${outputAudio}" -y`,
      (error, _stdout, _stderr) => {
        if (error) {
          console.error("Erro no processamento de arquivo de áudio:", error);
          reject(error);
        } else {
          console.log("Arquivo de áudio processado com sucesso:", outputAudio);
          resolve(outputAudio);
        }
      }
    );
  });
};

const nameFileDiscovery = (pathMedia: string) => path.basename(pathMedia);

const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

export const typeSimulation = async (ticket: Ticket, presence: WAPresence) => {

  // Canal do hub não tem presença "digitando" na API. Sem esta saída, o
  // GetTicketWbot abaixo estouraria e derrubaria o nó do fluxo antes do envio.
  const presenceConnection = await Whatsapp.findByPk(ticket.whatsappId, {
    attributes: ["id", "provider"]
  });
  if (presenceConnection?.provider === "zernio") return;

  const wbot = await GetTicketWbot(ticket);

  let contact = await Contact.findOne({
    where: {
      id: ticket.contactId,
    }
  });

  await wbot.sendPresenceUpdate(presence, `${contact.number}@${ticket.isGroup ? "g.us" : "s.whatsapp.net"}`);
  await delay(5000);
  await wbot.sendPresenceUpdate('paused', `${contact.number}@${ticket.isGroup ? "g.us" : "s.whatsapp.net"}`);

}

// Função para detectar se é vídeo baseado na extensão
const isVideoFile = (filePath: string): boolean => {
  const videoExtensions = ['.mp4', '.avi', '.mov', '.wmv', '.flv', '.webm', '.mkv', '.m4v'];
  const ext = path.extname(filePath).toLowerCase();
  return videoExtensions.includes(ext);
}

const SendWhatsAppMediaFlow = async ({
  media,
  ticket,
  body,
  isFlow = false,
  isRecord = false
}: RequestFlow): Promise<WAMessage> => {
  try {
    // Canal do hub: o arquivo do fluxo já está na pasta pública do backend, e o
    // hub baixa pela URL. Roteado antes do GetTicketWbot, que não existe aqui.
    const hubConnection = await Whatsapp.findByPk(ticket.whatsappId);
    if (hubConnection?.provider === "zernio") {
      const backendUrl = String(process.env.BACKEND_URL || "").replace(/\/$/, "");
      if (!backendUrl) {
        throw new AppError("BACKEND_URL nao configurada para envio de midia.", 500);
      }
      const {
        SendZernioAttachmentService,
        INSTAGRAM_MEDIA_EXTENSIONS,
        INSTAGRAM_MEDIA_LIMITS
      } = await import("../ChannelHubService/SendZernioMessageService");

      // O Instagram tem lista fechada de formatos: áudio só .aac/.m4a/.wav/.mp4,
      // imagem só .png/.jpg. O construtor de fluxo guarda áudio em .mp3, que o
      // Instagram recusa. Áudio fora da lista é convertido para AAC (.m4a)
      // com o mesmo ffmpeg que já serve o WhatsApp; imagem fora da lista vira
      // erro claro em vez de uma recusa muda da API.
      let arquivo = media;
      const mimeHub = String(mime.lookup(media) || "");
      const tipoHub = mimeHub.split("/")[0];
      const categoria = ["image", "video", "audio"].includes(tipoHub) ? tipoHub : "file";
      if (hubConnection.channel === "instagram") {
        const ext = path.extname(arquivo).toLowerCase();
        const aceitos = INSTAGRAM_MEDIA_EXTENSIONS[categoria] || [];
        if (categoria === "audio" && !aceitos.includes(ext)) {
          arquivo = await processAudioFile(arquivo);
        } else if (!aceitos.includes(ext)) {
          throw new AppError(
            `O Instagram não aceita ${ext || "este formato"} como ${categoria}. Use: ${aceitos.join(", ")}.`,
            422
          );
        }
        const tamanho = fs.statSync(arquivo).size;
        const limite = INSTAGRAM_MEDIA_LIMITS[categoria];
        if (limite && tamanho > limite) {
          throw new AppError(
            `Arquivo excede o limite do Instagram para ${categoria}: ${Math.round(limite / 1024 / 1024)} MB.`,
            422
          );
        }
      }

      const relative = path.relative(publicFolder, arquivo).split(path.sep).join("/");
      const url = relative.startsWith("..")
        ? `${backendUrl}/public/company${ticket.companyId}/${path.basename(arquivo)}`
        : `${backendUrl}/public/${relative}`;

      const hubContact = await Contact.findByPk(ticket.contactId);
      const created: any = await SendZernioAttachmentService({
        ticket,
        contact: hubContact,
        connection: hubConnection,
        body,
        url,
        name: path.basename(arquivo)
      });
      return {
        key: {
          id: String(created?.wid || created?.id || `zernio-${Date.now()}`),
          fromMe: true,
          remoteJid: `zernio:${hubContact?.id}`
        },
        message: { conversation: body || "" }
      } as unknown as WAMessage;
    }

    const wbot = await GetTicketWbot(ticket);

    const mimetype = String(mime.lookup(media))
    const pathMedia = media

    let typeMessage = mimetype.split("/")[0];
    const mediaName = nameFileDiscovery(media)

    // Engine whatsmeow: sem socket Baileys — envia a mídia pelo provider HTTP.
    // GetTicketWbot retorna null; roteamos aqui antes de qualquer wbot.*.
    const connection = await Whatsapp.findByPk(ticket.whatsappId);
    const isWhatsMeow =
      connection?.provider === "whatsmeow" ||
      (connection as any)?.channel === "whatsapp_whatsmeow";
    if (isWhatsMeow && connection) {
      const provider = ProviderFactory.createProvider(
        connection,
        null,
        ticket.companyId
      ) as any;
      const contactWm = await Contact.findByPk(ticket.contactId);
      const jid = `${contactWm.number}@${ticket.isGroup ? "g.us" : "s.whatsapp.net"}`;

      let sentMessage: any;
      if (typeMessage === "audio") {
        const convert = isRecord
          ? await processAudio(pathMedia)
          : await processAudioFile(pathMedia);
        const base64 = fs.readFileSync(convert).toString("base64");
        sentMessage = await provider.sendMediaBase64(
          jid,
          base64,
          isRecord ? "audio/ogg; codecs=opus" : "audio/mp4",
          "",
          isRecord
        );
        fs.unlinkSync(convert);
      } else {
        sentMessage = await provider.sendMedia(jid, pathMedia, body || "");
      }

      await ticket.update({ lastMessage: mediaName });
      return sentMessage;
    }

    // CORREÇÃO: Se o mime-types detectou como 'application' mas o arquivo é vídeo, corrigir
    if (typeMessage === "application" && isVideoFile(media)) {
      typeMessage = "video";
      console.log("CORREÇÃO APLICADA: Arquivo detectado como vídeo baseado na extensão");
    }

    console.log("=== DEBUG FLOWBUILDER VIDEO ===");
    console.log("Media path:", media);
    console.log("MIME type original:", mimetype);
    console.log("Type message corrigido:", typeMessage);
    console.log("Media name:", mediaName);
    console.log("É arquivo de vídeo:", isVideoFile(media));
    console.log("================================");

    let options: AnyMessageContent;

    if (typeMessage === "video") {
      console.log("DETECTOU COMO VIDEO - OK!");
      options = {
        video: { url: pathMedia },
        caption: body,
        fileName: mediaName
        // gifPlayback: true
      };
    } else if (typeMessage === "audio") {
      console.log("DETECTOU COMO AUDIO");
      console.log('record', isRecord)
      if (isRecord) {
        const convert = await processAudio(pathMedia);
        options = {
          audio: fs.readFileSync(convert),
          mimetype: "audio/ogg; codecs=opus",
          ptt: true
        };
        // Limpar arquivo temporário após uso
        fs.unlinkSync(convert);
      } else {
        const convert = await processAudioFile(pathMedia);
        options = {
          audio: fs.readFileSync(convert),
          mimetype: "audio/mp4", // Para arquivos M4A
          ptt: false
        };
        // Limpar arquivo temporário após uso
        fs.unlinkSync(convert);
      }
    } else if (typeMessage === "document" || typeMessage === "text") {
      console.log("DETECTOU COMO DOCUMENT/TEXT");
      options = {
        document: { url: pathMedia },
        caption: body,
        fileName: mediaName,
        mimetype: mimetype
      };
    } else if (typeMessage === "application") {
      console.log("DETECTOU COMO APPLICATION");
      options = {
        document: { url: pathMedia },
        caption: body,
        fileName: mediaName,
        mimetype: mimetype
      };
    } else {
      console.log("DETECTOU COMO IMAGEM");
      options = {
        image: { url: pathMedia },
        caption: body
      };
    }

    let contact = await Contact.findOne({
      where: {
        id: ticket.contactId,
      }
    });

    console.log("Enviando com opções:", Object.keys(options));

    const sentMessage = await wbot.sendMessage(
      `${contact.number}@${ticket.isGroup ? "g.us" : "s.whatsapp.net"}`,
      {
        ...options
      }
    );

    await ticket.update({ lastMessage: mediaName });

    return sentMessage;
  } catch (err) {
    Sentry.captureException(err);
    console.log(err);
    throw new AppError("ERR_SENDING_WAPP_MSG");
  }
};

export default SendWhatsAppMediaFlow;