import { normalizeSidebarColor } from "../helpers/SidebarWhitelabelSettings";

describe("sidebar whitelabel colors", () => {
  it("normalizes supported hex colors", () => {
    expect(normalizeSidebarColor("#abc")).toBe("#AABBCC");
    expect(normalizeSidebarColor("#1e1f20")).toBe("#1E1F20");
  });
  it.each(["black", "#12", "#12345g", "#12345678", "url(javascript:alert(1))", ""])("rejects unsafe value %s", value => {
    expect(normalizeSidebarColor(value)).toBeNull();
  });
});
