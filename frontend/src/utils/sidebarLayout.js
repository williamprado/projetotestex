import { DEFAULT_WORKSPACE_MENU_LAYOUT } from "../constants/workspaceMenuOptions";

export const cloneDefaultSidebarLayout = () => ({
  version: 2,
  groups: DEFAULT_WORKSPACE_MENU_LAYOUT.map(group => ({ ...group, items: [...group.items] }))
});

export const moveSidebarGroup = (layout, sourceIndex, destinationIndex) => {
  if (sourceIndex === destinationIndex || sourceIndex < 0 || destinationIndex < 0) return layout;
  const groups = layout.groups.map(group => ({ ...group, items: [...group.items] }));
  const [moved] = groups.splice(sourceIndex, 1);
  if (!moved) return layout;
  groups.splice(Math.min(destinationIndex, groups.length), 0, moved);
  return { ...layout, groups };
};

export const moveSidebarItem = (layout, key, destinationId, destinationIndex) => {
  const groups = layout.groups.map(group => ({ ...group, items: group.items.filter(item => item !== key) }));
  const destination = groups.find(group => group.id === destinationId);
  if (!destination) return layout;
  const index = Math.max(0, Math.min(destinationIndex ?? destination.items.length, destination.items.length));
  destination.items.splice(index, 0, key);
  return { ...layout, groups };
};

export const applySidebarDrag = (layout, result) => {
  const { source, destination, type, draggableId } = result || {};
  if (!source || !destination) return layout;
  if (type === "GROUP") return moveSidebarGroup(layout, source.index, destination.index);
  return moveSidebarItem(layout, draggableId, destination.droppableId.replace(/^items:/, ""), destination.index);
};

export const hydrateSidebarLayout = (saved, knownKeys) => {
  if (!(saved?.version === 2 && Array.isArray(saved.groups))) return cloneDefaultSidebarLayout();
  const known = new Set(knownKeys);
  const used = new Set();
  const groups = saved.groups.map(group => ({
    ...group,
    items: (group.items || []).filter(key => known.has(key) && !used.has(key) && used.add(key))
  }));
  const missing = knownKeys.filter(key => !used.has(key));
  if (missing.includes("guia-configuracao")) {
    const start = groups.find(group => group.id === "inicio") || groups.find(group => group.items.includes("dashboard")) || groups[0];
    if (start) {
      start.items.splice(Math.max(0, start.items.indexOf("dashboard")), 0, "guia-configuracao");
      missing.splice(missing.indexOf("guia-configuracao"), 1);
    }
  }
  const system = groups.find(group => group.id === "sistema") || groups.find(group => group.items.includes("configuracoes"));
  if (system && missing.includes("mcp-ia-externa")) {
    system.items.splice(Math.max(0,system.items.indexOf("configuracoes")+1),0,"mcp-ia-externa");
    missing.splice(missing.indexOf("mcp-ia-externa"),1);
  }
  // Compromissos entrou no menu depois que os layouts ja estavam salvos:
  // sem isso ele cairia no fim do ultimo grupo em vez de abrir o grupo Gestao.
  const gestao = groups.find(group => group.id === "gestao");
  if (gestao && missing.includes("compromissos")) {
    const agendaIndex = gestao.items.indexOf("agenda");
    gestao.items.splice(agendaIndex > 0 ? agendaIndex : 0, 0, "compromissos");
    missing.splice(missing.indexOf("compromissos"), 1);
  }
  if (groups.length) groups[groups.length - 1].items.push(...missing);
  return groups.length ? { version: 2, groups } : cloneDefaultSidebarLayout();
};

export const flattenNavigationLeaves = (entries, resolveKey) => entries.flatMap(entry => {
  if (!entry) return [];
  if (Array.isArray(entry.children)) {
    return entry.children.map(child => ({
      ...child,
      icon: child.icon || entry.icon,
      disabled: child.disabled ?? entry.disabled,
      sidebarKey: child.menuKey || resolveKey(child)
    })).filter(item => item.sidebarKey && item.path);
  }
  const sidebarKey = entry.menuKey || resolveKey(entry);
  return sidebarKey && entry.path ? [{ ...entry, sidebarKey }] : [];
});

export const buildSidebarGroups = (layout, leaves) => {
  const available = new Map(leaves.map(item => [item.sidebarKey, item]));
  const groups = layout.groups.map(group => ({
    ...group,
    entries: group.items.map(key => available.get(key)).filter(Boolean)
  }));
  const assigned = new Set(groups.flatMap(group => group.entries.map(item => item.sidebarKey)));
  const extras = leaves.filter(item => !assigned.has(item.sidebarKey));
  if (extras.length && groups.length) groups[groups.length - 1].entries.push(...extras);
  return groups;
};
