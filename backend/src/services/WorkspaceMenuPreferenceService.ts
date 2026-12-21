import CompanyWorkspaceMenuPreference from "../models/CompanyWorkspaceMenuPreference";
import UserSidebarMenuOrder from "../models/UserSidebarMenuOrder";
import {
  WORKSPACE_MENU_OPTIONS,
  DEFAULT_WORKSPACE_MENU_LAYOUT,
  WorkspaceMenuGroup,
  WorkspaceMenuOption
} from "../constants/workspaceMenuOptions";

export type MenuPreferencesMap = Record<string, boolean>;

export interface LegacyWorkspacePreference {
  companyId: number;
  userId: number;
  menuKey: string;
  visible: boolean;
  updatedAt: Date | string;
  id?: number;
  userProfile?: string;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const coerceVisible = (value: unknown, fallback: boolean): boolean => {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return fallback;
};

export const normalizeMenuPreferences = (input?: unknown): MenuPreferencesMap => {
  const source = isObject(input) ? input : {};

  return WORKSPACE_MENU_OPTIONS.reduce((acc, option) => {
    const rawValue = Object.prototype.hasOwnProperty.call(source, option.menuKey)
      ? source[option.menuKey]
      : option.defaultVisible;

    acc[option.menuKey] = option.protected
      ? true
      : coerceVisible(rawValue, option.defaultVisible);

    return acc;
  }, {} as MenuPreferencesMap);
};

export const serializeMenuOptions = (
  menus: MenuPreferencesMap
): Array<WorkspaceMenuOption & { visible: boolean }> =>
  WORKSPACE_MENU_OPTIONS.map(option => ({
    ...option,
    visible: menus[option.menuKey] !== false
  }));

export const rowsToMenuMap = (rows: Array<{ menuKey: string; visible: boolean }>): MenuPreferencesMap =>
  rows.reduce((acc, row) => {
    acc[row.menuKey] = Boolean(row.visible);
    return acc;
  }, {} as MenuPreferencesMap);

export const persistCompanyMenuPreferences = async (
  companyId: number,
  menus: MenuPreferencesMap
): Promise<void> => {
  await Promise.all(
    WORKSPACE_MENU_OPTIONS.map(option =>
      CompanyWorkspaceMenuPreference.upsert({
        companyId,
        menuKey: option.menuKey,
        visible: menus[option.menuKey] !== false
      })
    )
  );
};

export const getCompanyMenuPreferences = async (companyId: number): Promise<MenuPreferencesMap> => {
  const saved = await CompanyWorkspaceMenuPreference.findAll({
    where: { companyId },
    attributes: ["menuKey", "visible"]
  });

  const savedMap = rowsToMenuMap(saved);
  const menus = normalizeMenuPreferences(savedMap);
  const shouldRepairSavedState = WORKSPACE_MENU_OPTIONS.some(
    option =>
      !Object.prototype.hasOwnProperty.call(savedMap, option.menuKey) ||
      savedMap[option.menuKey] !== menus[option.menuKey]
  );

  if (shouldRepairSavedState) {
    await persistCompanyMenuPreferences(companyId, menus);
  }

  return menus;
};

export const saveCompanyMenuPreferences = async (
  companyId: number,
  payload: unknown
): Promise<MenuPreferencesMap> => {
  const menus = normalizeMenuPreferences(payload);
  await persistCompanyMenuPreferences(companyId, menus);
  return menus;
};

export const buildMenuPreferencesResponse = (
  menus: MenuPreferencesMap,
  includeSuperOnly: boolean = false
) => ({
  menus,
  // Opções superOnly (grupo Superadmin) só aparecem para o superadmin
  options: serializeMenuOptions(menus).filter(
    option => includeSuperOnly || !option.superOnly
  )
});

export const pickLegacyMenuPreferencesForMigration = (
  rows: LegacyWorkspacePreference[]
): MenuPreferencesMap => {
  const grouped = rows.reduce((acc, row) => {
    if (!acc[row.menuKey]) acc[row.menuKey] = [];
    acc[row.menuKey].push(row);
    return acc;
  }, {} as Record<string, LegacyWorkspacePreference[]>);

  const selected = Object.entries(grouped).reduce((acc, [menuKey, candidates]) => {
    const sorted = [...candidates].sort((a, b) => {
      const aAdmin = a.userProfile === "admin" || a.userProfile === "super" ? 0 : 1;
      const bAdmin = b.userProfile === "admin" || b.userProfile === "super" ? 0 : 1;
      if (aAdmin !== bAdmin) return aAdmin - bAdmin;

      const bTime = new Date(b.updatedAt).getTime();
      const aTime = new Date(a.updatedAt).getTime();
      if (bTime !== aTime) return bTime - aTime;

      return (b.id || 0) - (a.id || 0);
    });

    acc[menuKey] = sorted[0]?.visible;
    return acc;
  }, {} as Record<string, boolean>);

  return normalizeMenuPreferences(selected);
};

// ── Ordem pessoal do menu lateral ─────────────────────────────────────────
// Cada usuário pode arrastar os itens do menu lateral; a ordem é uma lista
// de chaves (menuKey ou slug do título) na sequência escolhida. Chaves
// desconhecidas são ignoradas no frontend, então versões novas do menu não
// quebram uma ordem salva antiga.

export const SIDEBAR_ORDER_MAX_ITEMS = 150;
export const SIDEBAR_LAYOUT_MAX_GROUPS = 30;
const SIDEBAR_KEY_PATTERN = /^[a-z0-9][a-z0-9_\-:.]{0,79}$/i;

export const normalizeSidebarOrder = (input: unknown): string[] => {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const key = raw.trim();
    if (!SIDEBAR_KEY_PATTERN.test(key) || seen.has(key)) continue;
    seen.add(key);
    result.push(key);
    if (result.length >= SIDEBAR_ORDER_MAX_ITEMS) break;
  }
  return result;
};

