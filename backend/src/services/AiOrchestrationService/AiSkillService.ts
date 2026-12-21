import { Op } from "sequelize";
import AiSkill from "../../models/AiSkill";
import AppError from "../../errors/AppError";
import { AI_SKILL_CATEGORIES, AI_SKILL_TEMPLATES, getSkillTemplate } from "./AiSkillTemplates";

export type AiScope = "agent" | "copilot";

export interface AiSkillInput {
  key?: string;
  name?: string;
  category?: string;
  description?: string | null;
  instructions?: string;
  examples?: string | null;
  toolNames?: string[];
  scope?: string[];
  active?: boolean;
}

const slugify = (value: string): string =>
  String(value || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || `habilidade-${Date.now()}`;

const normalizeScope = (value: any): AiScope[] => {
  const list = Array.isArray(value) ? value : [];
  const clean = list.filter(item => item === "agent" || item === "copilot") as AiScope[];
  return clean.length ? Array.from(new Set(clean)) : ["agent", "copilot"];
};

const normalizeStringList = (value: any, max = 40): string[] =>
  Array.isArray(value)
    ? Array.from(new Set(value.map(item => String(item || "").trim()).filter(Boolean))).slice(0, max)
    : [];

export const listSkills = async (companyId: number, scope?: string): Promise<AiSkill[]> => {
  const rows = await AiSkill.findAll({ where: { companyId }, order: [["name", "ASC"]] });
  if (!scope) return rows;
  return rows.filter(row => (row.scope || []).includes(scope));
};

const MAX_SKILLS_PER_COMPANY = 100;
const MAX_SKILLS_IN_PROMPT = 20;
const MAX_SKILLS_BLOCK_CHARS = 24000;

const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

const uniqueKey = async (companyId: number, base: string, ignoreId?: number): Promise<string> => {
  let key = base;
  let attempt = 1;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    // eslint-disable-next-line no-await-in-loop
    const existing = await AiSkill.findOne({
      where: { companyId, key, ...(ignoreId ? { id: { [Op.ne]: ignoreId } } : {}) },
      attributes: ["id"]
    });
    if (!existing) return key;
    attempt += 1;
    // Depois de algumas colisões, sufixo aleatório em vez de contar uma a uma.
    key = attempt > 3 ? `${base}-${Date.now().toString(36)}` : `${base}-${attempt}`;
  }
};

export const createSkill = async (companyId: number, input: AiSkillInput): Promise<AiSkill> => {
  const name = String(input.name || "").trim().slice(0, 120);
  const instructions = String(input.instructions || "").trim().slice(0, 6000);
  if (!name) throw new AppError("Informe o nome da habilidade.", 400);
  if (!instructions) throw new AppError("Informe as instruções da habilidade.", 400);
  const category = hasOwn(AI_SKILL_CATEGORIES, String(input.category || "")) ? String(input.category) : "custom";
  const total = await AiSkill.count({ where: { companyId } });
  if (total >= MAX_SKILLS_PER_COMPANY) {
    throw new AppError(`Limite de ${MAX_SKILLS_PER_COMPANY} habilidades por empresa atingido.`, 400);
  }
  const key = await uniqueKey(companyId, slugify(input.key || name));

  return AiSkill.create({
    companyId,
    key,
    templateKey: null,
    name,
    category,
    description: String(input.description || "").trim().slice(0, 500) || null,
    instructions,
    examples: String(input.examples || "").trim().slice(0, 4000) || null,
    toolNames: normalizeStringList(input.toolNames),
    scope: normalizeScope(input.scope),
    active: input.active !== false
  } as any);
};

export const installSkillTemplate = async (companyId: number, templateKey: string): Promise<AiSkill> => {
  const template = getSkillTemplate(templateKey);
  if (!template) throw new AppError("Template de habilidade não encontrado.", 404);

  const existing = await AiSkill.findOne({ where: { companyId, templateKey: template.key } });
  if (existing) return existing;

  const key = await uniqueKey(companyId, template.key);
  return AiSkill.create({
    companyId,
    key,
    templateKey: template.key,
    name: template.name,
    category: template.category,
    description: template.description,
    instructions: template.instructions,
    examples: template.examples || null,
    toolNames: template.toolNames || [],
    scope: template.scope,
    active: true
  } as any);
};

