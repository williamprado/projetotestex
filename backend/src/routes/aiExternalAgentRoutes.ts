import { Router } from "express";
import isAuth from "../middleware/isAuth";
import requireAgentManager from "../middleware/requireAgentManager";
import * as AiExternalAgentController from "../controllers/AiExternalAgentController";

const aiExternalAgentRoutes = Router();

aiExternalAgentRoutes.get(
  "/ai-agents/external/config",
  isAuth,
  AiExternalAgentController.showConfig
);

aiExternalAgentRoutes.put(
  "/ai-agents/external/config",
  isAuth,
  requireAgentManager,
  AiExternalAgentController.updateConfig
);

aiExternalAgentRoutes.get(
  "/ai-agents/external/prompt/versions",
  isAuth,
  AiExternalAgentController.listPromptVersions
);

aiExternalAgentRoutes.post(
  "/ai-agents/external/prompt/versions",
  isAuth,
  requireAgentManager,
  AiExternalAgentController.createPromptVersion
);

aiExternalAgentRoutes.post(
  "/ai-agents/external/prompt/versions/:versionId/restore",
  isAuth,
  requireAgentManager,
  AiExternalAgentController.restorePromptVersion
);

aiExternalAgentRoutes.delete(
  "/ai-agents/external/prompt/versions/:versionId",
  isAuth,
  requireAgentManager,
  AiExternalAgentController.deletePromptVersion
);

aiExternalAgentRoutes.get(
  "/ai-agents/external/events",
  isAuth,
  AiExternalAgentController.listEvents
);

aiExternalAgentRoutes.delete(
  "/ai-agents/external/events/:eventId",
  isAuth,
  requireAgentManager,
  AiExternalAgentController.deleteEvent
);

export default aiExternalAgentRoutes;
