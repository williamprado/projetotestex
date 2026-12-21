import { WAMessage, delay } from "@whiskeysockets/baileys";
import * as Sentry from "@sentry/node";
import AppError from "../../errors/AppError";
import GetTicketWbot from "../../helpers/GetTicketWbot";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import Contact from "../../models/Contact";
import Whatsapp from "../../models/Whatsapp";
import { isNil } from "lodash";

import formatBody from "../../helpers/Mustache";
import {
  sanitizeRemoteJid,
  stripCompanionDeviceSuffix,
  isLidNumber
} from "../../helpers/normalizeContactNumber";
import { ProviderFactory } from "../whatsapp/providers/ProviderFactory";
import logger from "../../utils/logger";
import EnsureWhatsAppContactNameService from "../ContactServices/EnsureWhatsAppContactNameService";

const isTrustedDirectRemoteJid = (remoteJid?: string | null): boolean =>
  Boolean(
    remoteJid &&
      remoteJid.includes("@") &&
      remoteJid.endsWith("@s.whatsapp.net") &&
      !remoteJid.includes("@lid") &&
      // Defesa: JID "fake" <dígitos-do-LID>@s.whatsapp.net (persistido por
      // saneamentos antigos) faz o engine wacalls/whatsmeow perder o envio.
      !isLidNumber(remoteJid.split("@")[0])
  );

interface Request {
  body: string;
  ticket: Ticket;
  quotedMsg?: Message;
  msdelay?: number;
  vCard?: Contact;
  isForwarded?: boolean;
}

