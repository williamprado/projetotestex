import { Request, Response } from "express";
import AppError from "../errors/AppError";
import UserSchedule from "../models/UserSchedule";
import MediaFile from "../models/MediaFile";
import {
  AI_SUBAGENT_TYPES,
  SUPPORTED_LANGUAGES,
  createSubagent,
  deleteSubagent,
  listSubagents,
  updateSubagent
} from "../services/AiOrchestrationService/AiSubagentService";
import { COPILOT_TOOLS } from "../services/AiCopilotService/AiCopilotTools";

// Subagentes de IA (Agentes > Habilidades & Subagentes).

const ensureAdmin = (req: Request) => {
  if (!["admin", "super"].includes(String(req.user.profile))) {
    throw new AppError("Apenas administradores podem gerenciar subagentes de IA.", 403);
  }
};

const serialize = async (subagent: any, companyId: number) => {
  const config = subagent.config || {};
  let mediaItems = config.items;
  if (subagent.type === "media" && Array.isArray(config.items) && config.items.length) {
    const files: any[] = await MediaFile.findAll({
      where: { id: config.items.map((item: any) => Number(item.mediaFileId)), companyId } as any,
      attributes: ["id", "originalName", "customName", "mimeType", "storagePath"]
    }).catch(() => [] as any[]);
    const byId = new Map(files.map((file: any) => [file.id, file]));
    mediaItems = config.items.map((item: any) => {
      const file: any = byId.get(item.mediaFileId);
      return { ...item, fileName: file?.customName || file?.originalName || null, mimeType: file?.mimeType || null };
    });
  }
  return {
    id: subagent.id,
    key: subagent.key,
    type: subagent.type,
    typeLabel: AI_SUBAGENT_TYPES[subagent.type as keyof typeof AI_SUBAGENT_TYPES]?.name || subagent.type,
    name: subagent.name,
    description: subagent.description,
    instructions: subagent.instructions,
    config: subagent.type === "media" ? { ...config, items: mediaItems } : config,
    toolNames: subagent.toolNames || [],
    scope: subagent.scope || [],
    active: subagent.active !== false,
    order: subagent.order || 0,
    updatedAt: subagent.updatedAt
  };
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const scope = req.query.scope ? String(req.query.scope) : undefined;
  const rows = await listSubagents(companyId, scope);
  const subagents = await Promise.all(rows.map(row => serialize(row, companyId)));
  return res.json({ subagents });
};

// Metadados para a tela: tipos, idiomas, agendas da empresa e ferramentas
// de leitura do Copiloto (para subagentes personalizados).
export const meta = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const schedules = await UserSchedule.findAll({
    where: { companyId, active: true },
    attributes: ["id", "name"],
    order: [["name", "ASC"]]
  }).catch(() => []);
  const copilotTools = COPILOT_TOOLS.filter(tool => tool.name.startsWith("get_") || tool.name.startsWith("search_")).map(
    tool => ({ name: tool.name, description: tool.description })
  );
  return res.json({
    types: Object.entries(AI_SUBAGENT_TYPES).map(([key, value]) => ({ key, ...value })),
    languages: Object.entries(SUPPORTED_LANGUAGES).map(([key, name]) => ({ key, name })),
    schedules: schedules.map((item: any) => ({ id: item.id, name: item.name })),
    copilotTools
  });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const companyId = Number(req.user.companyId);
  const subagent = await createSubagent(companyId, req.body || {});
  return res.status(201).json({ subagent: await serialize(subagent, companyId) });
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const companyId = Number(req.user.companyId);
  const subagent = await updateSubagent(companyId, Number(req.params.id), req.body || {});
  return res.json({ subagent: await serialize(subagent, companyId) });
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  ensureAdmin(req);
  const companyId = Number(req.user.companyId);
  await deleteSubagent(companyId, Number(req.params.id));
  return res.json({ ok: true });
};
