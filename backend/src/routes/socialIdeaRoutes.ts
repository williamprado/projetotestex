import { Router } from "express";
import isAuth from "../middleware/isAuth";
import * as SocialIdeaController from "../controllers/SocialIdeaController";

// Ideias de conteúdo (módulo Postagens). Prefixo próprio para não colidir
// com /social-posts/:id.
const socialIdeaRoutes = Router();

socialIdeaRoutes.get("/social-ideas", isAuth, SocialIdeaController.index);
socialIdeaRoutes.post("/social-ideas", isAuth, SocialIdeaController.store);
socialIdeaRoutes.post("/social-ideas/generate", isAuth, SocialIdeaController.generate);
socialIdeaRoutes.get("/social-ideas/:id", isAuth, SocialIdeaController.show);
socialIdeaRoutes.put("/social-ideas/:id", isAuth, SocialIdeaController.update);
socialIdeaRoutes.post("/social-ideas/:id/move", isAuth, SocialIdeaController.move);
socialIdeaRoutes.delete("/social-ideas/:id", isAuth, SocialIdeaController.remove);

export default socialIdeaRoutes;
