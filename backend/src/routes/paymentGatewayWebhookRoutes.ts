import { Router } from "express";
import {
  asaasWebhook,
  mercadoPagoWebhook,
  infinitePayWebhook
} from "../controllers/PaymentGatewayWebhookController";

const paymentGatewayWebhookRoutes = Router();

paymentGatewayWebhookRoutes.post(
  "/webhook/payments/mercadopago",
  mercadoPagoWebhook
);

paymentGatewayWebhookRoutes.post("/webhook/payments/asaas", asaasWebhook);

paymentGatewayWebhookRoutes.post(
  "/webhook/payments/infinitepay",
  infinitePayWebhook
);

export default paymentGatewayWebhookRoutes;
