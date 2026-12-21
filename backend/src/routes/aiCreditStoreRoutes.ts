import { Router } from "express";
import isAuth from "../middleware/isAuth";
import * as AiCreditStoreController from "../controllers/AiCreditStoreController";

const aiCreditStoreRoutes = Router();

// Cliente
aiCreditStoreRoutes.get("/ai-credit-store/packages", isAuth, AiCreditStoreController.listPackages);
aiCreditStoreRoutes.get("/ai-credit-store/balance", isAuth, AiCreditStoreController.balance);
aiCreditStoreRoutes.get("/ai-credit-store/purchases", isAuth, AiCreditStoreController.listPurchases);
aiCreditStoreRoutes.post("/ai-credit-store/purchases", isAuth, AiCreditStoreController.storePurchase);

// Superadmin
aiCreditStoreRoutes.get("/ai-credit-store/admin/gateways", isAuth, AiCreditStoreController.listGateways);
aiCreditStoreRoutes.get("/ai-credit-store/admin/packages", isAuth, AiCreditStoreController.listAllPackages);
aiCreditStoreRoutes.post("/ai-credit-store/admin/packages", isAuth, AiCreditStoreController.storePackage);
aiCreditStoreRoutes.put("/ai-credit-store/admin/packages/:id", isAuth, AiCreditStoreController.updatePackage);
aiCreditStoreRoutes.delete("/ai-credit-store/admin/packages/:id", isAuth, AiCreditStoreController.removePackage);
aiCreditStoreRoutes.get("/ai-credit-store/admin/companies", isAuth, AiCreditStoreController.adminCompanies);
aiCreditStoreRoutes.get("/ai-credit-store/admin/companies/:id", isAuth, AiCreditStoreController.adminCompanyDetail);
aiCreditStoreRoutes.post("/ai-credit-store/admin/companies/:id/adjust", isAuth, AiCreditStoreController.adminAdjustCredits);

export default aiCreditStoreRoutes;
