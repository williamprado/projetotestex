import { applySidebarDrag, buildSidebarGroups, flattenNavigationLeaves, hydrateSidebarLayout } from "./sidebarLayout";
import { DEFAULT_WORKSPACE_MENU_LAYOUT } from "../constants/workspaceMenuOptions";

describe("grouped sidebar layout", () => {
  it("moves a group by insertion and preserves relative order", () => {
    const layout = { version: 2, groups: DEFAULT_WORKSPACE_MENU_LAYOUT.slice(0, 3) };
    const moved = applySidebarDrag(layout, { type: "GROUP", source: { index: 1 }, destination: { index: 0 } });
    expect(moved.groups.map(group => group.id)).toEqual(["atendimento", "inicio", "comercial"]);
  });
  it("moves an item across groups and into an empty group", () => {
    const layout = { version: 2, groups: [{ id: "a", title: "A", items: ["x", "y"] }, { id: "b", title: "B", items: [] }] };
    const moved = applySidebarDrag(layout, { type: "ITEM", draggableId: "x", source: { index: 0, droppableId: "items:a" }, destination: { index: 0, droppableId: "items:b" } });
    expect(moved.groups).toEqual([{ id: "a", title: "A", items: ["y"] }, { id: "b", title: "B", items: ["x"] }]);
  });
  it("flattens legacy parents into individually movable navigable leaves", () => {
    const leaves = flattenNavigationLeaves([{ title: "Sistema", icon: "gear", children: [{ title: "SMTP", path: "/smtp", menuKey: "smtp" }] }], item => item.menuKey);
    expect(leaves).toEqual([expect.objectContaining({ sidebarKey: "smtp", path: "/smtp", icon: "gear" })]);
  });
  it("puts Compromissos first in Gestao on layouts saved before it existed", () => {
    const saved = { version: 2, groups: [{ id: "gestao", title: "📅 Gestão", items: ["agenda", "projetos"] }] };
    const hydrated = hydrateSidebarLayout(saved, ["compromissos", "agenda", "projetos"]);
    expect(hydrated.groups[0].items).toEqual(["compromissos", "agenda", "projetos"]);
  });
  it("rehydrates legacy layouts without losing new known modules", () => {
    const hydrated = hydrateSidebarLayout({ version: 2, groups: [{ id: "custom", title: "Custom", items: ["dashboard"] }] }, ["dashboard", "postagens"]);
    expect(hydrated.groups[0].items).toEqual(["dashboard", "postagens"]);
    expect(buildSidebarGroups(hydrated, [{ sidebarKey: "dashboard" }, { sidebarKey: "postagens" }])[0].entries).toHaveLength(2);
  });
});
