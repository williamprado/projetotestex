import { Request, Response } from "express";
import { Op } from "sequelize";
import sequelize from "../database";
import TutorialVideo from "../models/TutorialVideo";
import TutorialCategory from "../models/TutorialCategory";
import TutorialProgress from "../models/TutorialProgress";
import CreateTutorialVideoService from "../services/TutorialVideoServices/CreateTutorialVideoService";
import ListTutorialVideosService from "../services/TutorialVideoServices/ListTutorialVideosService";
import ShowTutorialVideoService from "../services/TutorialVideoServices/ShowTutorialVideoService";
import UpdateTutorialVideoService from "../services/TutorialVideoServices/UpdateTutorialVideoService";
import DeleteTutorialVideoService from "../services/TutorialVideoServices/DeleteTutorialVideoService";
import { MASTER_TUTORIAL_COMPANY_ID, guideActor, positiveGuideId, validateGuideCategory } from "../services/TutorialVideoServices/GuidePolicy";
import AppError from "../errors/AppError";

const categoryWhere = (id?: number) => ({ companyId: MASTER_TUTORIAL_COMPANY_ID, ...(id ? { id } : {}) });

export const store = async (req: Request, res: Response): Promise<Response> => {
  const actor = await guideActor(req.user, true);
  const tutorialVideo = await CreateTutorialVideoService({ ...req.body, companyId: MASTER_TUTORIAL_COMPANY_ID, userId: actor.id });
  return res.status(201).json(tutorialVideo);
};
export const index = async (req: Request, res: Response): Promise<Response> => {
  const actor = await guideActor(req.user);
  const requested = String(req.query.isActive || "true");
  // This used to disclose inactive content to any account passing false.
  if (requested !== "true" && actor.super !== true) throw new AppError("Acesso restrito ao catálogo publicado.", 403);
  if (!["true", "false", "all"].includes(requested)) throw new AppError("Situação inválida.", 400);
  const data = await ListTutorialVideosService({ companyId: MASTER_TUTORIAL_COMPANY_ID,
    searchParam: String(req.query.searchParam || "").slice(0, 100), pageNumber: String(req.query.pageNumber || "1"),
    isActive: requested === "all" ? undefined : requested === "true" });
  return res.json({ ...data, canManage: actor.super === true });
};
export const show = async (req: Request, res: Response): Promise<Response> => {
  const actor = await guideActor(req.user);
  const record = await ShowTutorialVideoService({ id: req.params.tutorialVideoId, companyId: MASTER_TUTORIAL_COMPANY_ID,
    incrementView: req.query.incrementView === "true", includeInactive: actor.super === true });
  return res.json(record);
};
export const update = async (req: Request, res: Response): Promise<Response> => {
  await guideActor(req.user, true);
  return res.json(await UpdateTutorialVideoService({ tutorialVideoData: req.body, tutorialVideoId: req.params.tutorialVideoId, companyId: MASTER_TUTORIAL_COMPANY_ID }));
};
export const remove = async (req: Request, res: Response): Promise<Response> => {
  await guideActor(req.user, true);
  await DeleteTutorialVideoService({ id: req.params.tutorialVideoId, companyId: MASTER_TUTORIAL_COMPANY_ID, hardDelete: req.query.hardDelete === "true" });
  return res.json({ message: "Conteúdo removido com sucesso." });
};

export const categories = async (req: Request, res: Response): Promise<Response> => {
  const actor = await guideActor(req.user);
  const rows = await TutorialCategory.findAll({ where: categoryWhere(), order: [["sortOrder", "ASC"], ["id", "ASC"]], limit: 200 });
  return res.json({ categories: rows, canManage: actor.super === true });
};
export const storeCategory = async (req: Request, res: Response): Promise<Response> => {
  await guideActor(req.user, true);
  const values = validateGuideCategory(req.body);
  if (await TutorialCategory.count({ where: categoryWhere() }) >= 200) throw new AppError("O guia permite até 200 categorias.", 400);
  return res.status(201).json(await TutorialCategory.create({ ...values, companyId: MASTER_TUTORIAL_COMPANY_ID }));
};
export const updateCategory = async (req: Request, res: Response): Promise<Response> => {
  await guideActor(req.user, true);
  const row = await TutorialCategory.findOne({ where: categoryWhere(positiveGuideId(req.params.categoryId)) });
  if (!row) throw new AppError("Categoria não encontrada.", 404);
  return res.json(await row.update(validateGuideCategory(req.body, true)));
};
export const removeCategory = async (req: Request, res: Response): Promise<Response> => {
  await guideActor(req.user, true);
  await sequelize.transaction(async transaction => {
    const row = await TutorialCategory.findOne({ where: categoryWhere(positiveGuideId(req.params.categoryId)), transaction, lock: transaction.LOCK.UPDATE });
    if (!row) throw new AppError("Categoria não encontrada.", 404);
    await TutorialVideo.update({ categoryId: null }, { where: { companyId: MASTER_TUTORIAL_COMPANY_ID, categoryId: row.id }, transaction });
    await row.destroy({ transaction });
  });
  return res.json({ message: "Categoria removida. Os conteúdos foram preservados sem categoria." });
};

export const guide = async (req: Request, res: Response): Promise<Response> => {
  const actor = await guideActor(req.user);
  const page = Math.max(1, Math.min(100000, Number.parseInt(String(req.query.pageNumber || "1"), 10) || 1));
  const scope = { companyId: actor.companyId, userId: actor.id };
  const [categoryRows, result, completedCount] = await Promise.all([
    TutorialCategory.findAll({ where: categoryWhere(), order: [["sortOrder", "ASC"], ["id", "ASC"]], limit: 200 }),
    TutorialVideo.findAndCountAll({ where: { companyId: MASTER_TUTORIAL_COMPANY_ID, isActive: true },
      order: [["sortOrder", "ASC"], ["id", "ASC"]], limit: 100, offset: (page - 1) * 100 }),
    TutorialProgress.count({ where: scope, include: [{ model: TutorialVideo, as: "tutorialVideo", required: true,
      attributes: [], where: { companyId: MASTER_TUTORIAL_COMPANY_ID, isActive: true } }] })
  ]);
  const ids = result.rows.map(row => row.id);
  const completed = ids.length ? await TutorialProgress.findAll({
    where: { ...scope, tutorialVideoId: { [Op.in]: ids } }, attributes: ["tutorialVideoId"]
  }) : [];
  return res.json({ categories: categoryRows, tutorialVideos: result.rows, completedIds: completed.map(row => row.tutorialVideoId),
    completedCount, canManage: actor.super === true, count: result.count, hasMore: page * 100 < result.count });
};
export const progress = async (req: Request, res: Response): Promise<Response> => {
  const actor = await guideActor(req.user);
  if (typeof req.body?.completed !== "boolean") throw new AppError("Informe se o conteúdo foi concluído.", 400);
  const tutorialVideoId = positiveGuideId(req.params.tutorialVideoId);
  await ShowTutorialVideoService({ id: tutorialVideoId, companyId: MASTER_TUTORIAL_COMPANY_ID });
  const where = { companyId: actor.companyId, userId: actor.id, tutorialVideoId };
  if (req.body.completed) await TutorialProgress.findOrCreate({ where, defaults: { ...where, completedAt: new Date() } });
  else await TutorialProgress.destroy({ where });
  return res.json({ tutorialVideoId, completed: req.body.completed });
};
