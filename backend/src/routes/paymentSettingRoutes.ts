import { Router } from "express";
import isAuth from "../middleware/isAuth";
import * as CompanyPaymentSettingsController from "../controllers/CompanyPaymentSettingsController";
import { infinitePayCheck } from "../controllers/PaymentGatewayWebhookController";

const paymentSettingRoutes = Router();

// Fallback ao webhook da InfinitePay: consulta ativa de status da fatura
paymentSettingRoutes.post(
  "/payment-settings/infinitepay/check",
  isAuth,
  infinitePayCheck
);

paymentSettingRoutes.get(
  "/payment-settings",
  isAuth,
  CompanyPaymentSettingsController.index
);

paymentSettingRoutes.post(
  "/payment-settings",
  isAuth,
  CompanyPaymentSettingsController.upsert
);

paymentSettingRoutes.put(
  "/payment-settings/:id",
  isAuth,
  CompanyPaymentSettingsController.upsert
);

paymentSettingRoutes.delete(
  "/payment-settings/:id",
  isAuth,
  CompanyPaymentSettingsController.remove
);

export default paymentSettingRoutes;
