import { WebSocketServer, WebSocket } from "ws";

// Sessoes de streaming ativas: sessionId -> { clientes, ultimoFrame, enviarFrame }
const streamSessions = new Map<number, {
  sessionId: number;
  clients: Set<WebSocket>;
  lastFrame: string | null;
  sendFrame: (data: string) => void;
}>();

export const getStreamSession = (sessionId: number) =>
  streamSessions.get(sessionId);

export const hasStreamSession = (sessionId: number) =>
  streamSessions.has(sessionId);

export const removeStreamSession = (sessionId: number) =>
  streamSessions.delete(sessionId);

export function startStreamServer(port: number): void {
  const wss = new WebSocketServer({ port });

  wss.on("connection", (ws, req) => {
    const url = req.url || "";
    const match = url.match(/^\/stream\/(\d+)$/);
    if (!match) {
      ws.close(1008, "caminho invalido");
      return;
    }

    const sessionId = parseInt(match[1], 10);

    if (!streamSessions.has(sessionId)) {
      streamSessions.set(sessionId, {
        sessionId,
        clients: new Set(),
        lastFrame: null,
        sendFrame: (data: string) => {
          const sess = streamSessions.get(sessionId);
          if (!sess) return;
          sess.lastFrame = data;
          sess.clients.forEach((client) => {
            if (client.readyState === WebSocket.OPEN) {
              client.send(data);
            }
          });
        }
      });
    }

    const sess = streamSessions.get(sessionId)!;
    sess.clients.add(ws);

    // Envia o ultimo frame capturado assim que o cliente conecta
    if (sess.lastFrame) {
      ws.send(sess.lastFrame);
    }

    ws.on("close", () => {
      sess.clients.delete(ws);
    });

    ws.on("error", () => {
      sess.clients.delete(ws);
    });
  });

  // eslint-disable-next-line no-console
  console.log(`[worker] servidor de streaming WS ouvindo na porta ${port}`);
}
