import { Router } from "express";
import isAuth from "../middleware/isAuth";
import requireWebphonePlan from "../middleware/requireWebphonePlan";
import * as controller from "../controllers/VoiceDashboardController";
const routes = Router();
routes.get("/voice-dashboard", isAuth, requireWebphonePlan, controller.index);
export default routes;
