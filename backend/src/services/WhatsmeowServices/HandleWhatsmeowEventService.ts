import path from "path";
import fs from "fs";
import ffmpeg from "fluent-ffmpeg";
import { extension as mimeExtension } from "mime-types";
import Whatsapp from "../../models/Whatsapp";
import Ticket from "../../models/Ticket";
import Message from "../../models/Message";
import GroupDirectory from "../../models/GroupDirectory";
import CreateOrUpdateContactService from "../ContactServices/CreateOrUpdateContactService";
import FindOrCreateTicketService from "../TicketServices/FindOrCreateTicketService";
import CreateMessageService from "../MessageServices/CreateMessageService";
import { dispatchFlowTrigger } from "../FlowBuilderService/FlowTriggerDispatchService";
import { getIO } from "../../libs/socket";
import logger from "../../utils/logger";
import { groupProtocolMessageKind, groupProtocolMessageText, groupProtocolMessageLabel, unwrapGroupProtocolMessage } from "../../helpers/groupProtocolMessage";

const LOG = "[WHATSMEOW_WEBHOOK]";

// Sessões do serviço Go seguem o padrão "wa-{connectionId}" (WhatsMeowProvider).
const resolveConnection = async (sessionId: string): Promise<Whatsapp | null> => {
  const match = /^wa-(\d+)$/.exec(String(sessionId || ""));
  if (!match) return null;
  const whatsapp = await Whatsapp.findByPk(Number(match[1]));
  if (!whatsapp) return null;
  const isWhatsmeow =
    whatsapp.provider === "whatsmeow" ||
    (whatsapp as any).channel === "whatsapp_whatsmeow";
  return isWhatsmeow ? whatsapp : null;
};

const jidToNumber = (jid: string): string =>
  String(jid || "").split("@")[0].split(":")[0].replace(/\D/g, "");

// LID = identidade de privacidade do WhatsApp (ex.: 178377092183416@lid) —
// os dígitos NÃO são um telefone. O número real vem em SenderAlt/RecipientAlt
// ou, em último caso, no mapeamento LID→PN da engine Go.
const isLidJid = (jid: string): boolean => String(jid || "").endsWith("@lid");

const resolveRealNumber = async (
  whatsapp: Whatsapp,
  info: any,
  fromMe: boolean
): Promise<string> => {
  const chatJid = String(info.Chat || "");
  const senderJid = String(info.Sender || "");
  const primary = fromMe ? chatJid : senderJid || chatJid;

  if (primary && !isLidJid(primary)) {
    return jidToNumber(primary);
  }

  // Par PN do JID @lid (whatsmeow >= modo de endereçamento alternativo)
  const alt = fromMe
    ? String(info.RecipientAlt || info.ChatAlt || "")
    : String(info.SenderAlt || "");
  if (alt && !isLidJid(alt)) {
    return jidToNumber(alt);
  }

  // Fallback: consulta o mapeamento LID→PN armazenado na engine Go
  try {
    const { ProviderFactory } = await import(
      "../whatsapp/providers/ProviderFactory"
    );
    const provider = ProviderFactory.createProvider(
      whatsapp,
      null,
      whatsapp.companyId
    ) as any;
    const pn = await provider.resolveLidToPhone(primary);
    if (pn) return String(pn).replace(/\D/g, "");
  } catch (err) {
    // segue para o descarte controlado abaixo
  }

  return "";
};

// Busca a foto de perfil na engine e atualiza o contato — best-effort e
// assíncrono: nunca atrasa nem derruba o pipeline de mensagens.
const updateContactAvatar = (
  whatsapp: Whatsapp,
  contact: any,
  number: string
): void => {
  if (contact?.profilePicUrl) return;
  (async () => {
    const { ProviderFactory } = await import(
      "../whatsapp/providers/ProviderFactory"
    );
    const provider = ProviderFactory.createProvider(
      whatsapp,
      null,
      whatsapp.companyId
    ) as any;
    const url = await provider.getProfilePicUrl(`${number}@s.whatsapp.net`);
    if (url) {
      await contact.update({ profilePicUrl: url });
      const io = getIO();
      io.of(String(whatsapp.companyId)).emit(
        `company-${whatsapp.companyId}-contact`,
        { action: "update", contact }
      );
    }
  })().catch(err =>
    logger.warn(
      `${LOG} avatar_fetch_failed companyId=${whatsapp.companyId} number=****${number.slice(-4)} reason=${err?.message || err}`
    )
  );
};

