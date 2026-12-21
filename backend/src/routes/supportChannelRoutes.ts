import { Router } from "express";
import isAuth from "../middleware/isAuth";
import User from "../models/User";
import Prompt from "../models/Prompt";
import Queue from "../models/Queue";
import AppError from "../errors/AppError";
import * as support from "../services/SupportChannelServices/SupportChannelService";
import CreatePromptService from "../services/PromptServices/CreatePromptService";
import { removeSupportChannel } from "../services/SupportChannelServices/SupportChannelLifecycle";

const routes = Router();
const origin = (req: any) =>
  String(
    req.headers["x-support-origin"] ||
      req.query.origin ||
      req.headers.origin ||
      ""
  );
// Metadata only. The tenant is resolved from a registered site/product origin,
// never from a visitor-supplied company ID or conversion-page slug.
routes.get("/support-widget/default", async (req, res) => {
  await support.limit(`discovery:${req.ip}`, 60);
  const requestOrigin =
    req.headers.origin || origin(req) || `${req.protocol}://${req.get("host")}`;
  const companyId = await support.hostedSupportCompany(requestOrigin);
  if (!companyId && !support.isProductSupportOrigin(requestOrigin))
    return res.json([]);
  return res.json(
    await support.select(
      'SELECT id,name,"publicId","widgetConfig" FROM "SupportChannels" WHERE "internalGlobal"=true AND enabled=true AND EXISTS(SELECT 1 FROM "Users" u WHERE u."companyId"="SupportChannels"."companyId" AND u.super=true) ORDER BY id LIMIT 10',
      {
        companyId,
        productOrigin: support.isProductSupportOrigin(requestOrigin)
      }
    )
  );
});
routes.post("/support-channels/agents", isAuth, async (req, res) => {
  await support.adminUser(req);
  const { name, prompt } = req.body;
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 100 ||
    typeof prompt !== "string" ||
    !prompt.trim() ||
    prompt.length > 12000
  )
    throw new AppError("Informe nome e instruções válidos para o agente.", 400);
  const agent = await CreatePromptService({
    companyId: req.user.companyId,
    name: name.trim(),
    prompt: prompt.trim(),
    aiUsageMode: "system",
    voice: "texto",
    maxTokens: 500,
    temperature: 0.3,
    maxMessages: 12,
    toolsEnabled: [],
    knowledgeBase: [],
    config: {}
  });
  res.status(201).json({ id: agent.id, name: agent.name });
});
routes.get("/support-channels/resources", isAuth, async (req, res) => {
  await support.adminUser(req);
  const prompts = await Prompt.findAll({
    where: { companyId: req.user.companyId },
    attributes: ["id", "name"]
  });
  const queues = await Queue.findAll({
    where: { companyId: req.user.companyId },
    attributes: ["id", "name"]
  });
  res.json({ prompts, queues });
});
routes.get("/support-channels/available", isAuth, async (req, res) => {
  res.json(
    await support.select(
      'SELECT id,name,"publicId","widgetConfig" FROM "SupportChannels" WHERE "internalGlobal"=true AND enabled=true AND EXISTS(SELECT 1 FROM "Users" u WHERE u."companyId"="SupportChannels"."companyId" AND u.super=true) ORDER BY id',
      { companyId: req.user.companyId }
    )
  );
});
routes.get("/support-channels", isAuth, async (req, res) => {
  await support.adminUser(req);
  res.json(
    await support.select(
      'SELECT * FROM "SupportChannels" WHERE "companyId"=:companyId ORDER BY id',
      { companyId: req.user.companyId }
    )
  );
});
routes.post("/support-channels", isAuth, async (req, res) => {
  const user = await support.adminUser(req);
  res
    .status(201)
    .json(
      await support.saveChannel(
        req.user.companyId,
        req.body,
        undefined,
        Boolean(user.super)
      )
    );
});
routes.put("/support-channels/:id", isAuth, async (req, res) => {
  const user = await support.adminUser(req);
  res.json(
    await support.saveChannel(
      req.user.companyId,
      req.body,
      req.params.id,
      Boolean(user.super)
    )
  );
});
routes.delete("/support-channels/:id", isAuth, async (req, res) => {
  await removeSupportChannel({ companyId: req.user.companyId, userId: req.user.id, id: req.params.id });
  res.sendStatus(204);
});
routes.post(
  "/support-channels/:id/internal-session",
  isAuth,
  async (req, res) => {
    const [channel] = await support.select(
      'SELECT * FROM "SupportChannels" WHERE id=:id AND enabled=true AND "internalGlobal"=true AND EXISTS(SELECT 1 FROM "Users" u WHERE u."companyId"="SupportChannels"."companyId" AND u.super=true)',
      { id: Number(req.params.id) || 0, companyId: req.user.companyId }
    );
    if (!channel) throw new AppError("Canal indisponível.", 404);
    const user = await User.findOne({
      where: { id: req.user.id, companyId: req.user.companyId }
    });
    if (!user) throw new AppError("Usuário não encontrado.", 401);
    await support.limit(`internal:${user.id}`, 10);
    res
      .status(201)
      .json(
        await support.createSession(
          channel,
          user.name,
          await support.internalRequestOrigin(req),
          user
        )
      );
  }
);
routes.get("/support-widget/:publicId/config", async (req, res) => {
  await support.limit(`config:${req.ip}`, 60);
  const channel = await support.publicChannel(req.params.publicId);
  await support.originAllowed(channel, origin(req));
  res.json(support.publicMetadata(channel));
});
routes.post("/support-widget/:publicId/sessions", async (req, res) => {
  const channel = await support.publicChannel(req.params.publicId);
  const allowed = await support.originAllowed(channel, origin(req));
  await support.limit(`session:${channel.id}:${req.ip}`, 10);
  res
    .status(201)
    .json(await support.createSession(channel, req.body.name, allowed));
});
routes.get("/support-widget/:publicId/messages", async (req, res) => {
  const channel = await support.publicChannel(req.params.publicId);
  const session = await support.authenticateSession(
    channel,
    req.headers.authorization,
    origin(req)
  );
  await support.limit(`poll:${session.id}`, 40);
  res.set("Cache-Control", "no-store").json(await support.history(session));
});
routes.post("/support-widget/:publicId/messages", async (req, res) => {
  const channel = await support.publicChannel(req.params.publicId);
  const session = await support.authenticateSession(
    channel,
    req.headers.authorization,
    origin(req)
  );
  await support.limit(`message:${session.id}`, 20);
  await support.limit(`message-channel:${channel.id}`, 120);
  res.json(
    await support.receiveMessage(
      channel,
      session,
      req.body.body,
      req.body.clientId
    )
  );
});
routes.post("/support-widget/:publicId/handoff", async (req, res) => {
  const channel = await support.publicChannel(req.params.publicId);
  const session = await support.authenticateSession(
    channel,
    req.headers.authorization,
    origin(req)
  );
  await support.limit(`handoff:${session.id}`, 10);
  await support.handoff(session);
  res.json({ handoff: true });
});
export default routes;
