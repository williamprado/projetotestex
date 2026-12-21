import { Router } from "express";
import isAuth from "../middleware/isAuth";
import requireCompanyProfileManager from "../middleware/requireCompanyProfileManager";
import * as CompanyProfileController from "../controllers/CompanyProfileController";

// Perfil da empresa e configuração assistida do ecossistema.
const companyProfileRoutes = Router();

// /status vem antes de qualquer rota com parametro para nao disputar caminho.
companyProfileRoutes.get(
  "/company-profile/status",
  isAuth,
  CompanyProfileController.status
);
companyProfileRoutes.get("/company-profile", isAuth, CompanyProfileController.show);
companyProfileRoutes.put("/company-profile", isAuth, requireCompanyProfileManager, CompanyProfileController.update);

companyProfileRoutes.post(
  "/company-profile/blueprint",
  isAuth,
  requireCompanyProfileManager,
  CompanyProfileController.blueprint
);
companyProfileRoutes.post(
  "/company-profile/apply",
  isAuth,
  requireCompanyProfileManager,
  CompanyProfileController.apply
);
companyProfileRoutes.post(
  "/company-profile/dismiss",
  isAuth,
  requireCompanyProfileManager,
  CompanyProfileController.dismiss
);

export default companyProfileRoutes;
