import { initWASocket } from "../../libs/wbot";
import Whatsapp from "../../models/Whatsapp";
import { wbotMessageListener } from "./wbotMessageListener";
import { getIO } from "../../libs/socket";
import wbotMonitor from "./wbotMonitor";
import logger from "../../utils/logger";
import * as Sentry from "@sentry/node";
import { getWbot } from "../../libs/wbot";
import { scheduleSessionReconnect } from "../../libs/wbotReconnectManager";

// Legacy Wavoip bootstrap removed from active sessions. Historical columns remain in the database.

export const StartWhatsAppSession = async (
  whatsapp: Whatsapp,
  companyId: number
): Promise<void> => {
  // Engine whatsmeow: sessão vive no serviço Go. O backend só dispara o start;
  // status/QR chegam pelo webhook (/webhook/whatsmeow) e pelo proxy de QR.
  // Aceita também pelo CANAL e autocorrige o provider — conexões criadas antes
  // do mapeamento canal→engine nasceram com provider "beta"/"stable".
  const isWhatsmeow =
    (whatsapp as any).provider === "whatsmeow" ||
    (whatsapp as any).channel === "whatsapp_whatsmeow";
  if (isWhatsmeow) {
    if ((whatsapp as any).provider !== "whatsmeow") {
      await whatsapp.update({ provider: "whatsmeow" } as any);
    }
    try {
      await whatsapp.update({ status: "OPENING" });
      const io = getIO();
      io.of(String(companyId)).emit(`company-${companyId}-whatsappSession`, {
        action: "update",
        session: whatsapp
      });

      const { ProviderFactory } = await import(
        "../whatsapp/providers/ProviderFactory"
      );
      const provider = ProviderFactory.createProvider(whatsapp, null, companyId) as any;
      await provider.startSession();
      logger.info(
        `[Whatsmeow] start_session_requested companyId=${companyId} whatsappId=${whatsapp.id}`
      );
    } catch (err: any) {
      logger.error(
        `[Whatsmeow] start_session_failed companyId=${companyId} whatsappId=${whatsapp.id} reason=${err?.message || err}`
      );
      await whatsapp.update({ status: "DISCONNECTED" });
    }
    return;
  }

  if (sessionStartMap.has(whatsapp.id)) {
    await sessionStartMap.get(whatsapp.id);
    return;
  }

  const startPromise = (async () => {
    try {
      getWbot(whatsapp.id);
      logger.info(
        `[Wbot] Sessão ${whatsapp.name} já está inicializada. Ignorando nova abertura.`
      );
      return;
    } catch (_) {}

    try {
      await whatsapp.update({ status: "OPENING" });

      const io = getIO();
      io.of(String(companyId))
        .emit(`company-${companyId}-whatsappSession`, {
          action: "update",
          session: whatsapp
        });

      const wbot = await initWASocket(whatsapp);

      if (!wbot?.id) {
        logger.info(
          `[Wbot] Sessão ${whatsapp.name} aguardando reinicialização do socket durante o pareamento.`
        );
        return;
      }

      if (wbot.id) {
        wbotMessageListener(wbot, companyId);
        wbotMonitor(wbot, whatsapp, companyId);
      }
    } catch (err) {
      Sentry.captureException(err);
      logger.error(err);

      // Falha antes de o socket existir não gera evento `close`, então sem
      // isso a sessão ficaria presa em OPENING para sempre.
      scheduleSessionReconnect({
        whatsapp,
        companyId,
        reason: (err as any)?.message || String(err),
        start: () => StartWhatsAppSession(whatsapp, companyId)
      });
    }
  })()
    .finally(() => {
      sessionStartMap.delete(whatsapp.id);
    });

  sessionStartMap.set(whatsapp.id, startPromise);
  await startPromise;
};

const sessionStartMap = new Map<number, Promise<void>>();
