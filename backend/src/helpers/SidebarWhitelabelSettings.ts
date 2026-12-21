export const SIDEBAR_GROUP_COLOR_KEY = "sidebarGroupBackgroundColor";
export const SIDEBAR_SUBMENU_COLOR_KEY = "sidebarSubmenuBackgroundColor";
export const SIDEBAR_WHITELABEL_KEYS = [
  SIDEBAR_GROUP_COLOR_KEY,
  SIDEBAR_SUBMENU_COLOR_KEY,
  "sidebarGroupBackgroundColorLight",
  "sidebarGroupBackgroundColorDark",
  "sidebarSubmenuBackgroundColorLight",
  "sidebarSubmenuBackgroundColorDark",
  "sidebarBackgroundColorLight",
  "sidebarBackgroundColorDark",
  "primaryColorLight",
  "primaryColorDark",
  "buttonColorLight",
  "buttonColorDark"
];
export const SIDEBAR_GROUP_COLOR_DEFAULT = "#065183";
export const SIDEBAR_SUBMENU_COLOR_DEFAULT = "#1E1F20";

export const normalizeSidebarColor = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$/.test(trimmed)) return null;
  if (trimmed.length === 4) {
    return `#${trimmed.slice(1).split("").map(char => `${char}${char}`).join("")}`.toUpperCase();
  }
  return trimmed.toUpperCase();
};
