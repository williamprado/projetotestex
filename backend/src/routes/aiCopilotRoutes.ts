import express from "express";
import multer from "multer";
import isAuth from "../middleware/isAuth";
import requireCopilotoPlan from "../middleware/requireCopilotoPlan";
import * as AiCopilotController from "../controllers/AiCopilotController";
import * as AiCopilotRoutineController from "../controllers/AiCopilotRoutineController";
import * as AiCopilotChannelController from "../controllers/AiCopilotChannelController";
import * as AiCopilotSettingController from "../controllers/AiCopilotSettingController";
import * as AiCopilotActionController from "../controllers/AiCopilotActionController";
import * as AiCopilotWebhookController from "../controllers/AiCopilotWebhookController";

const aiCopilotRoutes = express.Router();

// Anexo em memória: o serviço grava na pasta pública da empresa.
const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }
});

const recordingUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
aiCopilotRoutes.post("/ai-copilot/transcribe", isAuth, requireCopilotoPlan, recordingUpload.single("file"), AiCopilotController.transcribeRecording);

aiCopilotRoutes.post(
  "/ai-copilot/attachments",
  isAuth,
  requireCopilotoPlan,
  attachmentUpload.single("file"),
  AiCopilotController.uploadAttachment
);

aiCopilotRoutes.get("/ai-copilot/credits", isAuth, requireCopilotoPlan, AiCopilotController.credits);
aiCopilotRoutes.get(
  "/ai-copilot/conversations",
  isAuth,
  requireCopilotoPlan,
  AiCopilotController.listConversations
);
aiCopilotRoutes.get(
  "/ai-copilot/conversations/:conversationId/messages",
  isAuth,
  requireCopilotoPlan,
  AiCopilotController.listMessages
);
aiCopilotRoutes.delete(
  "/ai-copilot/conversations/:conversationId",
  isAuth,
  requireCopilotoPlan,
  AiCopilotController.removeConversation
);
// Organização da lista (fixar/renomear/arquivar) e ações em massa (admin).
aiCopilotRoutes.post(
  "/ai-copilot/conversations/bulk",
  isAuth,
  requireCopilotoPlan,
  AiCopilotController.bulkConversations
);
aiCopilotRoutes.put(
  "/ai-copilot/conversations/:conversationId",
  isAuth,
  requireCopilotoPlan,
  AiCopilotController.updateConversation
);
aiCopilotRoutes.get(
  "/ai-copilot/folders",
  isAuth,
  requireCopilotoPlan,
  AiCopilotController.listFolders
);
aiCopilotRoutes.post(
  "/ai-copilot/folders",
  isAuth,
  requireCopilotoPlan,
  AiCopilotController.createFolder
);
aiCopilotRoutes.put(
  "/ai-copilot/folders/:folderId",
  isAuth,
  requireCopilotoPlan,
  AiCopilotController.updateFolder
);
aiCopilotRoutes.delete(
  "/ai-copilot/folders/:folderId",
  isAuth,
  requireCopilotoPlan,
  AiCopilotController.removeFolder
);
aiCopilotRoutes.put(
  "/ai-copilot/conversations/:conversationId/agents",
  isAuth,
  requireCopilotoPlan,
  AiCopilotController.updateAgents
);
aiCopilotRoutes.post("/ai-copilot/chat", isAuth, requireCopilotoPlan, AiCopilotController.chat);
aiCopilotRoutes.post("/ai-copilot/speech", isAuth, requireCopilotoPlan, AiCopilotController.speakReply);
aiCopilotRoutes.get("/ai-copilot/agents", isAuth, requireCopilotoPlan, AiCopilotController.listAgents);
// Modo autônomo (aprovação automática). Antes vivia em /ai-copilot/settings e
// sombreava as rotas de identidade abaixo (Express usa o primeiro handler).
aiCopilotRoutes.get("/ai-copilot/auto-approve", isAuth, requireCopilotoPlan, AiCopilotController.showSettings);
aiCopilotRoutes.put("/ai-copilot/auto-approve", isAuth, requireCopilotoPlan, AiCopilotController.updateSettings);
aiCopilotRoutes.get("/ai-copilot/memories", isAuth, requireCopilotoPlan, AiCopilotController.memories);
aiCopilotRoutes.delete(
  "/ai-copilot/memories/:memoryId",
  isAuth,
  requireCopilotoPlan,
  AiCopilotController.removeMemory
);

aiCopilotRoutes.get(
  "/ai-copilot/routines",
  isAuth,
  requireCopilotoPlan,
  AiCopilotRoutineController.index
);
aiCopilotRoutes.post(
  "/ai-copilot/routines",
  isAuth,
  requireCopilotoPlan,
  AiCopilotRoutineController.store
);
aiCopilotRoutes.put(
  "/ai-copilot/routines/:routineId",
  isAuth,
  requireCopilotoPlan,
  AiCopilotRoutineController.update
);
aiCopilotRoutes.post(
  "/ai-copilot/routines/:routineId/toggle",
  isAuth,
  requireCopilotoPlan,
  AiCopilotRoutineController.toggle
);
aiCopilotRoutes.post(
  "/ai-copilot/routines/:routineId/run",
  isAuth,
  requireCopilotoPlan,
  AiCopilotRoutineController.runNow
);
aiCopilotRoutes.delete(
  "/ai-copilot/routines/:routineId",
  isAuth,
  requireCopilotoPlan,
  AiCopilotRoutineController.remove
);

