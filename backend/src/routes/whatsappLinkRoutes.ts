import express from "express";
import isAuth from "../middleware/isAuth";
import * as WhatsappLinkController from "../controllers/WhatsappLinkController";

const whatsappLinkRoutes = express.Router();

whatsappLinkRoutes.post("/whatsapp-link/parse", isAuth, WhatsappLinkController.parse);
whatsappLinkRoutes.post("/whatsapp-link/resolve", isAuth, WhatsappLinkController.resolve);

export default whatsappLinkRoutes;
