import express from "express";
import * as AiCopilotWebhookController from "../controllers/AiCopilotWebhookController";

// Rota pública do webhook de entrada do Copiloto, sem autenticação: o token
// na URL identifica empresa e webhook.
//
// Fica num router próprio, montado no topo de routes/index.ts, pelo mesmo
// motivo do webhook do Zernio: alguns routers (slider, profissionais,
// serviços) fazem router.use(isAuth) sem caminho, e isso alcança qualquer
// rota registrada depois deles. Dentro de aiCopilotRoutes (montado depois),
// a requisição do site chegava com 401 ERR_SESSION_EXPIRED.
const copilotWebhookPublicRoutes = express.Router();

copilotWebhookPublicRoutes.post(
  "/public/copilot-webhook/:token",
  AiCopilotWebhookController.receive
);
copilotWebhookPublicRoutes.get(
  "/public/copilot-webhook/:token",
  AiCopilotWebhookController.receive
);

export default copilotWebhookPublicRoutes;
