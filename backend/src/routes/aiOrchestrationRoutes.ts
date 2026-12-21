import { Router } from "express";
import isAuth from "../middleware/isAuth";
import * as AiSkillController from "../controllers/AiSkillController";
import * as AiSubagentController from "../controllers/AiSubagentController";

// Habilidades e subagentes de IA (agente interno e Copiloto)
const aiOrchestrationRoutes = Router();

aiOrchestrationRoutes.get("/ai-skills", isAuth, AiSkillController.index);
aiOrchestrationRoutes.get("/ai-skills/templates", isAuth, AiSkillController.templates);
aiOrchestrationRoutes.post("/ai-skills", isAuth, AiSkillController.store);
aiOrchestrationRoutes.post("/ai-skills/install/:templateKey", isAuth, AiSkillController.install);
aiOrchestrationRoutes.put("/ai-skills/:id", isAuth, AiSkillController.update);
aiOrchestrationRoutes.delete("/ai-skills/:id", isAuth, AiSkillController.remove);

aiOrchestrationRoutes.get("/ai-subagents", isAuth, AiSubagentController.index);
aiOrchestrationRoutes.get("/ai-subagents/meta", isAuth, AiSubagentController.meta);
aiOrchestrationRoutes.post("/ai-subagents", isAuth, AiSubagentController.store);
aiOrchestrationRoutes.put("/ai-subagents/:id", isAuth, AiSubagentController.update);
aiOrchestrationRoutes.delete("/ai-subagents/:id", isAuth, AiSubagentController.remove);

export default aiOrchestrationRoutes;
