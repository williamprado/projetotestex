import axios from "axios";
import { getAccountHubSetting } from "./ZernioService";
import { Op } from "sequelize";
import path from "path";
import fs from "fs";
import AppError from "../../errors/AppError";
import Contact from "../../models/Contact";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import CreateMessageService from "../MessageServices/CreateMessageService";

const ZERNIO_BASE_URL =
  process.env.ZERNIO_BASE_URL || "https://zernio.com/api/v1";

export const INSTAGRAM_MEDIA_LIMITS: Record<string, number> = {
  image: 8 * 1024 * 1024,
  video: 25 * 1024 * 1024,
  audio: 25 * 1024 * 1024,
  file: 25 * 1024 * 1024
};

export const INSTAGRAM_MEDIA_EXTENSIONS: Record<string, string[]> = {
  image: [".png", ".jpg", ".jpeg"],
  video: [".mp4", ".ogg", ".avi", ".mov", ".webm"],
  audio: [".aac", ".m4a", ".wav", ".mp4"],
  file: [".pdf"]
};

const validateInstagramMedia = ({
  media,
  type
}: {
  media: Express.Multer.File;
  type: "image" | "video" | "audio" | "file";
}) => {
  const extension = path.extname(media.originalname || media.filename).toLowerCase();
  const allowedExtensions = INSTAGRAM_MEDIA_EXTENSIONS[type] || [];
  const maxSize = INSTAGRAM_MEDIA_LIMITS[type];

  if (!allowedExtensions.includes(extension)) {
    throw new AppError(
      `[Zernio] Formato ${extension || "desconhecido"} nao suportado para Instagram. ` +
        `Use: ${allowedExtensions.join(", ")}.`,
      422
    );
  }

  if (media.size > maxSize) {
    throw new AppError(
      `[Zernio] Arquivo excede o limite do Instagram para ${type}: ` +
        `${Math.round(maxSize / 1024 / 1024)} MB.`,
      422
    );
  }
};

const getConversationId = async (ticketId: number): Promise<string> => {
  const latest = await Message.findOne({
    where: { ticketId, threadId: { [Op.not]: null } },
    order: [["createdAt", "DESC"]]
  });

  if (!latest?.threadId) {
    throw new AppError("Conversa Zernio nao identificada.", 400);
  }

  return latest.threadId;
};

// Contexto do comentário que originou o atendimento. Um comentário ainda não
// tem conversa aberta: a primeira resposta sai como direct privado para quem
// comentou, e é justamente ela que abre a conversa. Da segunda em diante o
// envio volta ao caminho normal, pela thread.
const getPendingCommentContext = async (
  ticketId: number
): Promise<{ commentId: string; platformPostId: string; accountId: string } | null> => {
  const message = await Message.findOne({
    where: { ticketId, fromMe: false },
    order: [["createdAt", "DESC"]]
  });

  if (!message?.dataJson) return null;

  try {
    const parsed = JSON.parse(message.dataJson);
    const context = parsed?.zernioComment;
    if (context?.commentId && context?.platformPostId) {
      return {
        commentId: String(context.commentId),
        platformPostId: String(context.platformPostId),
        accountId: String(context.accountId || "")
      };
    }
  } catch (_err) {
    // dataJson de outra origem — segue sem contexto de comentário
  }

  return null;
};

