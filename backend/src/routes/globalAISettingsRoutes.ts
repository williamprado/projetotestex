import { Router } from "express";
import multer from "multer";
import isAuth from "../middleware/isAuth";
import * as GlobalAISettingsController from "../controllers/GlobalAISettingsController";

const globalAISettingsRoutes = Router();

// Arquivo do chat de teste (PDF, imagem ou áudio) fica em memória.
const testMediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }
});

globalAISettingsRoutes.get("/admin/ai-settings", isAuth, GlobalAISettingsController.show);
globalAISettingsRoutes.put("/admin/ai-settings", isAuth, GlobalAISettingsController.update);
globalAISettingsRoutes.post("/admin/ai-settings/:provider/sync-models", isAuth, GlobalAISettingsController.syncModels);
globalAISettingsRoutes.delete("/admin/ai-settings/:provider/key", isAuth, GlobalAISettingsController.removeProviderKey);
globalAISettingsRoutes.post("/admin/ai-settings/test-chat", isAuth, GlobalAISettingsController.testProviderChat);
globalAISettingsRoutes.post(
  "/admin/ai-settings/test-media",
  isAuth,
  testMediaUpload.single("file"),
  GlobalAISettingsController.testProviderMedia
);
globalAISettingsRoutes.post("/admin/ai-settings/test-speech", isAuth, GlobalAISettingsController.testGlobalSpeech);

// Várias chaves nomeadas por provedor (tela APIs)
globalAISettingsRoutes.get("/admin/ai-settings/keys", isAuth, GlobalAISettingsController.listKeys);
globalAISettingsRoutes.post("/admin/ai-settings/:provider/keys", isAuth, GlobalAISettingsController.storeKey);
globalAISettingsRoutes.put("/admin/ai-settings/keys/:id", isAuth, GlobalAISettingsController.updateKey);
globalAISettingsRoutes.delete("/admin/ai-settings/keys/:id", isAuth, GlobalAISettingsController.destroyKey);
globalAISettingsRoutes.post("/admin/ai-settings/keys/:id/sync-models", isAuth, GlobalAISettingsController.syncKeyModels);

globalAISettingsRoutes.get("/admin/ai/global-webhook", isAuth, GlobalAISettingsController.showGlobalWebhook);
globalAISettingsRoutes.put("/admin/ai/global-webhook", isAuth, GlobalAISettingsController.updateGlobalWebhook);
globalAISettingsRoutes.post("/admin/ai/global-webhook/test", isAuth, GlobalAISettingsController.testWebhook);

export default globalAISettingsRoutes;
