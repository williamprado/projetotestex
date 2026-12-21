import { Router } from "express";
import isAuth from "../middleware/isAuth";
import * as QuickReplyGroupController from "../controllers/QuickReplyGroupController";

const quickReplyGroupRoutes = Router();

quickReplyGroupRoutes.get("/quick-reply-stages", isAuth, QuickReplyGroupController.stages);
quickReplyGroupRoutes.post("/quick-reply-stages", isAuth, QuickReplyGroupController.saveStage);
quickReplyGroupRoutes.put("/quick-reply-stages/sort", isAuth, QuickReplyGroupController.sortStages);
quickReplyGroupRoutes.put("/quick-reply-stages/:id", isAuth, QuickReplyGroupController.saveStage);
quickReplyGroupRoutes.delete("/quick-reply-stages/:id", isAuth, QuickReplyGroupController.removeStage);

quickReplyGroupRoutes.get(
  "/quick-reply-groups",
  isAuth,
  QuickReplyGroupController.index
);
quickReplyGroupRoutes.post(
  "/quick-reply-groups",
  isAuth,
  QuickReplyGroupController.store
);
quickReplyGroupRoutes.put(
  "/quick-reply-groups/sort",
  isAuth,
  QuickReplyGroupController.sort
);
quickReplyGroupRoutes.put(
  "/quick-reply-groups/:id",
  isAuth,
  QuickReplyGroupController.update
);
quickReplyGroupRoutes.delete(
  "/quick-reply-groups/:id",
  isAuth,
  QuickReplyGroupController.remove
);

export default quickReplyGroupRoutes;