const sendZernio = async ({
  ticket,
  contact,
  connection,
  body,
  attachment
}: {
  ticket: Ticket;
  contact: Contact;
  connection: Whatsapp;
  body: string;
  attachment?: {
    url: string;
    type: "image" | "video" | "audio" | "file";
    name?: string;
    size?: number;
  };
}) => {
  const accountId = connection.zernioAccountId;
  if (!accountId) {
    throw new AppError("Conta Zernio nao identificada.", 400);
  }

  const setting = await getAccountHubSetting(connection.companyId, accountId);

  if (connection.channel === "tiktok") {
    if (body.length > 6000) throw new AppError("TikTok aceita texto com até 6.000 caracteres.", 422);
    if (attachment) {
      const extension = path.extname(attachment.name || new URL(attachment.url).pathname).toLowerCase();
      if (attachment.type !== "image" || ![".jpg", ".jpeg", ".png"].includes(extension) || (attachment.size !== undefined && attachment.size > 3 * 1024 * 1024)) {
        throw new AppError("TikTok aceita somente uma imagem JPG ou PNG de até 3 MB.", 422);
      }
      if (body.trim()) throw new AppError("No TikTok, envie texto e imagem em mensagens separadas.", 422);
    }
  }

  let conversationId: string;
  try {
    conversationId = await getConversationId(ticket.id);
  } catch (err) {
    // Sem conversa: só é aceitável quando o atendimento nasceu de um
    // comentário, cuja primeira resposta é o direct privado que abre a thread.
    const commentContext = await getPendingCommentContext(ticket.id);
    if (!commentContext) throw err;

    const { sendPrivateReplyToComment } = await import(
      "./ZernioCommentAutomationService"
    );
    if (attachment) throw new AppError("Respostas a comentários aceitam somente texto.", 422);
    const reply = connection.channel === "tiktok"
      ? await axios.post(`${ZERNIO_BASE_URL}/inbox/comments/${encodeURIComponent(commentContext.platformPostId)}`, {
          accountId, commentId: commentContext.commentId, message: body
        }, { headers: { Authorization: `Bearer ${setting.apiKey}` }, timeout: 30000 })
          .then(({ data }) => ({ messageId: data?.data?.commentId || data?.comment?.id || data?.data?.id || data?.id || null }))
          .catch(() => { throw new AppError("TikTok não aceitou a resposta pública ao comentário.", 502); })
      : await sendPrivateReplyToComment(setting, {
      accountId: commentContext.accountId || accountId,
      postId: commentContext.platformPostId,
      commentId: commentContext.commentId,
      message: body
    });

    const privateMessageId = reply.messageId || `zernio-${Date.now()}`;
    const created = await CreateMessageService({
      messageData: {
        wid: String(privateMessageId),
        externalMessageId: String(privateMessageId),
        ticketId: ticket.id,
        contactId: contact.id,
        body,
        fromMe: true,
        read: true,
        ack: 2,
        channel: connection.channel
      } as any,
      companyId: connection.companyId
    });

    await ticket.update({ lastMessage: body || "[Anexo]" });
    return created;
  }

  const payload: Record<string, string> = { accountId };

  if (body) payload.message = body;
  if (attachment) {
    payload.attachmentUrl = attachment.url;
    payload.attachmentType = attachment.type;
    if (attachment.name) payload.attachmentName = attachment.name;
  }

  try {
    const { data } = await axios.post(
      `${ZERNIO_BASE_URL}/inbox/conversations/${encodeURIComponent(conversationId)}/messages`,
      payload,
      {
        headers: {
          Authorization: `Bearer ${setting.apiKey}`,
          "Content-Type": "application/json"
        },
        timeout: 30000
      }
    );

    const messageId =
      data?.data?.messageId || data?.messageId || `zernio-${Date.now()}`;
    const newMessage = await CreateMessageService({
      messageData: {
        wid: String(messageId),
        externalMessageId: String(messageId),
        threadId: conversationId,
        ticketId: ticket.id,
        contactId: contact.id,
        body,
        fromMe: true,
        read: true,
        ack: 2,
        channel: connection.channel,
        mediaType: attachment?.type,
        mediaUrl: attachment?.url
      } as any,
      companyId: connection.companyId
    });

    await ticket.update({ lastMessage: body || "[Anexo]" });
    return newMessage;
  } catch (error: any) {
    const details = error?.response?.data?.error || error?.message;
    throw new AppError(`[Zernio] Falha ao enviar mensagem: ${details}`, 502);
  }
};

export const SendZernioTextMessageService = async ({
  body,
  ticket,
  contact,
  connection
}: {
  body: string;
  ticket: Ticket;
  contact: Contact;
  connection: Whatsapp;
}) => sendZernio({ body, ticket, contact, connection });

export const SendZernioMediaMessageService = async ({
  media,
  body,
  ticket,
  contact,
  connection
}: {
  media: Express.Multer.File;
  body: string;
  ticket: Ticket;
  contact: Contact;
  connection: Whatsapp;
}) => {
  const backendUrl = String(process.env.BACKEND_URL || "").replace(/\/$/, "");
  if (!backendUrl) {
    throw new AppError("BACKEND_URL nao configurada para envio de midia.", 500);
  }

  const type = media.mimetype.split("/")[0];
  const attachmentType = (
    ["image", "video", "audio"].includes(type) ? type : "file"
  ) as "image" | "video" | "audio" | "file";
  if (connection.channel === "instagram") {
    validateInstagramMedia({ media, type: attachmentType });
  }
  const url = `${backendUrl}/public/company${connection.companyId}/${media.filename}`;

  return sendZernio({
    body: body.replace(/\n/g, " "),
    ticket,
    contact,
    connection,
    attachment: {
      url,
      type: attachmentType,
      name: media.originalname,
      size: media.size
    }
  });
};

