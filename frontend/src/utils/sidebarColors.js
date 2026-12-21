// Light mode keeps navigation surfaces light; dark mode retains the blue group
// accent and dark submenu used by the original WA Painel sidebar.
export const SIDEBAR_GROUP_COLOR_LIGHT_DEFAULT = "#EAF2FF";
export const SIDEBAR_GROUP_COLOR_DARK_DEFAULT = "#0055D4";
export const SIDEBAR_SUBMENU_COLOR_LIGHT_DEFAULT = "#F3F4F6";
export const SIDEBAR_SUBMENU_COLOR_DARK_DEFAULT = "#1E1F20";
export const SIDEBAR_BACKGROUND_COLOR_LIGHT_DEFAULT = "#F9FAFB";
export const SIDEBAR_BACKGROUND_COLOR_DARK_DEFAULT = "#1E1F20";
// Legacy keys remain the fallback for installations that only have one color.
export const SIDEBAR_GROUP_COLOR_DEFAULT = SIDEBAR_GROUP_COLOR_DARK_DEFAULT;
export const SIDEBAR_SUBMENU_COLOR_DEFAULT = SIDEBAR_SUBMENU_COLOR_DARK_DEFAULT;
export const BUTTON_COLOR_LIGHT_DEFAULT = "#1E1F20";
export const BUTTON_COLOR_DARK_DEFAULT = "#F3F4F6";

export const normalizeSidebarColor = (value, fallback) => {
  if (typeof value !== "string" || !/^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$/.test(value.trim())) return fallback;
  const hex = value.trim();
  return hex.length === 4
    ? `#${hex.slice(1).split("").map(char => `${char}${char}`).join("")}`.toUpperCase()
    : hex.toUpperCase();
};

export const contrastText = color => {
  const hex = normalizeSidebarColor(color, "#000000").slice(1);
  const [r, g, b] = [0, 2, 4].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255)
    .map(channel => channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) > 0.45 ? "#111827" : "#FFFFFF";
};
