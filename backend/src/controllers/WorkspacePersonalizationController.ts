import { Request, Response } from "express";
import User from "../models/User";
import {
  buildMenuPreferencesResponse,
  getCompanyMenuPreferences,
  getUserSidebarOrder,
  saveCompanyMenuPreferences,
  saveUserSidebarOrder
} from "../services/WorkspaceMenuPreferenceService";
import logger from "../utils/logger";

// Superadmin recebe também as opções superOnly (grupo Superadmin) para
// personalizar as ferramentas administrativas exclusivas dele.
const isSuperRequest = async (req: Request): Promise<boolean> => {
  if (req.user.profile === "super") return true;
  const user = await User.findByPk(req.user.id, { attributes: ["super"] });
  return Boolean(user?.super);
};

// A ordem pessoal do menu lateral nunca deve derrubar o carregamento das
// preferências da empresa: se a tabela ainda não existir (migration
// pendente), respondemos com ordem padrão e registramos o erro.
const safeGetSidebarOrder = async (companyId: number, userId: number): Promise<unknown> => {
  try {
    return await getUserSidebarOrder(companyId, userId);
  } catch (err) {
    logger.error(`[WorkspacePersonalization] sidebar load failed companyId=${companyId} userId=${userId}`);
    return [];
  }
};

export const showMenuPreferences = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id } = req.user;
  const userId = Number(id);
  const [menus, sidebarOrder] = await Promise.all([
    getCompanyMenuPreferences(companyId),
    safeGetSidebarOrder(companyId, userId)
  ]);

  return res.json({
    ...buildMenuPreferencesResponse(menus, await isSuperRequest(req)),
    sidebarOrder
  });
};

export const updateMenuPreferences = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id } = req.user;
  const userId = Number(id);
  const menus = await saveCompanyMenuPreferences(companyId, req.body?.menus);

  return res.json({
    ...buildMenuPreferencesResponse(menus, await isSuperRequest(req)),
    sidebarOrder: await safeGetSidebarOrder(companyId, userId)
  });
};

// PUT /workspace/sidebar-order { order: string[] } — lista vazia restaura o padrão.
export const updateSidebarOrder = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id } = req.user;
  const userId = Number(id);
  const payload = req.body?.order;

  if (payload !== undefined && !Array.isArray(payload) && (typeof payload !== "object" || !Array.isArray(payload?.groups))) {
    return res.status(400).json({ error: "ERR_SIDEBAR_ORDER_INVALID", message: "Envie 'order' como lista legada ou layout de grupos." });
  }

  try {
    const sidebarOrder = await saveUserSidebarOrder(companyId, userId, payload || []);
    return res.json({ sidebarOrder });
  } catch (err) {
    logger.error(`[WorkspacePersonalization] sidebar save failed companyId=${companyId} userId=${userId}`);
    return res.status(500).json({ error: "ERR_SIDEBAR_ORDER_SAVE", message: "Não foi possível salvar a ordem do menu lateral." });
  }
};