// Anexo já hospedado (URL pública) para um ticket do hub. É o que o construtor
// de fluxo usa quando manda mídia num atendimento do Instagram/Facebook: o
// arquivo do fluxo já está na pasta pública, e o hub baixa pela URL.
export const SendZernioAttachmentService = async ({
  ticket,
  contact,
  connection,
  body,
  url,
  name
}: {
  ticket: Ticket;
  contact: Contact;
  connection: Whatsapp;
  body?: string;
  url: string;
  name: string;
}) => {
  const extension = path.extname(name).toLowerCase();
  const type: "image" | "video" | "audio" | "file" = [
    ".png", ".jpg", ".jpeg", ".gif", ".webp"
  ].includes(extension)
    ? "image"
    : [".mp4", ".mov", ".webm", ".avi"].includes(extension)
    ? "video"
    : [".mp3", ".ogg", ".aac", ".m4a", ".wav"].includes(extension)
    ? "audio"
    : "file";

  return sendZernio({
    body: String(body || "").replace(/\n/g, " "),
    ticket,
    contact,
    connection,
    attachment: { url, type, name }
  });
};

// Envio disparado pelo construtor de fluxo (e por qualquer rotina que só tenha
// o número do contato em mãos, sem o ticket). O helper SendMessage recebe
// apenas conexão + número; aqui recuperamos o contato e a conversa aberta
// naquele canal para o hub saber em qual thread responder.
export const SendZernioFlowMessageService = async ({
  connection,
  number,
  body,
  mediaPath,
  mediaName
}: {
  connection: Whatsapp;
  number: string | number;
  body: string;
  mediaPath?: string;
  mediaName?: string;
}) => {
  const rawNumber = String(number || "").trim();
  if (!rawNumber) {
    throw new AppError("[Zernio] Destinatario nao informado.", 400);
  }

  const contact = await Contact.findOne({
    where: { number: rawNumber, companyId: connection.companyId }
  });
  if (!contact) {
    throw new AppError("[Zernio] Contato nao encontrado para este canal.", 404);
  }

  // A conversa mais recente do contato NESTE canal: um mesmo contato pode ter
  // atendimento no WhatsApp e no Instagram, e a resposta precisa sair pelo
  // canal em que o fluxo foi disparado.
  const ticket = await Ticket.findOne({
    where: {
      contactId: contact.id,
      companyId: connection.companyId,
      whatsappId: connection.id
    },
    order: [["updatedAt", "DESC"]]
  });
  if (!ticket) {
    throw new AppError("[Zernio] Conversa nao encontrada para este canal.", 404);
  }

  // Mídia do fluxo já está publicada na pasta pública do backend; o hub baixa
  // o arquivo pela URL, então não há upload novo a fazer.
  let attachment;
  if (mediaPath) {
    const backendUrl = String(process.env.BACKEND_URL || "").replace(/\/$/, "");
    if (!backendUrl) {
      throw new AppError("BACKEND_URL nao configurada para envio de midia.", 500);
    }
    const fileName = mediaName || path.basename(mediaPath);
    const extension = path.extname(fileName).toLowerCase();
    const type: "image" | "video" | "audio" | "file" = [
      ".png",
      ".jpg",
      ".jpeg",
      ".gif",
      ".webp"
    ].includes(extension)
      ? "image"
      : [".mp4", ".mov", ".webm", ".avi"].includes(extension)
      ? "video"
      : [".mp3", ".ogg", ".aac", ".m4a", ".wav"].includes(extension)
      ? "audio"
      : "file";

    attachment = {
      url: `${backendUrl}/public/company${connection.companyId}/${fileName}`,
      type,
      name: fileName,
      size: connection.channel === "tiktok" && fs.existsSync(mediaPath) ? fs.statSync(mediaPath).size : undefined
    };
  }

  return sendZernio({
    body: body || "",
    ticket,
    contact,
    connection,
    attachment
  });
};
