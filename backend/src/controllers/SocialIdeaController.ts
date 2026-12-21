import { Request, Response } from "express";
import * as Yup from "yup";
import { Op } from "sequelize";
import AppError from "../errors/AppError";
import SocialIdea, { SOCIAL_IDEA_STATUSES, SocialIdeaLink } from "../models/SocialIdea";
import SocialPost from "../models/SocialPost";
import User from "../models/User";
import { normalizeSafeUrl } from "../helpers/normalizeSafeUrl";
import { generateSocialIdeaContent } from "../services/SocialIdeaService/GenerateSocialIdeaContentService";

// Ideias de conteúdo do módulo Postagens. Toda leitura e escrita é escopada
// pelo companyId do token; nenhum campo do corpo é espalhado direto no
// modelo (só os campos conhecidos, depois de validados e saneados).

const PLATFORMS = ["instagram", "facebook", "tiktok", "linkedin", "youtube", "threads", "twitter", "pinterest", "bluesky", "reddit", "telegram", "whatsapp"];
const FORMATS = ["post", "story", "reel", "carousel"];
const MAX_LINKS = 10;
const MAX_TAGS = 10;

const sanitizeText = (value: unknown, max: number) =>
  String(value ?? "")
    .replace(/\u0000/g, "")
    .trim()
    .slice(0, max);

const sanitizeStringList = (value: unknown, allowed: string[] | null, max: number): string[] => {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    const text = sanitizeText(item, 40).toLowerCase();
    if (!text || seen.has(text)) continue;
    if (allowed && !allowed.includes(text)) continue;
    seen.add(text);
    result.push(text);
    if (result.length >= max) break;
  }
  return result;
};

// Links de referência: só http(s), com rótulo curto. Link inválido é
// rejeitado com erro claro em vez de ser salvo "como está".
const sanitizeLinks = (value: unknown): SocialIdeaLink[] => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new AppError("Links de referência inválidos.", 400);
  const result: SocialIdeaLink[] = [];
  for (const item of value.slice(0, MAX_LINKS)) {
    const rawUrl = typeof item === "string" ? item : item?.url;
    const url = normalizeSafeUrl(rawUrl);
    if (!url) {
      throw new AppError(`Link de referência inválido: "${sanitizeText(rawUrl, 80)}". Use um endereço http(s) completo.`, 400);
    }
    const label = sanitizeText(typeof item === "string" ? "" : item?.label, 120);
    result.push({ url, label });
  }
  return result;
};

const ideaSchema = Yup.object().shape({
  title: Yup.string().trim().min(2, "Dê um título à ideia.").max(200).required("Dê um título à ideia."),
  summary: Yup.string().max(5000).nullable(),
  content: Yup.string().max(20000).nullable(),
  contentFormat: Yup.mixed().oneOf(FORMATS).nullable(),
  status: Yup.mixed().oneOf(SOCIAL_IDEA_STATUSES as unknown as string[]).nullable(),
  aiGenerated: Yup.boolean().nullable(),
  socialPostId: Yup.number().integer().positive().nullable()
});

const validate = async (schema: Yup.AnySchema, payload: unknown) => {
  try {
    await schema.validate(payload, { abortEarly: false, stripUnknown: true });
  } catch (err: any) {
    throw new AppError(err?.errors?.[0] || err?.message || "Dados inválidos.", 400);
  }
};

const findOrFail = async (id: unknown, companyId: number): Promise<SocialIdea> => {
  const ideaId = parseInt(String(id ?? ""), 10);
  if (!ideaId) throw new AppError("Ideia não encontrada.", 404);
  const idea = await SocialIdea.findOne({
    where: { id: ideaId, companyId },
    include: [{ model: User, attributes: ["id", "name"], required: false }]
  });
  if (!idea) throw new AppError("Ideia não encontrada.", 404);
  return idea;
};

const serialize = (idea: SocialIdea) => ({
  id: idea.id,
  title: idea.title,
  summary: idea.summary || "",
  content: idea.content || "",
  platforms: Array.isArray(idea.platforms) ? idea.platforms : [],
  contentFormat: idea.contentFormat || "post",
  status: idea.status,
  links: Array.isArray(idea.links) ? idea.links : [],
  tags: Array.isArray(idea.tags) ? idea.tags : [],
  order: idea.order,
  aiGenerated: Boolean(idea.aiGenerated),
  socialPostId: idea.socialPostId || null,
  user: idea.user ? { id: idea.user.id, name: idea.user.name } : null,
  createdAt: idea.createdAt,
  updatedAt: idea.updatedAt
});