// Extrai o corpo de texto do waE2E.Message serializado pelo Go. Mídia ainda
// não tem download pelo canal Go (F2b) — persiste caption ou marcador.
const extractBody = (message: any): { body: string; mediaType: string } => {
  if (!message) return { body: "", mediaType: "conversation" };
  message = unwrapGroupProtocolMessage(message);

  if (message.conversation) {
    return { body: String(message.conversation), mediaType: "conversation" };
  }
  if (message.extendedTextMessage?.text) {
    return { body: String(message.extendedTextMessage.text), mediaType: "conversation" };
  }
  if (message.buttonsResponseMessage) {
    return {
      body:
        message.buttonsResponseMessage.selectedDisplayText ||
        message.buttonsResponseMessage.selectedButtonID ||
        message.buttonsResponseMessage.selectedButtonId ||
        "",
      mediaType: "conversation"
    };
  }
  if (message.listResponseMessage) {
    return {
      body:
        message.listResponseMessage.title ||
        message.listResponseMessage.singleSelectReply?.selectedRowID ||
        "",
      mediaType: "conversation"
    };
  }
  if (message.interactiveResponseMessage?.nativeFlowResponseMessage) {
    try {
      const params = JSON.parse(
        message.interactiveResponseMessage.nativeFlowResponseMessage.paramsJSON ||
          message.interactiveResponseMessage.nativeFlowResponseMessage.paramsJson ||
          "{}"
      );
      return {
        body: params.display_text || params.id || "",
        mediaType: "conversation"
      };
    } catch {
      return { body: "", mediaType: "conversation" };
    }
  }

  const mediaMap: Array<[string, string, string]> = [
    ["imageMessage", "image", "📷 Imagem"],
    ["videoMessage", "video", "🎬 Vídeo"],
    ["audioMessage", "audio", "🎤 Áudio"],
    ["documentMessage", "document", "📄 Documento"],
    ["stickerMessage", "sticker", "Sticker"]
  ];
  for (const [key, mediaType, label] of mediaMap) {
    if (message[key]) {
      return {
        body: message[key].caption || label,
        mediaType
      };
    }
  }

  const kind = groupProtocolMessageKind(message);
  return kind ? { body: groupProtocolMessageLabel(kind), mediaType: kind }
    : { body: "", mediaType: "conversation" };
};

// Salva a mídia baixada pela engine (base64 no webhook) na pasta pública da
// empresa, espelhando as convenções do listener Baileys: arquivo em
// public/company{id}, nome `{base}_{timestamp}.{ext}`, áudio ogg/mpeg ganha
// cópia .mp3 para o player do painel. Retorna o filename (= Message.mediaUrl)
// ou null em falha — a mensagem segue sem mídia.
const saveWebhookMedia = async (
  companyId: number,
  media: any
): Promise<string | null> => {
  try {
    const buffer = Buffer.from(String(media?.base64 || ""), "base64");
    if (!buffer.length) return null;

    let ext = "";
    const originalName = path.basename(String(media?.filename || "").replace(/\\/g, "/")).replace(/[^a-zA-Z0-9_.-]/g, "_").slice(0, 160);
    if (originalName.includes(".")) {
      ext = originalName.split(".").pop() as string;
    }
    if (!ext) {
      ext = (mimeExtension(String(media?.mimetype || "")) || "bin") as string;
    }

    const baseName = originalName
      ? `${originalName
          .split(".")
          .slice(0, -1)
          .join(".")
          .replace(/\s/g, "_")
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "")
          .trim()}_${Date.now()}.${ext}`
      : `${Date.now()}.${ext}`;

    const folder = path.resolve(
      __dirname,
      "..",
      "..",
      "..",
      "public",
      `company${companyId}`
    );
    if (!fs.existsSync(folder)) {
      fs.mkdirSync(folder, { recursive: true });
      fs.chmodSync(folder, 0o777);
    }
    fs.writeFileSync(path.join(folder, baseName), buffer);

    if (
      String(media?.mimetype || "").includes("audio") &&
      (baseName.endsWith(".ogg") || baseName.endsWith(".mpeg"))
    ) {
      const inputFile = path.join(folder, baseName);
      const outputFile = inputFile.replace(/\.(ogg|mpeg)$/, ".mp3");
      await new Promise<void>((resolve, reject) => {
        ffmpeg(inputFile)
          .toFormat("mp3")
          .save(outputFile)
          .on("end", () => resolve())
          .on("error", (err: any) => reject(err));
      }).catch(err =>
        logger.warn(
          `${LOG} audio_mp3_convert_failed companyId=${companyId} file=${baseName} reason=${err?.message || err}`
        )
      );
    }

    return baseName;
  } catch (err: any) {
    logger.warn(
      `${LOG} media_save_failed companyId=${companyId} reason=${err?.message || err}`
    );
    return null;
  }
};

