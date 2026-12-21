import express from "express";
import isAuth from "../middleware/isAuth";
import * as AIAnalyticsController from "../controllers/AIAnalyticsController";

const aiAnalyticsRoutes = express.Router();

aiAnalyticsRoutes.get("/ai-analytics/workspace", isAuth, AIAnalyticsController.workspaceAnalytics);
aiAnalyticsRoutes.get("/ai-analytics/superadmin", isAuth, AIAnalyticsController.superAdminAnalytics);

export default aiAnalyticsRoutes;
