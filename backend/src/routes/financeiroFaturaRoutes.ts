import { Router } from "express";
import isAuth from "../middleware/isAuth";
import isAdmin from "../middleware/isAdmin";
import * as FinanceiroFaturasController from "../controllers/FinanceiroFaturasController";

const financeiroFaturaRoutes = Router();

financeiroFaturaRoutes.get(
  "/financeiro/faturas",
  isAuth,
  FinanceiroFaturasController.index
);

// Métricas de faturas (deve vir ANTES de /:id para não colidir)
financeiroFaturaRoutes.get(
  "/financeiro/faturas/metricas",
  isAuth,
  FinanceiroFaturasController.metrics
);

// Resumo de cobrancas por fatura (?ids=1,2,3) — antes de /:id
financeiroFaturaRoutes.get(
  "/financeiro/faturas/cobrancas/resumo",
  isAuth,
  FinanceiroFaturasController.chargesSummary
);

financeiroFaturaRoutes.get(
  "/financeiro/faturas/:id",
  isAuth,
  FinanceiroFaturasController.show
);

// Cobranca pelo WhatsApp: historico e envio manual
financeiroFaturaRoutes.get(
  "/financeiro/faturas/:id/cobrancas",
  isAuth,
  FinanceiroFaturasController.listCharges
);

financeiroFaturaRoutes.post(
  "/financeiro/faturas/:id/cobrancas",
  isAuth,
  FinanceiroFaturasController.sendCharge
);

financeiroFaturaRoutes.post(
  "/financeiro/faturas",
  isAuth,
  FinanceiroFaturasController.store
);

financeiroFaturaRoutes.put(
  "/financeiro/faturas/:id",
  isAuth,
  FinanceiroFaturasController.update
);

// Exclusão de fatura: só administradores da empresa.
financeiroFaturaRoutes.delete(
  "/financeiro/faturas/:id",
  isAuth,
  isAdmin,
  FinanceiroFaturasController.remove
);

export default financeiroFaturaRoutes;
