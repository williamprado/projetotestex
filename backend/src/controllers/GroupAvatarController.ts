import { Request, Response } from "express";
import { getGroupAvatar } from "../services/GroupManagementServices/GroupAvatarService";

export const show = async (req: Request, res: Response) => {
  const url = await getGroupAvatar(req.user.companyId, req.query.whatsappId, req.params.jid);
  res.setHeader("Cache-Control", "private, no-store");
  return res.json({ url });
};
export const refresh = async (req: Request, res: Response) => {
  const url = await getGroupAvatar(req.user.companyId, req.query.whatsappId, req.params.jid, true);
  res.setHeader("Cache-Control", "private, no-store");
  return res.json({ url });
};
