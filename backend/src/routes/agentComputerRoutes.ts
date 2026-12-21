import express from "express";
import isAuth from "../middleware/isAuth";
import requireAgentComputerPlan from "../middleware/requireAgentComputerPlan";
import * as AiComputerSessionController from "../controllers/AiComputerSessionController";

// Fase 3: Computador do Agente com live screen.
// Todas as rotas estao gated por isAuth + requireAgentComputerPlan
// (apenas empresas com o toggle "Computador do Agente" ativo no plano).
const agentComputerRoutes = express.Router();

agentComputerRoutes.get(
  "/agent-computer/status",
  isAuth,
  requireAgentComputerPlan,
  (_req, res) => {
    return res.status(200).json({ enabled: true });
  }
);

// Sessoes de navegador do agente (live screen).
agentComputerRoutes.post(
  "/agent-computer/sessions",
  isAuth,
  requireAgentComputerPlan,
  AiComputerSessionController.createSession
);
agentComputerRoutes.get(
  "/agent-computer/sessions",
  isAuth,
  requireAgentComputerPlan,
  AiComputerSessionController.listSessions
);
agentComputerRoutes.get(
  "/agent-computer/sessions/:sessionId",
  isAuth,
  requireAgentComputerPlan,
  AiComputerSessionController.showSession
);
agentComputerRoutes.delete(
  "/agent-computer/sessions/:sessionId",
  isAuth,
  requireAgentComputerPlan,
  AiComputerSessionController.stopSession
);

// Fase 3: callback do worker dedicado (VPS com Chromium) para reportar o
// provisionamento da sessao. Protegido por WORKER_SECRET (env do worker).
agentComputerRoutes.patch(
  "/agent-computer/sessions/:sessionId/worker",
  (req, res, next) => {
    const secret = req.headers["x-worker-secret"];
    if (secret !== process.env.WORKER_SECRET) {
      return res.status(401).json({ error: "Worker nao autorizado." });
    }
    next();
  },
  AiComputerSessionController.updateWorker
);

export default agentComputerRoutes;
