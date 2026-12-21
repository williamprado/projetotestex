import { Request, Response } from "express";
import { originateVoiceCall } from "../services/VoiceAgentService/OriginateVoiceCallService";
export const store = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId } = req.user;
  const call = await originateVoiceCall({ companyId, userId: Number(userId), agentId: Number(req.body.agentId), didId: Number(req.body.didId), contactListItemId: Number(req.body.contactListItemId), campaignId: req.body.campaignId ? Number(req.body.campaignId) : undefined, idempotencyKey: String(req.body.idempotencyKey || "") });
  return res.status(202).json(call);
};
