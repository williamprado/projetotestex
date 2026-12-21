// @ts-nocheck
import * as Sentry from "@sentry/node";
import Whatsapp from "../models/Whatsapp";
import logger from "../utils/logger";
import { Boom } from "@hapi/boom";
import { getIO } from "./socket";
import DeleteBaileysService from "../services/BaileysServices/DeleteBaileysService";
import cacheLayer from "./cache";
import NodeCache from "node-cache";
import { resolveWaWebVersion, invalidateWaWebVersionCache } from "../helpers/resolveWaWebVersion";
import {
  handleSessionOpened,
  handleSessionUnrecoverable,
  scheduleSessionReconnect
} from "./wbotReconnectManager";

/**
 * Canal paralelo usando a biblioteca "whaileys" (fork canove do Baileys).
 * Funciona de forma independente do canal @whiskeysockets/baileys.
 */

const msgRetryCounterCache = new NodeCache({
  stdTTL: 600,
  maxKeys: 1000,
  checkperiod: 300,
  useClones: false
});

type WhaileysSession = {
  id?: number;
  sendMessage: Function;
  ws: { close: () => void };
  ev: {
    on: (event: string, handler: Function) => void;
    removeAllListeners: (event?: string) => void;
  };
  logout: () => Promise<void>;
  user?: { id: string };
  type?: string;
};

const whaileySessions: WhaileysSession[] = [];
const retriesQrCodeMap = new Map<number, number>();

export const getWbotWhaileys = (whatsappId: number): WhaileysSession => {
  const sessionIndex = whaileySessions.findIndex(s => s.id === whatsappId);
  if (sessionIndex === -1) {
    throw new Error(`ERR_WAPP_WHAILEYS_NOT_INITIALIZED:${whatsappId}`);
  }
  return whaileySessions[sessionIndex];
};

export const removeWbotWhaileys = async (
  whatsappId: number,
  isLogout = true
): Promise<void> => {
  try {
    const sessionIndex = whaileySessions.findIndex(s => s.id === whatsappId);
    if (sessionIndex !== -1) {
      if (isLogout) {
        try {
          await whaileySessions[sessionIndex].logout();
        } catch (_) {}
        whaileySessions[sessionIndex].ws.close();
      }
      whaileySessions.splice(sessionIndex, 1);
    }
  } catch (err) {
    logger.error(`[Whaileys] removeWbotWhaileys error: ${err}`);
  }
};

