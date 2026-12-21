import express from "express";
import * as LeadIntakeWebhookController from "../controllers/LeadIntakeWebhookController";

// Rota pública do webhook de cadastro de lead (sem IA), sem autenticação: o
// token na URL identifica empresa e webhook. Montada no topo de
// routes/index.ts pelo mesmo motivo do webhook do Copiloto: routers montados
// depois aplicam isAuth sem caminho e derrubariam a requisição com 401.
const leadIntakePublicRoutes = express.Router();

leadIntakePublicRoutes.post("/public/lead-intake/:token", LeadIntakeWebhookController.receive);
leadIntakePublicRoutes.get("/public/lead-intake/:token", LeadIntakeWebhookController.receive);

export default leadIntakePublicRoutes;
