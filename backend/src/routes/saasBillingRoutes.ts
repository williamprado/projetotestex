import { Router } from "express";
import isAuth from "../middleware/isAuth";
import * as SaasBillingController from "../controllers/SaasBillingController";

const saasBillingRoutes = Router();

// Cliente (Meu Plano)
saasBillingRoutes.get("/saas-billing/summary", isAuth, SaasBillingController.summary);
saasBillingRoutes.post("/saas-billing/invoices/:id/checkout", isAuth, SaasBillingController.checkout);

// Superadmin
saasBillingRoutes.get("/saas-billing/gateways", isAuth, SaasBillingController.gateways);
saasBillingRoutes.get("/saas-billing/admin/invoices", isAuth, SaasBillingController.adminInvoices);

export default saasBillingRoutes;
