import { Router } from "express";
import multer from "multer";
import uploadConfig from "../config/upload";
import * as ScheduledDispatcherController from "../controllers/ScheduledDispatcherController";
import isAuth from "../middleware/isAuth";

const upload = multer(uploadConfig);

const scheduledDispatcherRoutes = Router();

scheduledDispatcherRoutes.get(
  "/scheduled-dispatchers",
  isAuth,
  ScheduledDispatcherController.index
);

scheduledDispatcherRoutes.get(
  "/scheduled-dispatchers/:id",
  isAuth,
  ScheduledDispatcherController.show
);

scheduledDispatcherRoutes.post(
  "/scheduled-dispatchers",
  isAuth,
  upload.single("media"),
  ScheduledDispatcherController.store
);

scheduledDispatcherRoutes.post(
  "/scheduled-dispatchers/test",
  isAuth,
  upload.single("media"),
  ScheduledDispatcherController.test
);

scheduledDispatcherRoutes.put(
  "/scheduled-dispatchers/:id",
  isAuth,
  upload.single("media"),
  ScheduledDispatcherController.update
);

scheduledDispatcherRoutes.patch(
  "/scheduled-dispatchers/:id/toggle",
  isAuth,
  ScheduledDispatcherController.toggle
);

scheduledDispatcherRoutes.delete(
  "/scheduled-dispatchers/:id",
  isAuth,
  ScheduledDispatcherController.remove
);

export default scheduledDispatcherRoutes;
