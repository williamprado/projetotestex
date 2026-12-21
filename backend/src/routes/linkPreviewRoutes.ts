import { Router } from "express";
import isAuth from "../middleware/isAuth";
import * as LinkPreviewController from "../controllers/LinkPreviewController";

const linkPreviewRoutes = Router();

linkPreviewRoutes.get("/link-preview", isAuth, LinkPreviewController.show);

export default linkPreviewRoutes;
