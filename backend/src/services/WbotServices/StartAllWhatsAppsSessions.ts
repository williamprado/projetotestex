import ListWhatsAppsService from "../WhatsappService/ListWhatsAppsService";
import { StartWhatsAppSession } from "./StartWhatsAppSession";
import { StartWhaileysSession } from "./StartWhaileysSession";
import * as Sentry from "@sentry/node";

export const StartAllWhatsAppsSessions = async (
  companyId: number
): Promise<void> => {
  try {
    const whatsapps = await ListWhatsAppsService({ companyId });
    if (whatsapps.length > 0) {
      const promises = whatsapps.map(async (whatsapp) => {
        if (whatsapp.channel === "whatsapp" && !whatsapp.zernioAccountId && whatsapp.provider !== "zernio" && whatsapp.status !== "DISCONNECTED") {
          return StartWhatsAppSession(whatsapp, companyId);
        }
        if (whatsapp.channel === "whatsapp_whaileys" && whatsapp.status !== "DISCONNECTED") {
          return StartWhaileysSession(whatsapp, companyId);
        }
      });
      // Aguardar a resolução de todas as promessas
      await Promise.all(promises);
    }

    // fechar os tickets automaticamente
    // if (whatsapps.length > 0) {
    //   whatsapps.forEach(whatsapp => {
    //     const timeClosed = whatsapp.expiresTicket ? (((whatsapp.expiresTicket * 60) * 60) * 1000) : 500000;
    //     setInterval(() => {
    //       ClosedAllOpenTickets();
    //     }, timeClosed);
    //   });
    // }

  } catch (e) {
    Sentry.captureException(e);
  }
};
