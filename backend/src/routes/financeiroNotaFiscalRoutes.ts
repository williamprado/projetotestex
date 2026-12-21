import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import isAuth from "../middleware/isAuth";
import isAdmin from "../middleware/isAdmin";
import AppError from "../errors/AppError";
import uploadConfig from "../config/upload";
import * as FinanceiroNotasFiscaisController from "../controllers/FinanceiroNotasFiscaisController";
import { NOTAS_FOLDER } from "../controllers/FinanceiroNotasFiscaisController";

// Upload dos arquivos da nota (PDF e XML): pasta própria por empresa em
// public/company{id}/notas-fiscais, nome único no disco, só PDF/XML/imagem,
// até 15 MB por arquivo.
const ALLOWED_MIMES = new Set([
  "application/pdf",
  "application/xml",
  "text/xml",
  "application/octet-stream",
  "image/png",
  "image/jpeg"
]);

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const companyId = req.user?.companyId;
    const folder = path.resolve(uploadConfig.directory, `company${companyId}`, NOTAS_FOLDER);
    if (!fs.existsSync(folder)) fs.mkdirSync(folder, { recursive: true });
    cb(null, folder);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase().replace(/[^a-z0-9.]/g, "") || "";
    const base = path
      .basename(file.originalname || "nota", ext)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .substring(0, 60) || "nota";
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}-${base}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024, files: 2 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const extOk = [".pdf", ".xml", ".png", ".jpg", ".jpeg"].includes(ext);
    if (extOk && (ALLOWED_MIMES.has(file.mimetype) || !file.mimetype)) return cb(null, true);
    cb(new AppError("Arquivo inválido: envie PDF, XML ou imagem da nota", 400) as unknown as Error);
  }
});

const notaFiles = upload.fields([
  { name: "pdf", maxCount: 1 },
  { name: "xml", maxCount: 1 }
]);

const financeiroNotaFiscalRoutes = Router();

financeiroNotaFiscalRoutes.get("/financeiro/notas-fiscais", isAuth, FinanceiroNotasFiscaisController.index);
financeiroNotaFiscalRoutes.get("/financeiro/notas-fiscais/config", isAuth, FinanceiroNotasFiscaisController.config);
financeiroNotaFiscalRoutes.get("/financeiro/notas-fiscais/pendentes", isAuth, FinanceiroNotasFiscaisController.pending);
financeiroNotaFiscalRoutes.get("/financeiro/notas-fiscais/metricas", isAuth, FinanceiroNotasFiscaisController.metrics);
financeiroNotaFiscalRoutes.get("/financeiro/notas-fiscais/:id", isAuth, FinanceiroNotasFiscaisController.show);
financeiroNotaFiscalRoutes.post("/financeiro/notas-fiscais", isAuth, notaFiles, FinanceiroNotasFiscaisController.store);
financeiroNotaFiscalRoutes.put("/financeiro/notas-fiscais/:id", isAuth, notaFiles, FinanceiroNotasFiscaisController.update);
// Exclusão de nota fiscal: só administradores da empresa.
financeiroNotaFiscalRoutes.delete("/financeiro/notas-fiscais/:id", isAuth, isAdmin, FinanceiroNotasFiscaisController.remove);

export default financeiroNotaFiscalRoutes;
