import { Router } from "express";
import isAuth from "../middleware/isAuth";
import isAdmin from "../middleware/isAdmin";
import * as FinanceiroContratosController from "../controllers/FinanceiroContratosController";

const financeiroContratoRoutes = Router();

// Rotas fixas antes de /:id
financeiroContratoRoutes.get("/financeiro/contratos/integracao", isAuth, FinanceiroContratosController.integrationStatus);
financeiroContratoRoutes.post("/financeiro/contratos/integracao/testar", isAuth, FinanceiroContratosController.integrationTest);
financeiroContratoRoutes.get("/financeiro/contratos/contratada-padrao", isAuth, FinanceiroContratosController.contratadaDefault);
financeiroContratoRoutes.put("/financeiro/contratos/contratada-padrao", isAuth, FinanceiroContratosController.saveContratadaDefault);
financeiroContratoRoutes.get("/financeiro/contratos/metricas", isAuth, FinanceiroContratosController.metrics);
financeiroContratoRoutes.post("/financeiro/contratos/preview", isAuth, FinanceiroContratosController.previewDraft);

financeiroContratoRoutes.get("/financeiro/contratos", isAuth, FinanceiroContratosController.index);
financeiroContratoRoutes.post("/financeiro/contratos", isAuth, FinanceiroContratosController.store);
financeiroContratoRoutes.get("/financeiro/contratos/:id", isAuth, FinanceiroContratosController.show);
financeiroContratoRoutes.get("/financeiro/contratos/:id/preview", isAuth, FinanceiroContratosController.preview);
financeiroContratoRoutes.put("/financeiro/contratos/:id", isAuth, FinanceiroContratosController.update);
financeiroContratoRoutes.post("/financeiro/contratos/:id/enviar", isAuth, FinanceiroContratosController.send);
financeiroContratoRoutes.post("/financeiro/contratos/:id/sincronizar", isAuth, FinanceiroContratosController.sync);
financeiroContratoRoutes.post("/financeiro/contratos/:id/reenviar", isAuth, FinanceiroContratosController.resend);
// Exclusão de contrato: só administradores da empresa.
financeiroContratoRoutes.delete("/financeiro/contratos/:id", isAuth, isAdmin, FinanceiroContratosController.remove);

export default financeiroContratoRoutes;