export const updateSkill = async (companyId: number, id: number, input: AiSkillInput): Promise<AiSkill> => {
  const skill = await AiSkill.findOne({ where: { id, companyId } });
  if (!skill) throw new AppError("Habilidade não encontrada.", 404);

  const patch: Record<string, any> = {};
  if (typeof input.name === "string" && input.name.trim()) patch.name = input.name.trim().slice(0, 120);
  if (typeof input.instructions === "string" && input.instructions.trim()) {
    patch.instructions = input.instructions.trim().slice(0, 6000);
  }
  if (typeof input.category === "string") {
    patch.category = hasOwn(AI_SKILL_CATEGORIES, input.category) ? input.category : "custom";
  }
  if (input.description !== undefined) patch.description = String(input.description || "").trim().slice(0, 500) || null;
  if (input.examples !== undefined) patch.examples = String(input.examples || "").trim().slice(0, 4000) || null;
  if (input.toolNames !== undefined) patch.toolNames = normalizeStringList(input.toolNames);
  if (input.scope !== undefined) patch.scope = normalizeScope(input.scope);
  if (typeof input.active === "boolean") patch.active = input.active;
  if (typeof input.key === "string" && input.key.trim()) {
    patch.key = await uniqueKey(companyId, slugify(input.key), skill.id);
  }
  await skill.update(patch);
  return skill;
};

export const deleteSkill = async (companyId: number, id: number): Promise<void> => {
  const skill = await AiSkill.findOne({ where: { id, companyId } });
  if (!skill) throw new AppError("Habilidade não encontrada.", 404);
  await skill.destroy();
};

export const listSkillTemplates = async (companyId: number) => {
  const installed = await AiSkill.findAll({
    where: { companyId, templateKey: { [Op.ne]: null } },
    attributes: ["id", "templateKey"]
  });
  const byTemplate = new Map(installed.map(item => [item.templateKey, item.id]));
  return AI_SKILL_TEMPLATES.map(template => ({
    ...template,
    categoryLabel: AI_SKILL_CATEGORIES[template.category] || template.category,
    installedSkillId: byTemplate.get(template.key) || null
  }));
};

// Bloco de texto das habilidades ativas para o prompt de sistema.
export const buildSkillsBlock = async (
  companyId: number,
  skillIds: Array<number | string> | null | undefined,
  scope: AiScope
): Promise<{ block: string; skills: AiSkill[]; toolNames: string[] }> => {
  const ids = (Array.isArray(skillIds) ? skillIds : [])
    .map(item => Number(item))
    .filter(item => Number.isInteger(item) && item > 0);
  if (!ids.length) return { block: "", skills: [], toolNames: [] };

  const skills = await AiSkill.findAll({
    where: { companyId, id: ids, active: true },
    order: [["name", "ASC"]]
  }).catch(() => [] as AiSkill[]);
  // Teto de habilidades e de tamanho do bloco: o prompt não pode crescer sem
  // limite a cada turno.
  const applicable = skills.filter(skill => (skill.scope || []).includes(scope)).slice(0, MAX_SKILLS_IN_PROMPT);
  if (!applicable.length) return { block: "", skills: [], toolNames: [] };

  let used = 0;
  const sections: string[] = [];
  for (let index = 0; index < applicable.length; index += 1) {
    const skill = applicable[index];
    const lines = [`${index + 1}. ${skill.name}`, skill.instructions.trim()];
    if (skill.examples?.trim()) lines.push(`Exemplos:\n${skill.examples.trim()}`);
    const section = lines.join("\n");
    if (used + section.length > MAX_SKILLS_BLOCK_CHARS) break;
    used += section.length;
    sections.push(section);
  }

  const toolNames = Array.from(new Set(applicable.flatMap(skill => skill.toolNames || [])));

  return {
    block: `\n\n🧩 HABILIDADES ATIVAS (siga cada uma; em conflito, as instruções personalizadas vencem):\n${sections.join("\n\n")}\n`,
    skills: applicable,
    toolNames
  };
};

export { AI_SKILL_CATEGORIES };