const handleConnectionEvent = async (
  whatsapp: Whatsapp,
  event: string,
  data: any
): Promise<void> => {
  const statusMap: Record<string, string> = {
    connected: "CONNECTED",
    pair_success: "CONNECTED",
    disconnected: "DISCONNECTED",
    logged_out: "DISCONNECTED"
  };
  const status = statusMap[event];
  if (!status) return;

  await whatsapp.update({
    status,
    qrcode: "",
    ...(event === "pair_success" && data?.jid
      ? { number: jidToNumber(data.jid) }
      : {})
  });

  const io = getIO();
  io.of(String(whatsapp.companyId)).emit(
    `company-${whatsapp.companyId}-whatsappSession`,
    { action: "update", session: whatsapp }
  );

  logger.info(
    `${LOG} connection_event companyId=${whatsapp.companyId} whatsappId=${whatsapp.id} event=${event} status=${status}`
  );
};

const handleGroupMessageEvent = async (whatsapp: Whatsapp, data: any): Promise<void> => {
  const info = data?.Info || {};
  const groupJid = String(info.Chat || "");
  if (whatsapp.allowGroup === false || !/^\d+(?:-\d+)?@g\.us$/.test(groupJid) || !info.ID) return;
  const companyId = whatsapp.companyId;
  const fromMe = info.IsFromMe === true;
  const wid = `whatsmeow:${whatsapp.id}:${String(info.ID)}`;
  if (await Message.findOne({ where: { companyId, wid } })) return;
  if (fromMe && await Message.findOne({ where: { companyId, wid: String(info.ID), fromMe: true },
    include: [{ model: Ticket, as: "ticket", required: true, where: { companyId, whatsappId: whatsapp.id } }] })) return;
  let { body, mediaType } = extractBody(data?.Message);
  const kind = groupProtocolMessageKind(data?.Message);
  let mediaUrl: string | undefined;
  if (data?.Media?.base64) {
    const saved = await saveWebhookMedia(companyId, data.Media);
    if (saved) {
      mediaUrl = saved;
      mediaType = String(data.Media.mimetype || "").split("/")[0] || mediaType;
      if (!body) body = data.Media.filename || saved;
    }
  }
  if (!body) return;
  const directory = await GroupDirectory.findOne({ where: { companyId, whatsappId: whatsapp.id, groupJid } });
  const groupContact = await CreateOrUpdateContactService({ name: directory?.subject || groupJid,
    number: groupJid.split("@")[0], isGroup: true, companyId, whatsappId: whatsapp.id,
    remoteJid: groupJid, channel: "whatsapp" });
  // For outgoing group messages, Chat is the group rather than a real phone.
  // Sender is the participant identity for both directions; never parse a LID.
  const number = await resolveRealNumber(whatsapp, { ...info, Chat: "" }, false);
  const participant = String(info.Sender || "");
  const contact = !fromMe && /^[1-9]\d{9,14}$/.test(number)
    ? await CreateOrUpdateContactService({ name: info.PushName || number, number,
        isGroup: false, companyId, whatsappId: whatsapp.id, channel: "whatsapp",
        remoteJid: `${number}@s.whatsapp.net`, ...(isLidJid(participant) ? { lid: participant } : {}) })
    : groupContact;
  const ticket = await FindOrCreateTicketService(contact, whatsapp as any,
    fromMe ? 0 : 1, companyId, null, null, groupContact);
  await CreateMessageService({ companyId, messageData: { wid, ticketId: ticket.id,
    contactId: fromMe ? undefined : contact.id, body, fromMe, read: fromMe,
    ack: fromMe ? 2 : 0, mediaType, mediaUrl, remoteJid: groupJid, participant,
    dataJson: JSON.stringify({ groupBotType: kind, groupBotText: groupProtocolMessageText(data?.Message) }),
    timestamp: info.Timestamp ? Math.floor(new Date(info.Timestamp).getTime() / 1000) : undefined } as any });
  await ticket.update({ lastMessage: body });
};

