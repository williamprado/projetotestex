import { Server as HttpServer, IncomingMessage } from "http";
import { Server as HttpsServer } from "https";
import WebSocket, { WebSocketServer } from "ws";
import { Socket } from "net";
import jwt from "jsonwebtoken";
import SipSetting from "../models/SipSetting";
import User from "../models/User";
import authConfig from "../config/auth";
import logger from "../utils/logger";

const SIP_PROXY_PATH = "/sip-ws";

const getBearerToken = (request: IncomingMessage): string => {
  const authorization = request.headers.authorization;
  if (authorization?.startsWith("Bearer ")) {
    return authorization.slice("Bearer ".length).trim();
  }

  const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
  return String(url.searchParams.get("token") || "").replace(/^"|"$/g, "");
};

const authorizeCompanySocket = async (
  request: IncomingMessage,
  companyId: number
): Promise<number> => {
  const token = getBearerToken(request);
  if (!token) {
    throw new Error("SIP proxy authentication required");
  }

  const decoded = jwt.verify(token, authConfig.secret) as { id?: string; companyId?: number };
  const userId = Number(decoded.id);
  const tokenCompanyId = Number(decoded.companyId);

  if (!userId || tokenCompanyId !== companyId) {
    throw new Error("SIP proxy tenant mismatch");
  }

  const user = await User.findOne({
    where: { id: userId, companyId },
    attributes: ["id"]
  });

  if (!user) {
    throw new Error("SIP proxy user not authorized");
  }

  return user.id;
};

export const normalizeWebSocketCloseCode = (code: number): number => {
  const reservedCodes = new Set([1004, 1005, 1006]);
  if (!Number.isInteger(code) || code < 1000 || code > 4999 || reservedCodes.has(code)) {
    return 1000;
  }
  return code;
};

const closeWebSocketSafely = (
  ws: WebSocket,
  code: number,
  reason: string
): void => {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.close(normalizeWebSocketCloseCode(code), reason.slice(0, 123));
    } catch (error: any) {
      logger.warn(`[SIP Proxy] failed to close WebSocket cleanly: ${error?.message}`);
      ws.terminate();
    }
    return;
  }

  if (ws.readyState === WebSocket.CONNECTING) {
    ws.terminate();
  }
};

export const initSipWsProxy = (server: HttpServer | HttpsServer): void => {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", async (request: IncomingMessage, socket: Socket, head: Buffer) => {
    let pathname: string;
    try {
      pathname = new URL(request.url!, `http://${request.headers.host}`).pathname;
    } catch {
      return;
    }

    if (pathname !== SIP_PROXY_PATH) {
      return;
    }

    const url = new URL(request.url!, `http://${request.headers.host}`);
    const companyId = url.searchParams.get("companyId");

    if (!companyId || isNaN(Number(companyId))) {
      socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
      socket.destroy();
      return;
    }

    try {
      const userId = await authorizeCompanySocket(request, Number(companyId));
      logger.info(`[SIP Proxy] authenticated company=${companyId} user=${userId}`);
    } catch (err: any) {
      logger.warn(`[SIP Proxy] connection rejected company=${companyId}: ${err?.message}`);
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }

    let setting: SipSetting | null;
    try {
      setting = await SipSetting.findOne({
        where: { companyId: Number(companyId), enabled: true }
      });
    } catch (err) {
      logger.error("[SIP Proxy] DB error looking up SipSetting:", err);
      socket.write("HTTP/1.1 500 Internal Server Error\r\n\r\n");
      socket.destroy();
      return;
    }

    if (!setting) {
      socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
      socket.destroy();
      return;
    }

    // Multiempresa: um Asterisk compartilhado serve todas as empresas (o
    // isolamento é por endpoint no realtime). ASTERISK_WS_URL aponta pro Asterisk
    // custom; sem ele, cai no host por empresa (compat. legado).
    const targetUrl =
      process.env.ASTERISK_WS_URL ||
      `ws://${setting.host}:${setting.port}${setting.wsPath || ""}`;
    const subprotocol = request.headers["sec-websocket-protocol"] as string | undefined;

    wss.handleUpgrade(request, socket, head, (clientWs) => {
      const targetWs = new WebSocket(targetUrl, subprotocol ? subprotocol.split(",").map(s => s.trim()) : undefined);
      const pendingMessages: Array<{ data: WebSocket.RawData; isBinary: boolean }> = [];
      let pendingBytes = 0;

      // JsSIP sends REGISTER as soon as the client handshake completes. The
      // upstream handshake can still be pending; retain those initial frames.
      clientWs.on("message", (data, isBinary) => {
        if (targetWs.readyState === WebSocket.OPEN) {
          targetWs.send(data, { binary: isBinary });
        } else if (targetWs.readyState === WebSocket.CONNECTING) {
          const size = Array.isArray(data)
            ? data.reduce((sum, chunk) => sum + chunk.length, 0)
            : data.byteLength;
          if (pendingMessages.length >= 32 || pendingBytes + size > 262144) {
            closeWebSocketSafely(clientWs, 1009, "SIP handshake buffer exceeded");
            targetWs.terminate();
            return;
          }
          pendingMessages.push({ data, isBinary });
          pendingBytes += size;
        }
      });
      clientWs.on("close", (code) => {
        pendingMessages.length = 0;
        pendingBytes = 0;
        if (targetWs.readyState === WebSocket.OPEN || targetWs.readyState === WebSocket.CONNECTING) {
          closeWebSocketSafely(targetWs, code, "Client connection closed");
        }
      });
      clientWs.on("error", (err) => {
        logger.warn(`[SIP Proxy] client error company=${companyId}:`, err.message);
        targetWs.terminate();
      });

      targetWs.once("open", () => {
        logger.info(`[SIP Proxy] company=${companyId} connected to ${targetUrl}`);
        for (const { data, isBinary } of pendingMessages) {
          targetWs.send(data, { binary: isBinary });
        }
        pendingMessages.length = 0;
        pendingBytes = 0;

        targetWs.on("message", (data, isBinary) => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(data, { binary: isBinary });
          }
        });

        targetWs.on("close", (code) => {
          if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
            closeWebSocketSafely(clientWs, code, "SIP server connection closed");
          }
        });

        targetWs.on("error", (err) => {
          logger.warn(`[SIP Proxy] target error company=${companyId}:`, err.message);
          clientWs.terminate();
        });
      });

      targetWs.once("error", (err) => {
        logger.error(`[SIP Proxy] Cannot connect to SIP server ${targetUrl}:`, err.message);
        closeWebSocketSafely(clientWs, 1011, "SIP server unreachable");
      });
    });
  });

  logger.info(`[SIP Proxy] WebSocket proxy ready at path: ${SIP_PROXY_PATH}`);
};
