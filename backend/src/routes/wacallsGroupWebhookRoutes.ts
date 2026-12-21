import { Router } from "express";
import { createHmac, timingSafeEqual } from "crypto";
import { waGroupWebhookSecret } from "../services/CallProviderServices/WaCallsClient";
import { handleWaCallsGroupEvent } from "../services/CallProviderServices/WaCallsGroupMessageService";
import logger from "../utils/logger";

const routes = Router();
routes.post("/webhook/wacalls/groups", async (req, res) => {
  const { session, event, data } = req.body || {};
  if (
    typeof session !== "string" ||
    typeof event !== "string" ||
    !data ||
    typeof data !== "object"
  )
    return res.status(400).json({ error: "invalid_payload" });
  const secret = waGroupWebhookSecret(session);
  const signature = String(req.headers["x-webhook-signature"] || "");
  const raw = (req as any).rawBody;
  if (!secret || !raw || !/^sha256=[a-f0-9]{64}$/i.test(signature))
    return res.status(401).json({ error: "unauthorized" });
  const expected = createHmac("sha256", secret).update(raw).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature.slice(7), "hex")))
    return res.status(401).json({ error: "unauthorized" });
  try {
    await handleWaCallsGroupEvent(session, event, data);
    return res.status(200).json({ success: true });
  } catch {
    logger.warn(
      `[WaCalls groups] Event processing failed for session ${session}; requesting redelivery.`
    );
    return res.status(503).json({ error: "processing_failed" });
  }
});
export default routes;
