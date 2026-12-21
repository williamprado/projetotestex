import { Request, Response } from "express";
import AppError from "../errors/AppError";
import {
  AI_SKILL_CATEGORIES,
  createSkill,
  deleteSkill,
  installSkillTemplate,
  listSkills,
  listSkillTemplates,
  updateSkill
} from "../services/AiOrchestrationService/AiSkillService";

// Habilidades de IA (Agentes > Habilidades & Subagentes).

const ensureAdmin = (req: Request) => {
  if (!["admin", "super"].includes(String(req.user.profile))) {
    throw new AppError("Apenas administradores podem gerenciar habilidades de IA.", 403);
  }
};

const serialize = (skill: any) => ({
  id: skill.id,
  key: skill.key,
  templateKey: skill.templateKey,
  name: skill.name,
  category: skill.category,
  categoryLabel: AI_SKILL_CATEGORIES[skill.category] || skill.category,
  description: skill.description,
  instructions: skill.instructions,
  examples: skill.examples,
  toolNames: skill.toolNames || [],
  scope: skill.scope || [],
  active: skill.active !== false,
  updatedAt: skill.updatedAt
});

export const index = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const scope = req.query.scope ? String(req.query.scope) : undefined;
  const skills = await listSkills(companyId, scope);
  return res.json({ skills: skills.map(serialize), categories: AI_SKILL_CATEGORIES });
};

export const templates = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  return res.json({ templates: await listSkillTemplates(companyId) });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const companyId = Number(req.user.companyId);
  const skill = await createSkill(companyId, req.body || {});
  return res.status(201).json({ skill: serialize(skill) });
};

export const install = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const companyId = Number(req.user.companyId);
  const skill = await installSkillTemplate(companyId, String(req.params.templateKey || ""));
  return res.status(201).json({ skill: serialize(skill) });
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const companyId = Number(req.user.companyId);
  const skill = await updateSkill(companyId, Number(req.params.id), req.body || {});
  return res.json({ skill: serialize(skill) });
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const companyId = Number(req.user.companyId);
  await deleteSkill(companyId, Number(req.params.id));
  return res.json({ ok: true });
};