export const initWASocketWhaileys = async (
  whatsapp: Whatsapp
): Promise<WhaileysSession | null> => {
  return new Promise(async (resolve, reject) => {
    let hasSettled = false;

    const settleInitialization = (session: WhaileysSession | null) => {
      if (hasSettled) return;
      hasSettled = true;
      resolve(session);
    };

    const failInitialization = (error: any) => {
      if (hasSettled) return;
      hasSettled = true;
      reject(error);
    };

    try {
      // Importação dinâmica da biblioteca whaileys
      let makeWASocket: any;
      let DisconnectReason: any;
      let useMultiFileAuthState: any;
      let Browsers: any;
      let makeCacheableSignalKeyStore: any;
      let jidNormalizedUser: any;
      let isJidBroadcast: any;
      let isJidGroup: any;

      try {
        const baileys = await import("@whiskeysockets/baileys");
        makeWASocket = baileys.default || baileys.makeWASocket;
        DisconnectReason = baileys.DisconnectReason;
        useMultiFileAuthState = baileys.useMultiFileAuthState;
        Browsers = baileys.Browsers;
        makeCacheableSignalKeyStore = baileys.makeCacheableSignalKeyStore;
        jidNormalizedUser = baileys.jidNormalizedUser;
        isJidBroadcast = baileys.isJidBroadcast;
        isJidGroup = baileys.isJidGroup;
      } catch (err) {
        logger.error(`[Whaileys] Falha ao importar biblioteca @whiskeysockets/baileys: ${err}`);
        failInitialization(err);
        return;
      }

      const io = getIO();

      const whatsappUpdate = await Whatsapp.findOne({
        where: { id: whatsapp.id }
      });
      if (!whatsappUpdate) {
        failInitialization(new Error("Whatsapp not found"));
        return;
      }

      const { id, name, allowGroup, companyId } = whatsappUpdate;

      logger.info(`[Whaileys] Iniciando sessão ${name} (id=${id})`);

      let retriesQrCode = 0;

      // Auth state — usa diretório separado para não conflitar com Baileys
      const sessionDir = `whaileys_sessions/${whatsapp.companyId}/${whatsapp.id}`;
      const { state, saveCreds } = await useMultiFileAuthState(sessionDir);

      let connectionOpened = false;

      // Mesma fonte de versão do canal principal: evita o WhatsApp recusar o
      // handshake com 405 (client_too_old) quando o GitHub do Baileys defasa.
      let version: [number, number, number] | undefined;
      try {
        const resolved = await resolveWaWebVersion();
        version = resolved.version;
        logger.info(
          `[Whaileys] Versão WA Web: v${version.join(".")} (origem=${resolved.source}, isLatest=${resolved.isLatest})`
        );
      } catch (err: any) {
        logger.warn(
          `[Whaileys] Não foi possível resolver a versão do WhatsApp Web: ${err?.message || err}`
        );
      }

      let wsocket: WhaileysSession = makeWASocket({
        version,
        logger: { level: "silent", trace: () => {}, debug: () => {}, info: () => {}, warn: logger.warn.bind(logger), error: logger.error.bind(logger), fatal: logger.error.bind(logger), child: () => ({}) },
        printQRInTerminal: false,
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore ? makeCacheableSignalKeyStore(state.keys, logger) : state.keys
        },
        browser: Browsers ? Browsers.appropriate("Desktop") : ["AtendZappy", "Chrome", "120.0"],
        msgRetryCounterCache,
        markOnlineOnConnect: false,
        defaultQueryTimeoutMs: undefined,
        connectTimeoutMs: 25_000,
        retryRequestDelayMs: 500,
        shouldIgnoreJid: (jid: string) => {
          if (isJidBroadcast && isJidGroup) {
            return isJidBroadcast(jid) || (!allowGroup && isJidGroup(jid));
          }
          return false;
        },
        getMessage: async () => undefined
      });

      // Importação circular: usamos require dinâmico para evitar circular import
      const { StartWhaileysSession } = await import(
        "../services/WbotServices/StartWhaileysSession"
      );

      wsocket.ev.on(
        "connection.update",
        async ({ connection, lastDisconnect, qr }: any) => {
          logger.info(
            `[Whaileys] ${name} connection.update: ${connection || ""} ${lastDisconnect?.error?.message || ""}`
          );

          if (connection === "close") {
            const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode;

            // 405 = client_too_old: o WhatsApp recusou a versão anunciada.
            // Descarta o cache para a próxima tentativa buscar a versão viva.
            if (statusCode === 405) {
              invalidateWaWebVersionCache();
            }

            if (statusCode === 403 || statusCode === DisconnectReason?.loggedOut) {
              await whatsapp.update({ status: "PENDING", session: "" });
              await DeleteBaileysService(whatsapp.id);
              await cacheLayer.delFromPattern(`sessions:${whatsapp.id}:*`);
              io.of(String(companyId)).emit(`company-${companyId}-whatsappSession`, {
                action: "update",
                session: whatsapp
              });
              removeWbotWhaileys(id, false);
            } else if (statusCode === DisconnectReason?.connectionReplaced) {
              // Outro dispositivo assumiu a sessão: reconectar disputaria o
              // pareamento. Para e pede ação humana.
              await whatsapp.update({ status: "DISCONNECTED", qrcode: "", retries: 0 });
              io.of(String(companyId)).emit(`company-${companyId}-whatsappSession`, {
                action: "update",
                session: whatsapp
              });
              handleSessionUnrecoverable({
                whatsapp,
                companyId,
                code: statusCode,
                reason: lastDisconnect?.error?.message
              });
              return;
            } else {
              removeWbotWhaileys(id, false);
            }

            if (!connectionOpened) {
              logger.info(
                `[Whaileys] Sessão ${name} encerrada antes de abrir. Liberando inicialização para novo socket (status=${statusCode || "unknown"}).`
              );
              settleInitialization(null);
            }

            scheduleSessionReconnect({
              whatsapp,
              companyId,
              code: statusCode,
              reason: lastDisconnect?.error?.message,
              start: () => StartWhaileysSession(whatsapp, companyId)
            });
          }

          if (connection === "open") {
            connectionOpened = true;
            const number = jidNormalizedUser
              ? jidNormalizedUser(wsocket?.user?.id || "").split("@")[0]
              : "";

            await whatsapp.update({
              status: "CONNECTED",
              qrcode: "",
              retries: 0,
              number
            });

            io.of(String(companyId)).emit(`company-${companyId}-whatsappSession`, {
              action: "update",
              session: whatsapp
            });

            const sessionIndex = whaileySessions.findIndex(s => s.id === whatsapp.id);
            if (sessionIndex === -1) {
              wsocket.id = whatsapp.id;
              whaileySessions.push(wsocket);
            }

            handleSessionOpened({ whatsapp, companyId });

            settleInitialization(wsocket);
          }

          if (qr !== undefined) {
            const currentRetries = retriesQrCodeMap.get(id) || 0;
            if (currentRetries >= 3) {
              await whatsappUpdate.update({ status: "DISCONNECTED", qrcode: "" });
              await DeleteBaileysService(whatsappUpdate.id);
              io.of(String(companyId)).emit(`company-${companyId}-whatsappSession`, {
                action: "update",
                session: whatsappUpdate
              });
              wsocket.ev.removeAllListeners("connection.update");
              wsocket.ws.close();
              wsocket = null;
              retriesQrCodeMap.delete(id);
              if (!connectionOpened) {
                settleInitialization(null);
              }
            } else {
              logger.info(`[Whaileys] QRCode gerado para ${name}`);
              retriesQrCodeMap.set(id, retriesQrCode + 1);
              retriesQrCode += 1;

              await whatsapp.update({
                qrcode: qr,
                status: "qrcode",
                retries: 0,
                number: ""
              });

              const sessionIndex = whaileySessions.findIndex(s => s.id === whatsapp.id);
              if (sessionIndex === -1) {
                wsocket.id = whatsapp.id;
                whaileySessions.push(wsocket);
              }

              io.of(String(companyId)).emit(`company-${companyId}-whatsappSession`, {
                action: "update",
                session: whatsapp
              });
            }
          }
        }
      );

      wsocket.ev.on("creds.update", saveCreds);
    } catch (error) {
      Sentry.captureException(error);
      logger.error(`[Whaileys] initWASocketWhaileys error: ${error}`);
      failInitialization(error);
    }
  });
};
