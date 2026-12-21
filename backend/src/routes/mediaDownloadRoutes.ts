import { Router } from "express";
import isAuth from "../middleware/isAuth";
import * as MediaDownloadController from "../controllers/MediaDownloadController";

const mediaDownloadRoutes = Router();

// Download autenticado de mídia: entrega o arquivo como anexo, evitando que o
// navegador abra outra aba (CDNs de WhatsApp/Meta não liberam CORS).
mediaDownloadRoutes.get(
  "/media/download",
  isAuth,
  MediaDownloadController.download
);

export default mediaDownloadRoutes;
