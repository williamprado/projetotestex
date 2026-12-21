import { Router } from "express";
import isAuth from "../middleware/isAuth";
import * as AiFollowUpController from "../controllers/AiFollowUpController";

// Follow-up autônomo com IA (módulo Follow-ups > IA Autônoma)
const aiFollowUpRoutes = Router();

aiFollowUpRoutes.get("/ai-follow-up/policy", isAuth, AiFollowUpController.showPolicy);
aiFollowUpRoutes.put("/ai-follow-up/policy", isAuth, AiFollowUpController.updatePolicy);
aiFollowUpRoutes.get("/ai-follow-up/overview", isAuth, AiFollowUpController.overview);
aiFollowUpRoutes.get("/ai-follow-up/tasks", isAuth, AiFollowUpController.listTasks);
aiFollowUpRoutes.get("/ai-follow-up/runs", isAuth, AiFollowUpController.listRuns);
aiFollowUpRoutes.post("/ai-follow-up/run", isAuth, AiFollowUpController.runNow);
aiFollowUpRoutes.post("/ai-follow-up/tasks/:id/approve", isAuth, AiFollowUpController.approve);
aiFollowUpRoutes.post("/ai-follow-up/tasks/:id/skip", isAuth, AiFollowUpController.skip);
aiFollowUpRoutes.post("/ai-follow-up/tasks/:id/send-now", isAuth, AiFollowUpController.sendNow);
aiFollowUpRoutes.put("/ai-follow-up/tasks/:id", isAuth, AiFollowUpController.update);

export default aiFollowUpRoutes;
