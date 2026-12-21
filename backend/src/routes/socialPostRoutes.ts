import { Router } from "express";
import multer from "multer";
import isAuth from "../middleware/isAuth";
import * as SocialPostController from "../controllers/SocialPostController";
import * as SocialAnalyticsController from "../controllers/SocialAnalyticsController";
import * as SocialAutomationController from "../controllers/SocialAutomationController";

// Módulo "Postagens": publicação e agendamento nas redes sociais conectadas
// via hub Zernio. A mídia sobe em memória e vai direto para o storage do
// Zernio — nada é gravado no disco do backend.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 }
});

const socialPostRoutes = Router();

socialPostRoutes.get("/social-posts/context", isAuth, SocialPostController.context);
socialPostRoutes.get("/social-posts", isAuth, SocialPostController.index);
socialPostRoutes.post("/social-posts", isAuth, SocialPostController.store);
socialPostRoutes.get("/social-posts/:id", isAuth, SocialPostController.show);
socialPostRoutes.put("/social-posts/:id", isAuth, SocialPostController.update);
socialPostRoutes.delete("/social-posts/:id", isAuth, SocialPostController.remove);

socialPostRoutes.post(
  "/social-posts/media",
  isAuth,
  upload.single("file"),
  SocialPostController.media
);

socialPostRoutes.post("/social-posts/ai", isAuth, SocialPostController.generate);

// Análise de desempenho (publicações e inbox) + insights da IA do sistema
socialPostRoutes.get(
  "/social-analytics/posting",
  isAuth,
  SocialAnalyticsController.posting
);
socialPostRoutes.get(
  "/social-analytics/inbox",
  isAuth,
  SocialAnalyticsController.inbox
);
socialPostRoutes.get(
  "/social-analytics/credits",
  isAuth,
  SocialAnalyticsController.credits
);
socialPostRoutes.post(
  "/social-analytics/insights",
  isAuth,
  SocialAnalyticsController.insights
);

// Automações de comentário ("comenta AQUI que eu te mando")
socialPostRoutes.get(
  "/social-automations",
  isAuth,
  SocialAutomationController.index
);
socialPostRoutes.post(
  "/social-automations",
  isAuth,
  SocialAutomationController.store
);
socialPostRoutes.patch(
  "/social-automations/:id",
  isAuth,
  SocialAutomationController.update
);
socialPostRoutes.delete(
  "/social-automations/:id",
  isAuth,
  SocialAutomationController.remove
);
socialPostRoutes.get(
  "/social-automations/:id/logs",
  isAuth,
  SocialAutomationController.logs
);

export default socialPostRoutes;
