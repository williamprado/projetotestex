import { Router, Request, Response } from "express";
import HandleWhatsmeowEventService from "../services/WhatsmeowServices/HandleWhatsmeowEventService";
import logger from "../utils/logger";

const whatsmeowWebhookRoutes = Router();

// Webhook de ENTRADA do serviço Go (whatsapp-go-service). Autenticado por
// token compartilhado (WHATSMEOW_WEBHOOK_TOKEN == WEBHOOK_TOKEN do Go).
// Sem token configurado no backend, a rota é rejeitada — nunca aberta.
whatsmeowWebhookRoutes.post(
  "/webhook/whatsmeow",
  async (req: Request, res: Response): Promise<Response> => {
    const expected = process.env.WHATSMEOW_WEBHOOK_TOKEN || "";
    const provided = String(req.headers.authorization || "")
      .replace(/^Bearer\s+/i, "")
      .trim();

    if (!expected || provided !== expected) {
      logger.warn(
        `[WHATSMEOW_WEBHOOK] unauthorized tokenConfigured=${Boolean(expected)}`
      );
      return res.status(401).json({ success: false, error: "unauthorized" });
    }

    const { session, event, data } = req.body || {};
    if (!session || !event) {
      return res.status(400).json({ success: false, error: "invalid_payload" });
    }

    try {
      const result = await HandleWhatsmeowEventService({ session, event, data });
      return res.status(200).json({ success: true, ...result });
    } catch (err: any) {
      logger.error(
        `[WHATSMEOW_WEBHOOK] handler_failed session=${session} event=${event} reason=${err?.message || err}`
      );
      // 200 para o Go não re-tentar em loop; o erro fica no log do backend.
      return res.status(200).json({ success: false, error: err?.message });
    }
  }
);

export default whatsmeowWebhookRoutes;
