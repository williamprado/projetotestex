import AppError from "../../errors/AppError";
import User from "../../models/User";
import TutorialCategory from "../../models/TutorialCategory";

const configuredMaster = Number(process.env.MASTER_TUTORIAL_COMPANY_ID || 1);
export const MASTER_TUTORIAL_COMPANY_ID = Number.isSafeInteger(configuredMaster) && configuredMaster > 0 ? configuredMaster : 1;
export const GUIDE_ACTION_PATHS = ["/contacts", "/contacts/import", "/contatos", "/leads", "/kanban", "/connections", "/queues", "/agentes", "/flowbuilders", "/appointments", "/campaigns", "/campanhas", "/atendimentos", "/painel", "/settings"];
export const positiveGuideId = (value: any): number => {
  if ((typeof value !== "number" && typeof value !== "string") || (typeof value === "string" && !/^[1-9]\d*$/.test(value))) throw new AppError("Identificador inválido.", 400);
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647) throw new AppError("Identificador inválido.", 400);
  return id;
};
export const guideActor = async (requestUser: any, requireSuper = false): Promise<User> => {
  const actor = await User.findOne({ where: { id: positiveGuideId(requestUser?.id), companyId: positiveGuideId(requestUser?.companyId) } });
  if (!actor) throw new AppError("Sessão inválida.", 401);
  if (requireSuper && actor.super !== true) throw new AppError("Apenas o superadmin pode gerenciar o guia de configuração.", 403);
  return actor;
};
const text = (value: any, max: number, required = false): string => {
  if (typeof value !== "string" || value.length > max || (required && !value.trim())) throw new AppError("Texto inválido ou acima do limite permitido.", 400);
  return value.trim();
};
const mediaUrl = (value: any): string => {
  if (value === "" || value === null) return "";
  const input = text(value, 500);
  let parsed: URL;
  try { parsed = new URL(input); } catch (_err) { throw new AppError("Informe uma URL HTTPS válida.", 400); }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || !parsed.hostname.includes(".") || /^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(parsed.hostname) || /\.(local|localhost)$/i.test(parsed.hostname)) throw new AppError("Informe uma URL HTTPS pública válida.", 400);
  return input;
};
export const validateGuideVideo = (input: any, previous?: any): any => {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new AppError("Conteúdo inválido.", 400);
  const patch: any = {};
  for (const [key, max] of [["title", 255], ["description", 300], ["contentText", 12000]] as const) if (input[key] !== undefined) patch[key] = text(input[key] ?? "", max, key === "title");
  for (const key of ["videoUrl", "thumbnailUrl"]) if (input[key] !== undefined) patch[key] = mediaUrl(input[key]);
  if (input.categoryId !== undefined) patch.categoryId = input.categoryId === null || input.categoryId === "" ? null : positiveGuideId(input.categoryId);
  if (input.sortOrder !== undefined) {
    if (!Number.isInteger(input.sortOrder) || input.sortOrder < 0 || input.sortOrder > 100000) throw new AppError("Ordem inválida.", 400);
    patch.sortOrder = input.sortOrder;
  }
  if (input.isActive !== undefined) {
    if (typeof input.isActive !== "boolean") throw new AppError("Situação inválida.", 400);
    patch.isActive = input.isActive;
  }
  if (input.actionPath !== undefined) {
    if (input.actionPath !== "" && input.actionPath !== null && !GUIDE_ACTION_PATHS.includes(input.actionPath)) throw new AppError("Destino do tutorial inválido.", 400);
    patch.actionPath = input.actionPath || null;
  }
  const merged = { ...(previous?.toJSON ? previous.toJSON() : previous || {}), ...patch };
  if (!merged.title || !String(merged.title).trim()) throw new AppError("Título é obrigatório.", 400);
  if (!merged.videoUrl && !merged.contentText && !merged.actionPath) throw new AppError("Informe um vídeo, conteúdo ou destino para o tutorial.", 400);
  return patch;
};
export const validateGuideCategory = (input: any, partial = false): any => {
  const patch: any = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new AppError("Categoria inválida.", 400);
  if (!partial || input.name !== undefined) patch.name = text(input.name, 120, true);
  if (input.description !== undefined) patch.description = text(input.description ?? "", 500);
  if (input.sortOrder !== undefined) {
    if (!Number.isInteger(input.sortOrder) || input.sortOrder < 0 || input.sortOrder > 100000) throw new AppError("Ordem inválida.", 400);
    patch.sortOrder = input.sortOrder;
  }
  return patch;
};
export const ensureGuideCategory = async (categoryId: number | null, transaction?: any): Promise<void> => {
  if (categoryId == null) return;
  if (!await TutorialCategory.findOne({ where: { id: categoryId, companyId: MASTER_TUTORIAL_COMPANY_ID }, transaction })) throw new AppError("Categoria não encontrada no catálogo global.", 400);
};
