import express from "express";
import isAuth from "../middleware/isAuth";

import * as CampaignController from "../controllers/CampaignController";
import * as CampaignAIController from "../controllers/CampaignAIController";
import multer from "multer";
import uploadConfig from "../config/upload";
import * as VoiceCampaignController from "../controllers/VoiceCampaignController";
import requireWebphonePlan from "../middleware/requireWebphonePlan";

const upload = multer(uploadConfig);

const routes = express.Router();

routes.get("/voice-campaigns", isAuth, requireWebphonePlan, VoiceCampaignController.index);
routes.post("/voice-campaigns", isAuth, requireWebphonePlan, VoiceCampaignController.store);
routes.put("/voice-campaigns/:id", isAuth, requireWebphonePlan, VoiceCampaignController.update);
routes.post("/voice-campaigns/:id/status", isAuth, requireWebphonePlan, VoiceCampaignController.changeStatus);
routes.get("/voice-campaigns/:id/attempts", isAuth, requireWebphonePlan, VoiceCampaignController.attempts);

routes.post("/campaigns/ai/generate-variations", isAuth, CampaignAIController.generateVariations);
routes.get("/campaigns/ai/credit-status", isAuth, CampaignAIController.getCreditStatus);

routes.get("/campaigns/list", isAuth, CampaignController.findList);
routes.get("/campaigns/analytics/overview", isAuth, CampaignController.analyticsOverview);
routes.get("/campaigns", isAuth, CampaignController.index);
routes.get("/campaigns/:id", isAuth, CampaignController.show);
routes.post("/campaigns", isAuth, CampaignController.store);
routes.put("/campaigns/:id", isAuth, CampaignController.update);
routes.post("/campaigns/bulk-delete", isAuth, CampaignController.bulkRemove);
routes.delete("/campaigns/:id", isAuth, CampaignController.remove);
routes.post("/campaigns/:id/cancel", isAuth, CampaignController.cancel);
routes.post("/campaigns/:id/restart", isAuth, CampaignController.restart);
routes.post("/campaigns/:id/media-upload", isAuth, upload.array("file"), CampaignController.mediaUpload);
routes.delete("/campaigns/:id/media-upload", isAuth, CampaignController.deleteMedia);

export default routes;
