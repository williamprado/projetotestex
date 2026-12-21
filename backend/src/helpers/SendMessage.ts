import Whatsapp from "../models/Whatsapp";
import GetWhatsappWbot from "./GetWhatsappWbot";
import fs from "fs";
import formatBody from "./Mustache";

import { getMessageOptions } from "../services/WbotServices/SendWhatsAppMedia";
import { ProviderFactory } from "../services/whatsapp/providers/ProviderFactory";

export type MessageData = {
  number: number | string;
  body: string;
  mediaPath?: string;
  companyId?: number;
  mediaName?: string;
};

// Engine whatsmeow: a sessão vive no serviço Go — sem socket Baileys em
// memória. Envia pelo provider HTTP (mesma lógica de disparo/agendamento da
// Baileys, só troca o transporte).
const sendViaWhatsMeow = async (
  whatsapp: Whatsapp,
  messageData: MessageData,
  isGroup: boolean
): Promise<any> => {
  const provider = ProviderFactory.createProvider(
    whatsapp,
    null,
    whatsapp.companyId
  ) as any;
  const number = String(messageData.number);
  const jid = isGroup ? `${number}@g.us` : number;
  const caption = formatBody(`${messageData.body}`);

  if (messageData.mediaPath) {
    if (isGroup) {
      return provider.sendGroupMedia(jid, messageData.mediaPath, caption);
    }
    return provider.sendMedia(number, messageData.mediaPath, caption);
  }

  if (isGroup) {
    return provider.sendGroupMessage(jid, { text: caption });
  }
  return provider.sendMessage(number, { text: caption });
};

// Canal do hub (Instagram, Facebook, WhatsApp oficial): não existe socket
// Baileys nem sessão whatsmeow — a mensagem sai pela API do hub, na conversa
// que o contato já tem naquele canal. Tratado aqui, e não em cada nó do
// construtor de fluxo, para que TODO envio que já passa por SendMessage
// (fluxos, disparos, rotinas) funcione nos canais sociais sem alteração.
const sendViaHub = async (
  whatsapp: Whatsapp,
  messageData: MessageData
): Promise<any> => {
  const { SendZernioFlowMessageService } = await import(
    "../services/ChannelHubService/SendZernioMessageService"
  );

  return SendZernioFlowMessageService({
    connection: whatsapp,
    number: messageData.number,
    body: formatBody(`${messageData.body || ""}`),
    mediaPath: messageData.mediaPath,
    mediaName: messageData.mediaName
  });
};

export const SendMessage = async (
  whatsapp: Whatsapp,
  messageData: MessageData,
  isGroup: boolean = false

): Promise<any> => {
  try {
    const isHub =
      whatsapp.provider === "zernio" ||
      Boolean((whatsapp as any).zernioAccountId);
    if (isHub) {
      return await sendViaHub(whatsapp, messageData);
    }

    const isWhatsMeow =
      whatsapp.provider === "whatsmeow" ||
      (whatsapp as any).channel === "whatsapp_whatsmeow";
    const isWacalls =
      whatsapp.provider === "wacalls" ||
      (whatsapp as any).channel === "whatsapp_wacalls";
    if (isWhatsMeow || isWacalls) {
      return await sendViaWhatsMeow(whatsapp, messageData, isGroup);
    }

    const wbot = await GetWhatsappWbot(whatsapp);
    const chatId = `${messageData.number}@${!!isGroup ? 'g.us' : 's.whatsapp.net'}`;
    const companyId = messageData?.companyId ? messageData.companyId.toString(): null;

    let message;

    if (messageData.mediaPath) {
      const options = await getMessageOptions(
        messageData.mediaName,
        messageData.mediaPath,
        companyId,
        messageData.body,
      );
      if (options) {
        const body = fs.readFileSync(messageData.mediaPath);
        message = await wbot.sendMessage(chatId, {
          ...options
        });
      }
    } else {
      const body = formatBody(`${messageData.body}`);
      message = await wbot.sendMessage(chatId, { text: body });
    }

    return message;
  } catch (err: any) {
    throw new Error(err);
  }
};