export interface SidebarLayout { version: 2; groups: WorkspaceMenuGroup[]; }
export const normalizeSidebarLayout = (input: unknown): SidebarLayout | string[] => {
  if (Array.isArray(input)) return normalizeSidebarOrder(input);
  const source = isObject(input) && Array.isArray(input.groups) ? input.groups : null;
  if (!source) return { version: 2, groups: DEFAULT_WORKSPACE_MENU_LAYOUT.map(group => ({ ...group, items: [...group.items] })) };
  const known = new Set(WORKSPACE_MENU_OPTIONS.map(option => option.menuKey));
  const usedGroups = new Set<string>();
  const usedItems = new Set<string>();
  const groups: WorkspaceMenuGroup[] = [];
  for (const raw of source.slice(0, SIDEBAR_LAYOUT_MAX_GROUPS)) {
    if (!isObject(raw)) continue;
    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    const title = typeof raw.title === "string" ? raw.title.trim().slice(0, 60) : "";
    if (!SIDEBAR_KEY_PATTERN.test(id) || usedGroups.has(id) || !title) continue;
    usedGroups.add(id);
    const items = normalizeSidebarOrder(raw.items).filter(key => known.has(key) && !usedItems.has(key));
    items.forEach(key => usedItems.add(key));
    groups.push({ id, title, items });
  }
  if (!groups.length) return { version: 2, groups: DEFAULT_WORKSPACE_MENU_LAYOUT.map(group => ({ ...group, items: [...group.items] })) };
  const extras = WORKSPACE_MENU_OPTIONS.map(option => option.menuKey).filter(key => !usedItems.has(key));
  if (extras.includes("guia-configuracao")) {
    const start = groups.find(group => group.id === "inicio") || groups.find(group => group.items.includes("dashboard")) || groups[0];
    start.items.splice(Math.max(0, start.items.indexOf("dashboard")), 0, "guia-configuracao");
    extras.splice(extras.indexOf("guia-configuracao"), 1);
  }
  const system = groups.find(group => group.id === "sistema") || groups.find(group => group.items.includes("configuracoes"));
  if (system && extras.includes("mcp-ia-externa")) {
    system.items.splice(Math.max(0,system.items.indexOf("configuracoes")+1),0,"mcp-ia-externa");
    extras.splice(extras.indexOf("mcp-ia-externa"),1);
  }
  groups[groups.length - 1].items.push(...extras);
  return { version: 2, groups };
};

export const getUserSidebarOrder = async (companyId: number, userId: number): Promise<SidebarLayout | string[]> => {
  const row = await UserSidebarMenuOrder.findOne({
    where: { companyId, userId },
    attributes: ["menuOrder"]
  });
  return row ? normalizeSidebarLayout(row.menuOrder) : normalizeSidebarLayout(undefined);
};

export const saveUserSidebarOrder = async (
  companyId: number,
  userId: number,
  payload: unknown
): Promise<SidebarLayout | string[]> => {
  const order = normalizeSidebarLayout(payload);

  // Lista vazia = restaurar a ordem padrão (apaga a preferência)
  if (Array.isArray(order) && !order.length) {
    await UserSidebarMenuOrder.destroy({ where: { companyId, userId } });
    return [];
  }

  const existing = await UserSidebarMenuOrder.findOne({ where: { companyId, userId } });
  if (existing) {
    await existing.update({ companyId, menuOrder: order });
  } else {
    await UserSidebarMenuOrder.create({ companyId, userId, menuOrder: order } as UserSidebarMenuOrder);
  }
  return order;
};