const handleMessageEvent = async (whatsapp: Whatsapp, data: any): Promise<void> => {
  const info = data?.Info || {};
  const wid = String(info.ID || "");
  const chatJid = String(info.Chat || "");
  const senderJid = String(info.Sender || "");
  const fromMe = Boolean(info.IsFromMe);
  const isGroup = chatJid.endsWith("@g.us") || Boolean(info.IsGroup);
  const pushName = String(info.PushName || "");
  const companyId = whatsapp.companyId;

  if (isGroup) {
    await handleGroupMessageEvent(whatsapp, data);
    return;
  }

  const number = await resolveRealNumber(whatsapp, info, fromMe);
  if (!number || !wid) {
    // Sem número real (LID não resolvido): descarta em vez de criar contato
    // "temp-<lid>" — esse contato não recebe envio e polui a base.
    logger.warn(
      `${LOG} message_skipped_invalid companyId=${companyId} whatsappId=${whatsapp.id} wid=${wid || "none"} sender=${senderJid} reason=${!wid ? "missing_wid" : "unresolved_lid"}`
    );
    return;
  }

  let { body, mediaType } = extractBody(data?.Message);

  // Mídia baixada pela engine (F2b): salva o arquivo e alinha mediaType às
  // convenções da Baileys (prefixo do mimetype: image/audio/video/application).
  let mediaUrl: string | undefined;
  const incomingMedia = data?.Media;
  if (incomingMedia?.base64) {
    const savedName = await saveWebhookMedia(companyId, incomingMedia);
    if (savedName) {
      mediaUrl = savedName;
      mediaType = String(incomingMedia.mimetype || "").split("/")[0] || mediaType;
      if (!body) body = incomingMedia.filename || savedName;
    }
  }

  if (!body) {
    logger.info(
      `${LOG} message_skipped_empty companyId=${companyId} whatsappId=${whatsapp.id} wid=${wid}`
    );
    return;
  }

  const contact = await CreateOrUpdateContactService({
    name: pushName || number,
    number,
    isGroup: false,
    companyId,
    whatsappId: whatsapp.id,
    remoteJid: `${number}@s.whatsapp.net`,
    channel: "whatsapp"
  });

  updateContactAvatar(whatsapp, contact, number);

  const ticket = await FindOrCreateTicketService(
    contact,
    whatsapp as any,
    fromMe ? 0 : 1,
    companyId
  );

  await CreateMessageService({
    messageData: {
      wid,
      ticketId: ticket.id,
      contactId: fromMe ? undefined : contact.id,
      body,
      fromMe,
      mediaType,
      dataJson: JSON.stringify({ groupBotType: groupProtocolMessageKind(data?.Message), groupBotText: groupProtocolMessageText(data?.Message) }),
      mediaUrl,
      read: fromMe,
      ack: fromMe ? 2 : 0,
      remoteJid: `${number}@s.whatsapp.net`,
      timestamp: info.Timestamp
        ? Math.floor(new Date(info.Timestamp).getTime() / 1000)
        : undefined
    } as any,
    companyId
  });

  await ticket.update({ lastMessage: body });

  logger.info(
    `${LOG} message_persisted companyId=${companyId} whatsappId=${whatsapp.id} ticketId=${ticket.id} fromMe=${fromMe} mediaType=${mediaType}`
  );

  // Espelha o global check da Baileys: gatilhos do FlowBuilder para inbound.
  if (!fromMe) {
    const freshTicket = await Ticket.findByPk(ticket.id);
    if (!freshTicket?.userId && !freshTicket?.flowWebhook) {
      dispatchFlowTrigger("message_received", companyId, {
        ticketId: ticket.id,
        contactNumber: contact.number,
        contactName: contact.name,
        whatsappId: whatsapp.id,
        message: body
      }).catch(err =>
        logger.warn(
          `${LOG} trigger_dispatch_failed companyId=${companyId} ticketId=${ticket.id} reason=${err?.message || err}`
        )
      );
    }
  }
};

interface WhatsmeowEvent {
  session: string;
  event: string;
  data: any;
}

const HandleWhatsmeowEventService = async ({
  session,
  event,
  data
}: WhatsmeowEvent): Promise<{ handled: boolean; reason?: string }> => {
  const whatsapp = await resolveConnection(session);
  if (!whatsapp) {
    logger.warn(`${LOG} session_not_found session=${session} event=${event}`);
    return { handled: false, reason: "session_not_found" };
  }

  switch (event) {
    case "connected":
    case "pair_success":
    case "disconnected":
    case "logged_out":
      await handleConnectionEvent(whatsapp, event, data);
      return { handled: true };
    case "group_participants": {
      if (data?.action !== "add" || !data?.id || !Array.isArray(data.participants))
        return { handled: false, reason: "invalid_participant_event" };
      const { handleGroupParticipantJoin } = await import("../GroupManagementServices/GroupBotParticipantService");
      for (const participantJid of data.participants.slice(0, 1000)) {
        await handleGroupParticipantJoin({ companyId: whatsapp.companyId,
          whatsappId: whatsapp.id, groupJid: String(data.chat || ""),
          participantJid: String(participantJid || ""), eventId: String(data.id) });
      }
      return { handled: true };
    }
    case "message":
      await handleMessageEvent(whatsapp, data);
      return { handled: true };
    case "interactive_response":
    case "receipt":
      // interactive_response já chega também como "message"; receipt (ack)
      // entra na F2b.
      return { handled: true, reason: "noop" };
    default:
      logger.info(`${LOG} event_ignored session=${session} event=${event}`);
      return { handled: false, reason: "unknown_event" };
  }
};

export default HandleWhatsmeowEventService;
