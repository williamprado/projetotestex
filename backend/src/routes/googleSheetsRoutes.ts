import { Router } from "express";
import { authenticate, authCallback, getAuthStatus, testConnection, executeOperation } from "../controllers/GoogleSheetsController";
import isAuth from "../middleware/isAuth";
import requireAgentManager from "../middleware/requireAgentManager";

const router = Router();

// Autenticação
router.post("/auth", isAuth, requireAgentManager, authenticate);
router.get("/auth/callback", authCallback);
router.get("/auth-status", isAuth, requireAgentManager, getAuthStatus);

// Teste e operações
router.post("/test", isAuth, requireAgentManager, testConnection);
router.post("/execute", isAuth, requireAgentManager, executeOperation);

export default router;
