import { Router } from "express";
import isAuth from "../middleware/isAuth";
import * as SaasAdminController from "../controllers/SaasAdminController";
import * as PlanBilling from "../controllers/SaasPlanAdminController";

// Gestão do ecossistema SaaS (somente superadmin; validado no controller)
const saasAdminRoutes = Router();

saasAdminRoutes.get("/saas-admin/overview", isAuth, SaasAdminController.overview);
saasAdminRoutes.get("/saas-admin/companies", isAuth, SaasAdminController.companies);
saasAdminRoutes.get("/saas-admin/companies/:id/billing", isAuth, SaasAdminController.companyBilling);
saasAdminRoutes.post("/saas-admin/invoices/:id/dispatch", isAuth, SaasAdminController.dispatchCharge);
saasAdminRoutes.get("/saas-admin/plan-companies", isAuth, PlanBilling.companies);
saasAdminRoutes.get("/saas-admin/invoices", isAuth, PlanBilling.invoices);
saasAdminRoutes.get("/saas-admin/notification-channels", isAuth, PlanBilling.notificationChannels);
saasAdminRoutes.post("/saas-admin/invoices/:id/settle", isAuth, PlanBilling.settle);
saasAdminRoutes.post("/saas-admin/invoices/:id/cancel", isAuth, PlanBilling.cancel);
saasAdminRoutes.post("/saas-admin/invoices/:id/preview", isAuth, PlanBilling.preview);
saasAdminRoutes.post("/saas-admin/invoices/:id/send", isAuth, PlanBilling.send);

export default saasAdminRoutes;