const SendWhatsAppMessage = async ({
  body,
  ticket,
  quotedMsg,
  msdelay,
  vCard,
  isForwarded = false
}: Request): Promise<WAMessage> => {
  let options = {};

  // Canal do hub (Instagram, Facebook, WhatsApp oficial): não existe socket
  // Baileys nem sessão whatsmeow, e GetTicketWbot estouraria antes de qualquer
  // envio. A mensagem sai pela API do hub, na conversa que o ticket já tem.
  // Tratado AQUI, e não em cada chamador, porque o construtor de fluxo, a
  // mensagem de transferência e o encerramento automático passam todos por
  // este serviço: sem isto, um fluxo disparado por mensagem do Instagram
  // quebrava no primeiro nó de pergunta.
  const hubConnection = await Whatsapp.findByPk(ticket.whatsappId);
  if (hubConnection?.provider === "zernio") {
    const hubContact = await Contact.findByPk(ticket.contactId);
    const texto = formatBody(body || "", ticket);
    if (!texto.trim()) return {} as WAMessage;

    const { SendZernioTextMessageService } = await import(
      "../ChannelHubService/SendZernioMessageService"
    );
    const created: any = await SendZernioTextMessageService({
      body: texto,
      ticket,
      contact: hubContact,
      connection: hubConnection
    });

    // O hub já persistiu a mensagem. O retorno imita a chave da Baileys com o
    // MESMO wid, para quem ainda passar isto no verifyMessage encontrar o
    // registro existente em vez de duplicá-lo.
    return {
      key: {
        id: String(created?.wid || created?.id || `zernio-${Date.now()}`),
        fromMe: true,
        remoteJid: `zernio:${hubContact?.id}`
      },
      message: { conversation: texto }
    } as unknown as WAMessage;
  }

  const whatsapp = hubConnection;
  const isHttpWhatsApp =
    whatsapp?.provider === "whatsmeow" ||
    whatsapp?.provider === "wacalls" ||
    (whatsapp as any)?.channel === "whatsapp_whatsmeow" ||
    (whatsapp as any)?.channel === "whatsapp_wacalls";
  const wbot = isHttpWhatsApp ? null : await GetTicketWbot(ticket);
  const provider = ProviderFactory.createProvider(whatsapp, wbot, ticket.companyId);
  const contactNumber = await Contact.findByPk(ticket.contactId);

  await EnsureWhatsAppContactNameService({
    contact: contactNumber,
    whatsappId: whatsapp?.id || ticket.whatsappId,
    wbot
  });

  let number: string;

  const storedRemoteJid = stripCompanionDeviceSuffix(contactNumber.remoteJid);

  if (ticket.isGroup && storedRemoteJid && storedRemoteJid.includes("@")) {
    number =
      sanitizeRemoteJid(storedRemoteJid, contactNumber.number, true) ||
      storedRemoteJid;
  } else if (storedRemoteJid.endsWith("@lid")) {
    // LID é o chatId canônico no engine whatsmeow/wacalls (whatsmeow_lid_map).
    // Sanitizar aqui remontaria um PN falso (ex.: +258...) e o envio se perde
    // silenciosamente (contacts/check => exists:false).
    number = storedRemoteJid;
  } else if (isTrustedDirectRemoteJid(storedRemoteJid)) {
    number = storedRemoteJid;
  } else if (storedRemoteJid && storedRemoteJid.includes("@")) {
    number =
      sanitizeRemoteJid(storedRemoteJid, contactNumber.number, ticket.isGroup) ||
      storedRemoteJid;
  } else {
    number = `${contactNumber.number}@${
      ticket.isGroup ? "g.us" : "s.whatsapp.net"
    }`;
  }

  logger.info({
    companyId: ticket.companyId,
    ticketId: ticket.id,
    whatsappId: ticket.whatsappId,
    contactId: contactNumber?.id,
    contactNumber: contactNumber?.number,
    contactRemoteJid: contactNumber?.remoteJid,
    resolvedJid: number
  }, "[SendWhatsAppMessage] resolved whatsapp jid");

  if (quotedMsg) {
    const chatMessages = await Message.findOne({
      where: {
        id: quotedMsg.id
      }
    });

    if (chatMessages) {
      const msgFound = JSON.parse(chatMessages.dataJson);

      if (msgFound.message.extendedTextMessage !== undefined) {
        options = {
          quoted: {
            key: msgFound.key,
            message: {
              extendedTextMessage: msgFound.message.extendedTextMessage
            }
          }
        };
      } else {
        options = {
          quoted: {
            key: msgFound.key,
            message: {
              conversation: msgFound.message.conversation
            }
          }
        };
      }
    }
  }

  if (!isNil(vCard)) {
    const formattedName = String(vCard?.name || "").trim();
    const numberContact = String(vCard?.number || "").replace(/\D/g, "");

    if (!formattedName || !numberContact) {
      logger.error({ vCard }, "[SendWhatsAppMessage] invalid vCard payload");
      throw new AppError("ERR_SENDING_WAPP_MSG");
    }

    const firstName = formattedName.split(" ")[0];
    const lastName = String(formattedName).replace(firstName, "").trim();

    const vcard =
      `BEGIN:VCARD\n` +
      `VERSION:3.0\n` +
      `N:${lastName};${firstName};;;\n` +
      `FN:${formattedName}\n` +
      `TEL;type=CELL;waid=${numberContact}:+${numberContact}\n` +
      `END:VCARD`;

    try {
      await delay(msdelay);
      const sentMessage = await provider.sendMessage(number, {
        contacts: {
          displayName: formattedName,
          contacts: [{ vcard }]
        }
      });
      await ticket.update({
        lastMessage: `Contato: ${formattedName}`,
        imported: null
      });
      logger.info({
        companyId: ticket.companyId,
        ticketId: ticket.id,
        whatsappId: ticket.whatsappId,
        contactId: contactNumber?.id,
        resolvedJid: number,
        wid: sentMessage?.key?.id,
        initialAck: sentMessage?.status,
        initialStatus: sentMessage?.status
      }, "[SendWhatsAppMessage] vCard provider response");
      return sentMessage;
    } catch (err) {
      Sentry.captureException(err);
      logger.error({
        companyId: ticket.companyId,
        ticketId: ticket.id,
        whatsappId: ticket.whatsappId,
        contactId: contactNumber?.id,
        resolvedJid: number,
        error: err?.message
      }, "[SendWhatsAppMessage] vCard send error");
      throw new AppError("ERR_SENDING_WAPP_MSG");
    }
  }

  if (body === "" || body === undefined || formatBody(body, ticket) === "") {
    return {} as WAMessage;
  }

  try {
    await delay(msdelay);
    const sentMessage = await provider.sendMessage(
      number,
      {
        text: formatBody(body, ticket),
        contextInfo: {
          forwardingScore: isForwarded ? 2 : 0,
          isForwarded: isForwarded ? true : false
        },
        ...options
      }
    );
    await ticket.update({
      lastMessage: formatBody(body, ticket),
      imported: null
    });
    logger.info({
      companyId: ticket.companyId,
      ticketId: ticket.id,
      whatsappId: ticket.whatsappId,
      contactId: contactNumber?.id,
      contactNumber: contactNumber?.number,
      contactRemoteJid: contactNumber?.remoteJid,
      resolvedJid: number,
      wid: sentMessage?.key?.id,
      initialAck: sentMessage?.status,
      initialStatus: sentMessage?.status
    }, "[SendWhatsAppMessage] text provider response");
    return sentMessage;
  } catch (err) {
    logger.error({
      companyId: ticket.companyId,
      ticketId: ticket.id,
      whatsappId: ticket.whatsappId,
      contactId: contactNumber?.id,
      contactNumber: contactNumber?.number,
      contactRemoteJid: contactNumber?.remoteJid,
      resolvedJid: number,
      error: err?.message
    }, "[SendWhatsAppMessage] provider send error");
    Sentry.captureException(err);
    throw new AppError("ERR_SENDING_WAPP_MSG");
  }
};

export default SendWhatsAppMessage;
