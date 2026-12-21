import "dotenv/config";
import Bull, { Job } from "bull";
import { startStreamServer } from "./stream";
import { handleStart } from "./provision";
import { handleStop } from "./provision";

const redisUri = process.env.REDIS_URI || "redis://redis:6379";
const queueName = "agentComputerSessionQueue";

const queue = new Bull(queueName, redisUri);

async function main(): Promise<void> {
  // Servidor WebSocket de streaming (screencast) exposto ao painel
  await new Promise<void>((resolve) => {
    startStreamServer(Number(process.env.WORKER_PORT || 8080));
    resolve();
  });

  // Processa a fila de sessoes do Computador do Agente
  queue.process(queueName, async (job: Bull.Job<any>) => {
    const { action, sessionId, companyId, userId, agentKey } = job.data ?? {};

    try {
      if (action === "start") {
        await handleStart({
          sessionId: Number(sessionId),
          companyId: Number(companyId),
          userId: Number(userId),
          agentKey: String(agentKey ?? "geral")
        });
      } else if (action === "stop") {
        await handleStop(Number(sessionId));
      } else {
        // eslint-disable-next-line no-console
        console.warn(`[worker] acao desconhecida: ${action}`);
      }
    } catch (err: any) {
      // eslint-disable-next-line no-console
      console.error(
        `[worker] job ${action} session=${sessionId} falhou: ${
          err?.message || err
        }`
      );
      try {
        const axios = (await import("axios")).default;
        const backendUrl = process.env.BACKEND_URL || "http://localhost:3333";
        const workerSecret = process.env.WORKER_SECRET || "";
        await axios.patch(
          `${backendUrl}/agent-computer/sessions/${sessionId}/worker`,
          { status: "error" },
          { headers: { "x-worker-secret": workerSecret } }
        );
      } catch {
        // falha ao reportar, ignora
      }
    }
  });

  // eslint-disable-next-line no-console
  console.log("[worker] agent-computer-worker iniciado. Fila:", queueName);
}

main().catch((err: any) => {
  // eslint-disable-next-line no-console
  console.error("[worker] falha ao iniciar:", err?.message || err);
  process.exit(1);
});
