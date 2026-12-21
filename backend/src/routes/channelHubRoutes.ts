import { Router } from "express";
import isAuth from "../middleware/isAuth";
import * as ChannelHubController from "../controllers/ChannelHubController";

const channelHubRoutes = Router();

// Superadmin — módulo "API Canais"
channelHubRoutes.get("/channel-hub/admin", isAuth, ChannelHubController.adminIndex);
channelHubRoutes.post("/channel-hub/admin", isAuth, ChannelHubController.adminUpsert);
channelHubRoutes.delete("/channel-hub/admin/:id", isAuth, ChannelHubController.adminRemove);
channelHubRoutes.get("/channel-hub/admin/webhook-events", isAuth, ChannelHubController.adminWebhookEvents);

// Empresa — aba Canais (plug and play)
channelHubRoutes.get("/channel-hub/my", isAuth, ChannelHubController.myChannels);
channelHubRoutes.post("/channel-hub/connect-link", isAuth, ChannelHubController.connectLink);
channelHubRoutes.post("/channel-hub/disconnect", isAuth, ChannelHubController.disconnect);
channelHubRoutes.post(
  "/channel-hub/sync-connections",
  isAuth,
  ChannelHubController.syncConnections
);
channelHubRoutes.get(
  "/channel-hub/media",
  isAuth,
  ChannelHubController.proxyMedia
);

// Reemissão de mídia do hub. Sem isAuth: serve de origem para <img> e <video>,
// que não mandam cabeçalho de autorização.
channelHubRoutes.get(
  "/hub-media/:messageId/:index",
  ChannelHubController.resolveMedia
);

// Webhook público do Zernio (eventos de contas/mensagens)
channelHubRoutes.post("/webhook/zernio", ChannelHubController.zernioWebhook);
// Alias no plural: URLs cadastradas no Zernio como /webhooks/zernio também chegam.
channelHubRoutes.post("/webhooks/zernio", ChannelHubController.zernioWebhook);

export default channelHubRoutes;
