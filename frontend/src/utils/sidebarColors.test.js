import { contrastText, normalizeSidebarColor, SIDEBAR_GROUP_COLOR_DEFAULT } from "./sidebarColors";

test("normalizes persisted colors with a safe fallback", () => {
  expect(normalizeSidebarColor("#abc", "#000000")).toBe("#AABBCC");
  expect(normalizeSidebarColor("url(x)", SIDEBAR_GROUP_COLOR_DEFAULT)).toBe(SIDEBAR_GROUP_COLOR_DEFAULT);
});
test("selects readable foregrounds", () => {
  expect(contrastText("#1E1F20")).toBe("#FFFFFF");
  expect(contrastText("#ffffff")).toBe("#111827");
});