aiCopilotRoutes.get(
  "/ai-copilot/conversations/:conversationId/actions",
  isAuth,
  requireCopilotoPlan,
  AiCopilotActionController.listActions
);
aiCopilotRoutes.post(
  "/ai-copilot/actions/:actionId/approve",
  isAuth,
  requireCopilotoPlan,
  AiCopilotActionController.approve
);
aiCopilotRoutes.post(
  "/ai-copilot/actions/:actionId/reject",
  isAuth,
  requireCopilotoPlan,
  AiCopilotActionController.reject
);

aiCopilotRoutes.get(
  "/ai-copilot/mcp-servers",
  isAuth,
  requireCopilotoPlan,
  AiCopilotActionController.listMcpServers
);
aiCopilotRoutes.post(
  "/ai-copilot/mcp-servers",
  isAuth,
  requireCopilotoPlan,
  AiCopilotActionController.storeMcpServer
);
aiCopilotRoutes.put(
  "/ai-copilot/mcp-servers/:serverId",
  isAuth,
  requireCopilotoPlan,
  AiCopilotActionController.updateMcpServer
);
aiCopilotRoutes.delete(
  "/ai-copilot/mcp-servers/:serverId",
  isAuth,
  requireCopilotoPlan,
  AiCopilotActionController.removeMcpServer
);
aiCopilotRoutes.post(
  "/ai-copilot/mcp-servers/:serverId/test",
  isAuth,
  requireCopilotoPlan,
  AiCopilotActionController.testMcpConnection
);

// Identidade do Copiloto (nome, empresa, tratamento, tom, idioma)
aiCopilotRoutes.get(
  "/ai-copilot/settings",
  isAuth,
  requireCopilotoPlan,
  AiCopilotSettingController.show
);
aiCopilotRoutes.put(
  "/ai-copilot/settings",
  isAuth,
  requireCopilotoPlan,
  AiCopilotSettingController.update
);
aiCopilotRoutes.post(
  "/ai-copilot/settings/persona",
  isAuth,
  requireCopilotoPlan,
  AiCopilotSettingController.persona
);

// Canal de conversa do Copiloto (falar com ele por WhatsApp/Instagram/Facebook)
aiCopilotRoutes.get(
  "/ai-copilot/channels",
  isAuth,
  requireCopilotoPlan,
  AiCopilotChannelController.index
);
aiCopilotRoutes.post(
  "/ai-copilot/channels",
  isAuth,
  requireCopilotoPlan,
  AiCopilotChannelController.store
);
aiCopilotRoutes.put(
  "/ai-copilot/channels/:id",
  isAuth,
  requireCopilotoPlan,
  AiCopilotChannelController.update
);
aiCopilotRoutes.delete(
  "/ai-copilot/channels/:id",
  isAuth,
  requireCopilotoPlan,
  AiCopilotChannelController.remove
);

// Webhooks de entrada do Copiloto (Integrações → Webhooks)
aiCopilotRoutes.get("/ai-copilot/webhooks/options", isAuth, requireCopilotoPlan, AiCopilotWebhookController.options);
aiCopilotRoutes.get("/ai-copilot/webhooks", isAuth, requireCopilotoPlan, AiCopilotWebhookController.index);
aiCopilotRoutes.post("/ai-copilot/webhooks", isAuth, requireCopilotoPlan, AiCopilotWebhookController.store);
aiCopilotRoutes.put("/ai-copilot/webhooks/:webhookId", isAuth, requireCopilotoPlan, AiCopilotWebhookController.update);
aiCopilotRoutes.post("/ai-copilot/webhooks/:webhookId/toggle", isAuth, requireCopilotoPlan, AiCopilotWebhookController.toggle);
aiCopilotRoutes.post("/ai-copilot/webhooks/:webhookId/rotate", isAuth, requireCopilotoPlan, AiCopilotWebhookController.rotate);
aiCopilotRoutes.post("/ai-copilot/webhooks/:webhookId/secret", isAuth, requireCopilotoPlan, AiCopilotWebhookController.generateSecret);
aiCopilotRoutes.post("/ai-copilot/webhooks/:webhookId/test", isAuth, requireCopilotoPlan, AiCopilotWebhookController.test);
aiCopilotRoutes.get("/ai-copilot/webhooks/:webhookId/deliveries", isAuth, requireCopilotoPlan, AiCopilotWebhookController.deliveries);
aiCopilotRoutes.delete("/ai-copilot/webhooks/:webhookId", isAuth, requireCopilotoPlan, AiCopilotWebhookController.remove);

// A rota pública /public/copilot-webhook/:token vive em
// copilotWebhookPublicRoutes.ts, montada no topo de routes/index.ts (ver lá).

export default aiCopilotRoutes;
