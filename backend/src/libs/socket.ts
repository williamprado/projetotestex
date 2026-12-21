import { Server as SocketIO } from "socket.io";
import { Server } from "http";
import AppError from "../errors/AppError";
import { instrument } from "@socket.io/admin-ui";
import User from "../models/User";
import logger from "../utils/logger";
import jwt from "jsonwebtoken";
import authConfig from "../config/auth";
import canJoinTicketRoom from "../services/TicketServices/CanJoinTicketRoomService";

let io: SocketIO;

export const initIO = (httpServer: Server): SocketIO => {
  io = new SocketIO(httpServer, {
    allowRequest: (req, callback) => {
      const isOriginValid = req.headers.origin;
      callback(null, isOriginValid === process.env.FRONTEND_URL);
    },
    cors: {
      origin: process.env.FRONTEND_URL
    }
  });

  // if (process.env.SOCKET_ADMIN && JSON.parse(process.env.SOCKET_ADMIN)) {
  //   User.findByPk(1).then(
  //     (adminUser) => {
  //       instrument(io, {
  //         auth: {
  //           type: "basic",
  //           username: adminUser.email,
  //           password: adminUser.passwordHash
  //         },
  //         mode: "development",
  //       });
  //     }
  //   );
  // }

  const workspaces = io.of(/^\/\w+$/);
  workspaces.use(async (socket, next) => {
    try {
      const namespaceCompanyId = Number(socket.nsp.name.slice(1));
      const rawToken = socket.handshake.query?.token as string | undefined;
      const rawUserId = socket.handshake.query?.userId as string | undefined;
      const token = rawToken?.replace(/^"|"$/g, "");

      if (!namespaceCompanyId || !token) {
        return next(new Error("Socket authentication required"));
      }

      const decoded = jwt.verify(token, authConfig.secret) as any;
      const userId = Number(decoded.id || decoded.userId);
      const tokenCompanyId = Number(decoded.companyId);

      if (
        !userId ||
        tokenCompanyId !== namespaceCompanyId ||
        (rawUserId && Number(rawUserId) !== userId)
      ) {
        return next(new Error("Socket tenant mismatch"));
      }

      const user = await User.findOne({
        where: { id: userId, companyId: namespaceCompanyId },
        attributes: ["id", "companyId", "profile"]
      });

      if (!user) return next(new Error("Socket user not authorized"));

      socket.data.userId = user.id;
      socket.data.companyId = user.companyId;
      return next();
    } catch (error: any) {
      logger.warn(`[Socket] conexão rejeitada: ${error?.message || error}`);
      return next(new Error("Socket authentication failed"));
    }
  });
  workspaces.on("connection", socket => {
    const parsedUserId = socket.data.userId as number;
    const companyId = socket.data.companyId as number;
    socket.join(String(companyId));

    let offlineTimeout: NodeJS.Timeout | null = null;

    // Quando o cliente se desconectar
    socket.on("disconnect", async () => {
      const userId = socket.data.userId;
      console.log(`Client disconnected: ${socket.id}`);

      if (userId) {
        // Inicia o timer de 60 segundos se tiver necessidade
        offlineTimeout = setTimeout(async () => {
          try {
            // Atualiza o status do usuário para offline instant
            await User.update({ online: false }, { where: { id: userId } });
            console.log(`User ${userId} marcado como off-line após fechar o navegador`);
          } catch (error) {
            console.error("Erro ao marcar o usuário como offline:", error);
          }
        }, 0);  // instant para marcar como offline
      }
    });

    // Quando o cliente reconectar
    socket.on('reconnect', async () => {
      const userId = socket.data.userId;
      console.log(`Client reconnected: ${socket.id}`);

      if (offlineTimeout) {
        // Se o cliente reconectar, limpa o timer
        clearTimeout(offlineTimeout);
        offlineTimeout = null;
      }

      if (userId) {
        try {
          // Atualiza o status para "online"
          await User.update({ online: true }, { where: { id: userId } });
          console.log(`User ${userId} marcado como on-line`);
        } catch (error) {
          console.error("Erro ao marcar o usuário como online:", error);
        }
      }
    });

    // Outros eventos de conexão
    socket.on("joinChatBox", async (ticketId: string) => {
      try {
        const token = String(socket.handshake.query?.token || "").replace(/^"|"$/g, "");
        jwt.verify(token, authConfig.secret);
        if (await canJoinTicketRoom(companyId, parsedUserId, ticketId)) socket.join(ticketId);
      } catch {
        // Never expose whether a ticket exists outside the actor's scope.
      }
    });

    socket.on("joinNotification", () => {
      socket.join("notification");
    });

    socket.on("joinTickets", (status: string) => {
      socket.join(status);
    });

    socket.on("joinTicketsLeave", (status: string) => {
      socket.leave(status);
    });

    socket.on("joinChatBoxLeave", (ticketId: string) => {
      socket.leave(ticketId);
    });

  });
  
  return io;
};

export const getIO = (): SocketIO => {
  if (!io) {
    throw new AppError("Socket IO not initialized");
  }
  return io;
};
