import express from "express";
import isAuth from "../middleware/isAuth";
import multer from "multer";
import uploadConfig from "../config/uploadExt";

import * as FlowBuilderController from "../controllers/FlowBuilderController";

const upload = multer(uploadConfig);

const flowBuilder = express.Router();

flowBuilder.post("/flowbuilder", isAuth, FlowBuilderController.createFlow);

flowBuilder.put("/flowbuilder", isAuth, FlowBuilderController.updateFlow);

flowBuilder.delete(
  "/flowbuilder/:idFlow",
  isAuth,
  FlowBuilderController.deleteFlow
);

flowBuilder.get("/flowbuilder", isAuth, FlowBuilderController.myFlows);

flowBuilder.post(
  "/flowbuilder/flow",
  isAuth,
  FlowBuilderController.FlowDataUpdate
);

flowBuilder.post(
  "/flowbuilder/duplicate",
  isAuth,
  FlowBuilderController.FlowDuplicate
);

flowBuilder.get(
  "/flowbuilder/flow/:idFlow",
  isAuth,
  FlowBuilderController.FlowDataGetOne
);

flowBuilder.post(
  "/flowbuilder/img",
  isAuth,
  upload.array("medias"),
  FlowBuilderController.FlowUploadImg
);

flowBuilder.post(
  "/flowbuilder/audio",
  isAuth,
  upload.array("medias"),
  FlowBuilderController.FlowUploadAudio
);

flowBuilder.post(
  "/flowbuilder/content",
  isAuth,
  upload.array('medias'),
  FlowBuilderController.FlowUploadAll
);

flowBuilder.get(
  "/flowbuilder/export/:idFlow",
  isAuth,
  FlowBuilderController.exportFlow
);

flowBuilder.post(
  "/flowbuilder/import",
  isAuth,
  upload.single("file"),
  FlowBuilderController.importFlow
);

flowBuilder.patch(
  "/flowbuilder/:idFlow/toggle-active",
  isAuth,
  FlowBuilderController.toggleFlowActive
);

// Logs de execução — precisa vir ANTES de "/flowbuilder/:idFlow": o Express casa
// rotas na ordem de registro e a rota genérica capturava "executions" como idFlow.
flowBuilder.get(
  "/flowbuilder/executions",
  isAuth,
  FlowBuilderController.listFlowExecutions
);

flowBuilder.get("/flowbuilder/:idFlow", isAuth, FlowBuilderController.flowOne);

flowBuilder.post(
  "/flowbuilder/test/:idFlow",
  isAuth,
  FlowBuilderController.testFlow
);

// Webhook trigger - dispara um fluxo via HTTP POST
flowBuilder.post(
  "/flowbuilder/trigger",
  isAuth,
  FlowBuilderController.triggerFlowWebhook
);

// Save triggers for a flow
flowBuilder.put(
  "/flowbuilder/:idFlow/triggers",
  isAuth,
  FlowBuilderController.saveTriggers
);

// Public HTTP webhook trigger — NO auth (called externally)
flowBuilder.post(
  "/public/flow-webhook/:token",
  FlowBuilderController.publicWebhookTrigger
);

export default flowBuilder;