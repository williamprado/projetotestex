import { Router } from "express";
import isAuth from "../middleware/isAuth";
import * as WhatsmeowSessionController from "../controllers/WhatsmeowSessionController";

const whatsmeowSessionRoutes = Router();

whatsmeowSessionRoutes.post(
  "/whatsmeow/:whatsappId/start",
  isAuth,
  WhatsmeowSessionController.start
);
whatsmeowSessionRoutes.get(
  "/whatsmeow/:whatsappId/qr",
  isAuth,
  WhatsmeowSessionController.qr
);
whatsmeowSessionRoutes.get(
  "/whatsmeow/:whatsappId/status",
  isAuth,
  WhatsmeowSessionController.status
);
whatsmeowSessionRoutes.post(
  "/whatsmeow/:whatsappId/logout",
  isAuth,
  WhatsmeowSessionController.logout
);

export default whatsmeowSessionRoutes;
