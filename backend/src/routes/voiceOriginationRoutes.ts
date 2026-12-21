import { Router } from "express";
import isAuth from "../middleware/isAuth";
import requireWebphonePlan from "../middleware/requireWebphonePlan";
import * as controller from "../controllers/VoiceOriginationController";
const routes = Router(); routes.post("/voice-calls/originate", isAuth, requireWebphonePlan, controller.store); export default routes;
