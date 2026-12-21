import { Router } from "express";
import * as PromptController from "../controllers/PromptController";
import * as AgentWizardController from "../controllers/AgentWizardController";
import isAuth from "../middleware/isAuth";
import requireAgentManager from "../middleware/requireAgentManager";
import multer from "multer";
import { RequestHandler } from "express";
import AppError from "../errors/AppError";

const uploadTestAttachment = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback: (error: Error | null, acceptFile?: boolean) => void) => {
    const mime = file.mimetype.toLowerCase().split(";")[0];
    const allowed = ["application/pdf", "image/png", "image/jpeg", "image/webp", "audio/webm", "audio/ogg", "audio/wav", "audio/x-wav", "audio/mp4", "audio/mpeg"].includes(mime);
    callback(allowed ? null : new Error("Anexo deve ser PDF, imagem ou áudio compatível."), allowed);
  }
}).single("attachment");
const testAttachmentUpload: RequestHandler = (req, res, next) => uploadTestAttachment(req, res, error => {
  if (!error) return next();
  const message = (error as any).code === "LIMIT_FILE_SIZE"
    ? "O anexo deve ter até 5 MB."
    : String(error.message || "Anexo inválido.");
  return next(new AppError(message, 400));
});


const promptRoutes = Router();

// Assistente de configuracao do agente, tela a tela. Vem ANTES de
// /prompt/:promptId, senao "agent-wizard" seria lido como id de prompt.
promptRoutes.get("/prompt/agent-wizard/steps", isAuth, AgentWizardController.steps);
promptRoutes.post("/prompt/agent-wizard/suggest", isAuth, requireAgentManager, AgentWizardController.suggest);
promptRoutes.post("/prompt/agent-wizard/build", isAuth, requireAgentManager, AgentWizardController.build);

promptRoutes.get("/prompt", isAuth, PromptController.index);
promptRoutes.get("/prompt/tool-policy-impact", isAuth, requireAgentManager, PromptController.toolPolicyImpact);

promptRoutes.post("/prompt", isAuth, requireAgentManager, PromptController.store);
promptRoutes.post("/prompt/test", isAuth, requireAgentManager, testAttachmentUpload, PromptController.test);
promptRoutes.post("/prompt/:promptId/test", isAuth, requireAgentManager, testAttachmentUpload, PromptController.test);
promptRoutes.post("/prompt/:promptId/duplicate", isAuth, requireAgentManager, PromptController.duplicate);
promptRoutes.get("/prompt/:promptId/metrics", isAuth, PromptController.metrics);
promptRoutes.get("/prompt/:promptId/versions", isAuth, PromptController.versions);
promptRoutes.post("/prompt/:promptId/versions/:versionId/restore", isAuth, requireAgentManager, PromptController.restoreVersion);
promptRoutes.patch("/prompt/:promptId/channel-binding/toggle", isAuth, requireAgentManager, PromptController.toggleBinding);

promptRoutes.get("/prompt/:promptId", isAuth, PromptController.show);

promptRoutes.put("/prompt/:promptId", isAuth, requireAgentManager, PromptController.update);

promptRoutes.delete("/prompt/:promptId", isAuth, requireAgentManager, PromptController.remove);

export default promptRoutes;
