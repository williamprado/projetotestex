import AiComputerSession from "../../models/AiComputerSession";
import queue from "../../libs/queue";
import AppError from "../../errors/AppError";
import { Op } from "sequelize";

// Fase 3: orquestracao de sessoes do Computador do Agente.
// A criacao/destruicao real do container Chromium fica a cargo do worker
// dedicado (fila Bull "agentComputerSessionQueue"). Este service cuida do
// registro, do ciclo de vida e do limite de seguranca por empresa.
export interface AiComputerSessionDTO {
  id: number;
  companyId: number;
  userId: number;
  agentKey: string;
  status: string;
  workerUrl: string | null;
  streamUrl: string | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const toDto = (session: AiComputerSession): AiComputerSessionDTO => ({
  id: session.id,
  companyId: session.companyId,
  userId: session.userId,
  agentKey: session.agentKey,
  status: session.status,
  workerUrl: session.workerUrl,
  streamUrl: session.streamUrl,
  expiresAt: session.expiresAt,
  createdAt: session.createdAt,
  updatedAt: session.updatedAt
});

// Limite de seguranca: uma sessao ao vivo por empresa na fase de teste.
const MAX_CONCURRENT_SESSIONS_PER_COMPANY = 1;

const enqueueSessionJob = async (
  action: "start" | "stop",
  sessionId: number,
  companyId: number,
  userId: number,
  agentKey: string
) => {
  await queue.add("agentComputerSessionQueue", {
    action,
    sessionId,
    companyId,
    userId,
    agentKey
  });
};

export const createComputerSession = async ({
  companyId,
  userId,
  agentKey = "geral"
}: {
  companyId: number;
  userId: number;
  agentKey?: string;
}): Promise<AiComputerSessionDTO> => {
  const running = await AiComputerSession.count({
    where: {
      companyId,
      status: ["starting", "running"]
    }
  });

  if (running >= MAX_CONCURRENT_SESSIONS_PER_COMPANY) {
    throw new AppError(
      "Ja existe uma sessao do Computador do Agente ativa para esta empresa. Encerre-a antes de abrir outra.",
      400
    );
  }

  const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // TTL de 30 min

  const session = await AiComputerSession.create({
    companyId,
    userId,
    agentKey,
    status: "starting",
    workerUrl: null,
    streamUrl: null,
    expiresAt
  } as any);

  // Solicita ao worker dedicado que provisione o container Chromium.
  await enqueueSessionJob("start", session.id, companyId, userId, agentKey).catch(
    (err) => {
      // Nao derruba a criacao se o worker ainda nao estiver provisionado:
      // a sessao fica em "starting" ate o worker assumir.
      // eslint-disable-next-line no-console
      console.warn(
        `[AiComputerSession] fila indisponivel para start session=${session.id}: ${err?.message}`
      );
    }
  );

  return toDto(session);
};

export const listComputerSessions = async (
  companyId: number
): Promise<AiComputerSessionDTO[]> => {
  const sessions = await AiComputerSession.findAll({
    where: { companyId },
    order: [["createdAt", "DESC"]],
    limit: 50
  });
  return sessions.map(toDto);
};

export const getComputerSession = async (
  companyId: number,
  sessionId: number
): Promise<AiComputerSessionDTO> => {
  const session = await AiComputerSession.findOne({
    where: { id: sessionId, companyId }
  });
  if (!session) {
    throw new AppError("Sessao nao encontrada", 404);
  }
  return toDto(session);
};

export const stopComputerSession = async (
  companyId: number,
  sessionId: number
): Promise<AiComputerSessionDTO> => {
  const session = await AiComputerSession.findOne({
    where: { id: sessionId, companyId }
  });
  if (!session) {
    throw new AppError("Sessao nao encontrada", 404);
  }
  if (session.status === "stopped") {
    return toDto(session);
  }

  await session.update({ status: "stopping" } as any);

  // Solicita ao worker dedicado que destrua o container.
  await enqueueSessionJob("stop", session.id, companyId, session.userId, session.agentKey).catch(
    (err) => {
      // eslint-disable-next-line no-console
      console.warn(
        `[AiComputerSession] fila indisponivel para stop session=${session.id}: ${err?.message}`
      );
    }
  );

  return toDto(session);
};

export const expireStaleSessions = async (): Promise<number> => {
  const now = new Date();
  const [affected] = await AiComputerSession.update(
    { status: "stopped" } as any,
    {
      where: {
        expiresAt: { [Op.lt]: now },
        status: ["starting", "running", "stopping"]
      }
    }
  );
  return affected ?? 0;
};
