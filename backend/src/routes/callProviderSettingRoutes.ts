import express from "express";
import isAuth from "../middleware/isAuth";
import isAdmin from "../middleware/isAdmin";
import requireWebphonePlan from "../middleware/requireWebphonePlan";
import * as CallProviderSettingsController from "../controllers/CallProviderSettingsController";

const callProviderSettingRoutes = express.Router();

callProviderSettingRoutes.get("/call-providers/settings", isAuth, requireWebphonePlan, CallProviderSettingsController.show);
callProviderSettingRoutes.put("/call-providers/settings", isAuth, isAdmin, requireWebphonePlan, CallProviderSettingsController.update);
callProviderSettingRoutes.post("/call-providers/start", isAuth, requireWebphonePlan, CallProviderSettingsController.start);

// Sinalização WhatsMeow VoIP (proxy do voip-bridge; gates de plano/toggle no controller)
callProviderSettingRoutes.get("/call-providers/whatsmeow/config", isAuth, requireWebphonePlan, CallProviderSettingsController.whatsmeowIceConfig);
callProviderSettingRoutes.post("/call-providers/whatsmeow/:callId/webrtc", isAuth, requireWebphonePlan, CallProviderSettingsController.whatsmeowWebrtc);
callProviderSettingRoutes.post("/call-providers/whatsmeow/:callId/accept", isAuth, requireWebphonePlan, CallProviderSettingsController.whatsmeowAccept);
callProviderSettingRoutes.post("/call-providers/whatsmeow/:callId/reject", isAuth, requireWebphonePlan, CallProviderSettingsController.whatsmeowReject);
callProviderSettingRoutes.post("/call-providers/whatsmeow/:callId/end", isAuth, requireWebphonePlan, CallProviderSettingsController.whatsmeowEnd);

// WaCalls (multi-sessão): pareamento self-service (QR na tela) + chamada.
// pair/logout exigem admin; status/call/webrtc/end são do operador.
callProviderSettingRoutes.post("/call-providers/wacalls/pair", isAuth, isAdmin, requireWebphonePlan, CallProviderSettingsController.wacallsPair);
callProviderSettingRoutes.get("/call-providers/wacalls/connections", isAuth, requireWebphonePlan, CallProviderSettingsController.wacallsConnections);
callProviderSettingRoutes.get("/call-providers/wacalls/connections/:connectionId/messages", isAuth, requireWebphonePlan, CallProviderSettingsController.wacallsMessages);
callProviderSettingRoutes.post("/call-providers/wacalls/connections/:connectionId/messages/:kind", isAuth, requireWebphonePlan, CallProviderSettingsController.wacallsSendMessage);
callProviderSettingRoutes.put("/call-providers/wacalls/connections/:connectionId", isAuth, requireWebphonePlan, CallProviderSettingsController.wacallsRenameConnection);
callProviderSettingRoutes.post("/call-providers/wacalls/connections/:connectionId/pair", isAuth, requireWebphonePlan, CallProviderSettingsController.wacallsConnectionPair);
callProviderSettingRoutes.delete("/call-providers/wacalls/connections/:connectionId", isAuth, requireWebphonePlan, CallProviderSettingsController.wacallsConnectionDelete);
callProviderSettingRoutes.get("/call-providers/wacalls/status", isAuth, requireWebphonePlan, CallProviderSettingsController.wacallsStatus);
callProviderSettingRoutes.post("/call-providers/wacalls/logout", isAuth, isAdmin, requireWebphonePlan, CallProviderSettingsController.wacallsLogout);
callProviderSettingRoutes.post("/call-providers/wacalls/call", isAuth, requireWebphonePlan, CallProviderSettingsController.wacallsCall);
callProviderSettingRoutes.post("/call-providers/wacalls/agent-call", isAuth, requireWebphonePlan, CallProviderSettingsController.wacallsAgentCall);
callProviderSettingRoutes.post("/call-providers/wacalls/incoming/:callId/accept", isAuth, requireWebphonePlan, CallProviderSettingsController.wacallsAcceptIncoming);
callProviderSettingRoutes.post("/call-providers/wacalls/incoming/:callId/reject", isAuth, requireWebphonePlan, CallProviderSettingsController.wacallsRejectIncoming);
callProviderSettingRoutes.post("/call-providers/wacalls/call/:callId/webrtc", isAuth, requireWebphonePlan, CallProviderSettingsController.wacallsWebrtc);
callProviderSettingRoutes.post("/call-providers/wacalls/call/:callId/video/:action", isAuth, requireWebphonePlan, CallProviderSettingsController.wacallsVideoAction);
callProviderSettingRoutes.delete("/call-providers/wacalls/call/:callId", isAuth, requireWebphonePlan, CallProviderSettingsController.wacallsEnd);

export default callProviderSettingRoutes;
