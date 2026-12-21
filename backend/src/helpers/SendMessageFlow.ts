import Whatsapp from "../models/Whatsapp";
import GetWhatsappWbot from "./GetWhatsappWbot";
import { ProviderFactory } from "../services/whatsapp/providers/ProviderFactory";

export type MessageData = {
  number: number | string;
  body: string;
  mediaPath?: string;
};

export const SendMessageFlow = async (
  whatsapp: Whatsapp,
  messageData: MessageData,
  isFlow: boolean = false,
  isRecord: boolean = false
): Promise<any> => {
  try {
    const body = `‎${messageData.body}`;

    // Engine whatsmeow: sem socket Baileys — envia pelo provider HTTP.
    const isWhatsMeow =
      whatsapp.provider === "whatsmeow" ||
      (whatsapp as any).channel === "whatsapp_whatsmeow";
    const isWacalls =
      whatsapp.provider === "wacalls" ||
      (whatsapp as any).channel === "whatsapp_wacalls";
    if (isWhatsMeow || isWacalls) {
      const provider = ProviderFactory.createProvider(
        whatsapp,
        null,
        whatsapp.companyId
      ) as any;
      return provider.sendMessage(String(messageData.number), { text: body });
    }

    const wbot = await GetWhatsappWbot(whatsapp);
    const chatId = `${messageData.number}@s.whatsapp.net`;
    return wbot.sendMessage(chatId, { text: body });
  } catch (err: any) {
    throw new Error(err);
  }
};