// Confere que a publicação vinculada é desta empresa (id vindo do cliente).
const resolveSocialPostId = async (companyId: number, value: unknown): Promise<number | null> => {
  if (value === undefined || value === null || value === "") return null;
  const postId = parseInt(String(value), 10);
  if (!postId) throw new AppError("Publicação vinculada inválida.", 400);
  const post = await SocialPost.findOne({ where: { id: postId, companyId }, attributes: ["id"] });
  if (!post) throw new AppError("Publicação vinculada não encontrada nesta empresa.", 404);
  return post.id;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const status = sanitizeText(req.query.status, 20);
  const search = sanitizeText(req.query.searchParam, 120);

  const where: any = { companyId };
  if ((SOCIAL_IDEA_STATUSES as unknown as string[]).includes(status)) where.status = status;
  if (search) {
    const like = `%${search.replace(/[%_]/g, "\\$&")}%`;
    where[Op.or] = [
      { title: { [Op.iLike]: like } },
      { summary: { [Op.iLike]: like } },
      { content: { [Op.iLike]: like } }
    ];
  }

  const ideas = await SocialIdea.findAll({
    where,
    include: [{ model: User, attributes: ["id", "name"], required: false }],
    order: [["status", "ASC"], ["order", "ASC"], ["id", "DESC"]],
    limit: 500
  });

  return res.json({ ideas: ideas.map(serialize) });
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const idea = await findOrFail(req.params.id, companyId);
  return res.json(serialize(idea));
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId } = req.user;
  const body = req.body || {};
  await validate(ideaSchema, body);

  const status = (SOCIAL_IDEA_STATUSES as unknown as string[]).includes(String(body.status))
    ? String(body.status)
    : "elaboracao";

  // Nova ideia entra no fim da coluna
  const last = await (SocialIdea.max("order", { where: { companyId, status } }) as unknown as Promise<number>);
  const order = Number.isFinite(Number(last)) ? Number(last) + 1 : 0;

  const idea = await SocialIdea.create({
    companyId,
    userId: Number(userId) || null,
    title: sanitizeText(body.title, 200),
    summary: sanitizeText(body.summary, 5000),
    content: sanitizeText(body.content, 20000),
    platforms: sanitizeStringList(body.platforms, PLATFORMS, PLATFORMS.length),
    contentFormat: FORMATS.includes(String(body.contentFormat)) ? String(body.contentFormat) : "post",
    status,
    links: sanitizeLinks(body.links),
    tags: sanitizeStringList(body.tags, null, MAX_TAGS),
    order,
    aiGenerated: Boolean(body.aiGenerated),
    socialPostId: await resolveSocialPostId(companyId, body.socialPostId)
  } as any);

  const created = await findOrFail(idea.id, companyId);
  return res.status(201).json(serialize(created));
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const idea = await findOrFail(req.params.id, companyId);
  const body = req.body || {};
  await validate(ideaSchema.shape({ title: Yup.string().trim().min(2).max(200).nullable() }), body);

  const changes: Record<string, any> = {};
  if (body.title !== undefined) changes.title = sanitizeText(body.title, 200) || idea.title;
  if (body.summary !== undefined) changes.summary = sanitizeText(body.summary, 5000);
  if (body.content !== undefined) changes.content = sanitizeText(body.content, 20000);
  if (body.platforms !== undefined) changes.platforms = sanitizeStringList(body.platforms, PLATFORMS, PLATFORMS.length);
  if (body.contentFormat !== undefined && FORMATS.includes(String(body.contentFormat))) changes.contentFormat = String(body.contentFormat);
  if (body.links !== undefined) changes.links = sanitizeLinks(body.links);
  if (body.tags !== undefined) changes.tags = sanitizeStringList(body.tags, null, MAX_TAGS);
  if (body.aiGenerated !== undefined) changes.aiGenerated = Boolean(body.aiGenerated);
  if (body.socialPostId !== undefined) changes.socialPostId = await resolveSocialPostId(companyId, body.socialPostId);
  if (body.status !== undefined && (SOCIAL_IDEA_STATUSES as unknown as string[]).includes(String(body.status)) && body.status !== idea.status) {
    changes.status = String(body.status);
    const last = await (SocialIdea.max("order", { where: { companyId, status: changes.status } }) as unknown as Promise<number>);
    changes.order = Number.isFinite(Number(last)) ? Number(last) + 1 : 0;
  }

  if (Object.keys(changes).length) await idea.update(changes);
  const fresh = await findOrFail(idea.id, companyId);
  return res.json(serialize(fresh));
};

// Kanban: move a ideia para uma etapa/posição. As posições da coluna de
// destino são reescritas em sequência, sempre dentro da empresa.
export const move = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const idea = await findOrFail(req.params.id, companyId);
  const status = String(req.body?.status || idea.status);
  if (!(SOCIAL_IDEA_STATUSES as unknown as string[]).includes(status)) {
    throw new AppError("Etapa inválida.", 400);
  }
  const requested = parseInt(String(req.body?.order ?? ""), 10);

  const siblings = await SocialIdea.findAll({
    where: { companyId, status, id: { [Op.ne]: idea.id } },
    attributes: ["id", "order"],
    order: [["order", "ASC"], ["id", "DESC"]]
  });
  const position = Number.isFinite(requested) ? Math.max(0, Math.min(requested, siblings.length)) : siblings.length;
  const ordered = [...siblings.slice(0, position), idea, ...siblings.slice(position)];

  await Promise.all(
    ordered.map((item, index) =>
      item.id === idea.id
        ? idea.update({ status, order: index })
        : item.order === index
          ? Promise.resolve()
          : SocialIdea.update({ order: index }, { where: { id: item.id, companyId } })
    )
  );

  const fresh = await findOrFail(idea.id, companyId);
  return res.json(serialize(fresh));
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const idea = await findOrFail(req.params.id, companyId);
  await idea.destroy();
  return res.status(204).send();
};

// IA: elabora o conteúdo a partir do trecho da ideia, links e plataformas.
export const generate = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const body = req.body || {};
  const result = await generateSocialIdeaContent({
    companyId,
    title: sanitizeText(body.title, 200),
    summary: sanitizeText(body.summary, 5000),
    currentContent: sanitizeText(body.currentContent, 20000),
    platforms: sanitizeStringList(body.platforms, PLATFORMS, PLATFORMS.length),
    contentFormat: FORMATS.includes(String(body.contentFormat)) ? String(body.contentFormat) : "post",
    tone: sanitizeText(body.tone, 40),
    links: sanitizeLinks(body.links)
  });
  return res.json(result);
};
