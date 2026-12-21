import express from "express";
import isAuth from "../middleware/isAuth";
import * as LeadIntakeWebhookController from "../controllers/LeadIntakeWebhookController";

// Rotas autenticadas do webhook de cadastro de lead sem IA (tela do Kanban).
// A rota pública que recebe os dados fica em leadIntakePublicRoutes.
const leadIntakeWebhookRoutes = express.Router();

leadIntakeWebhookRoutes.get("/lead-intake-webhooks/options", isAuth, LeadIntakeWebhookController.options);
leadIntakeWebhookRoutes.post("/lead-intake-webhooks/detect", isAuth, LeadIntakeWebhookController.detect);
leadIntakeWebhookRoutes.get("/lead-intake-webhooks", isAuth, LeadIntakeWebhookController.index);
leadIntakeWebhookRoutes.post("/lead-intake-webhooks", isAuth, LeadIntakeWebhookController.store);
leadIntakeWebhookRoutes.put("/lead-intake-webhooks/:webhookId", isAuth, LeadIntakeWebhookController.update);
leadIntakeWebhookRoutes.delete("/lead-intake-webhooks/:webhookId", isAuth, LeadIntakeWebhookController.remove);
leadIntakeWebhookRoutes.post("/lead-intake-webhooks/:webhookId/toggle", isAuth, LeadIntakeWebhookController.toggle);
leadIntakeWebhookRoutes.post("/lead-intake-webhooks/:webhookId/rotate", isAuth, LeadIntakeWebhookController.rotate);
leadIntakeWebhookRoutes.post("/lead-intake-webhooks/:webhookId/secret", isAuth, LeadIntakeWebhookController.generateSecret);
leadIntakeWebhookRoutes.post("/lead-intake-webhooks/:webhookId/test", isAuth, LeadIntakeWebhookController.test);
leadIntakeWebhookRoutes.get("/lead-intake-webhooks/:webhookId/deliveries", isAuth, LeadIntakeWebhookController.deliveries);

export default leadIntakeWebhookRoutes;
