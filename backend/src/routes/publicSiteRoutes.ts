import { Router } from "express";
import User from "../models/User";
import AppError from "../errors/AppError";
import isAuth from "../middleware/isAuth";
import * as C from "../controllers/PublicSiteController";
import multer from "multer";
import { scope } from "../services/PublicSiteServices/SiteStore";
import { storeAsset } from "../services/PublicSiteServices/SiteAssets";
import { sitemap, seoHtml } from "../services/PublicSiteServices/SiteSeo";
const r = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024, files: 1 }
});
r.get("/public-site/sitemap.xml", async (req, res) =>
  res.type("application/xml").send(await sitemap(req))
);
r.get("/public-site/seo", async (req, res) => res.type("html").send(await seoHtml(req)));
r.post("/site-admin/assets", isAuth, upload.single("asset"), async (req, res) =>
  res.json({ url: await storeAsset(await scope(req), req.file) })
);
r.post("/site-admin/legacy-assets", isAuth, async (req, _res, next) => {
  const user = await User.findByPk(req.user.id);
  if (user?.super !== true) throw new AppError("ERR_NO_PERMISSION", 403);
  next();
}, upload.single("asset"), async (req, res) => {
  if (!["image/png", "image/webp"].includes(req.file?.mimetype)) throw new AppError("Envie PNG ou WebP.", 400);
  res.json({ url: await storeAsset(await scope(req), req.file) });
});
r.get("/site-admin", isAuth, C.adminIndex);
r.get("/site-admin/plans", isAuth, C.adminPlanCatalog);
r.put("/site-admin/identity", isAuth, C.saveSite);
r.post("/site-admin/documents", isAuth, C.saveDocument);
r.put("/site-admin/documents/:id", isAuth, C.saveDocument);
r.post("/site-admin/documents/:id/publish", isAuth, C.publish);
r.post("/site-admin/documents/:id/test-webhook", isAuth, C.testExternal);
r.get("/site-admin/documents/:id/versions", isAuth, C.versions);
r.post("/site-admin/import-legacy", isAuth, C.importLegacy);
r.get("/site-admin/submissions", isAuth, C.submissions);
r.post("/site-admin/submissions/:id/retry", isAuth, C.retry);
r.post("/site-admin/generate", isAuth, C.generate);
r.get("/public-site/root", C.publicRoot);
r.get("/public-site/plans", C.planCatalog);
r.get("/public-site/pages/:kind/:slug", C.publicPage);
r.post("/public-site/submissions/:id", C.submit);
r.get("/public-site/help", C.help);
r.get("/public-site/help/articles/:slug", C.article);
r.post("/public-site/help/articles/:id/feedback", C.feedback);
export default r;
