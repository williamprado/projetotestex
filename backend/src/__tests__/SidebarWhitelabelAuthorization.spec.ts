import { ensureGlobalSidebarWhitelabelWrite } from "../controllers/SettingController";

describe("global sidebar whitelabel authorization", () => {
  it("allows only a superadmin and normalizes persisted colors", () => {
    expect(ensureGlobalSidebarWhitelabelWrite(true, "sidebarGroupBackgroundColor", "#abc")).toBe("#AABBCC");
    expect(ensureGlobalSidebarWhitelabelWrite(true, "buttonColorDark", "#123456")).toBe("#123456");
    expect(ensureGlobalSidebarWhitelabelWrite(true, "primaryColorLight", "#def")).toBe("#DDEEFF");
    expect(ensureGlobalSidebarWhitelabelWrite(true, "sidebarBackgroundColorDark", "#abc")).toBe("#AABBCC");
    expect(() => ensureGlobalSidebarWhitelabelWrite(false, "sidebarGroupBackgroundColor", "#abcdef")).toThrow("ERR_NO_PERMISSION");
    expect(() => ensureGlobalSidebarWhitelabelWrite(false, "sidebarGroupBackgroundColorLight", "#abcdef")).toThrow("ERR_NO_PERMISSION");
    expect(() => ensureGlobalSidebarWhitelabelWrite(false, "sidebarBackgroundColorDark", "#abcdef")).toThrow("ERR_NO_PERMISSION");
  });
  it("rejects malformed values and ignores unrelated keys", () => {
    expect(() => ensureGlobalSidebarWhitelabelWrite(true, "sidebarSubmenuBackgroundColor", "url(x)")).toThrow("ERR_INVALID_SIDEBAR_COLOR");
    expect(ensureGlobalSidebarWhitelabelWrite(false, "unrelated", "value")).toBeNull();
  });
});
