jest.mock("../models/CompanyWorkspaceMenuPreference", () => ({}));
jest.mock("../models/UserSidebarMenuOrder", () => ({}));
import { normalizeSidebarLayout } from "../services/WorkspaceMenuPreferenceService";
import { WORKSPACE_MENU_OPTIONS } from "../constants/workspaceMenuOptions";
describe("workspace sidebar layout", () => {
  it("provides the nine canonical groups", () => { const layout: any = normalizeSidebarLayout(undefined); expect(layout.groups).toHaveLength(9); expect(layout.groups[0]).toMatchObject({ id: "inicio", items: ["dashboard", "relatorios"] }); });
  it("deduplicates, preserves empty groups and appends known modules", () => { const layout: any = normalizeSidebarLayout({ version: 2, groups: [{ id: "custom", title: "Meu grupo", items: ["dashboard", "dashboard", "unknown"] }, { id: "empty", title: "Vazio", items: [] }] }); expect(layout.groups[0].items).toEqual(["dashboard"]); expect(layout.groups[1].items).toContain("performance-ia"); expect(layout.groups[1].items).not.toContain("unknown"); });
  it("keeps legacy order compatible", () => expect(normalizeSidebarLayout(["conversas", "dashboard", "conversas"])).toEqual(["conversas", "dashboard"]));
  it("keeps canonical keys while exposing the requested labels", () => {
    expect(WORKSPACE_MENU_OPTIONS.find(item => item.menuKey === "departamentos")?.label).toBe("Filas");
    expect(WORKSPACE_MENU_OPTIONS.find(item => item.menuKey === "campanhas")?.label).toBe("Campanhas por Frase");
  });
});
