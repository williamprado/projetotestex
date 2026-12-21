import { normalizeWebSocketCloseCode } from "../libs/sipWsProxy";

describe("sipWsProxy", () => {
  it("substitui códigos reservados por um código de fechamento válido", () => {
    expect(normalizeWebSocketCloseCode(1005)).toBe(1000);
    expect(normalizeWebSocketCloseCode(1006)).toBe(1000);
    expect(normalizeWebSocketCloseCode(0)).toBe(1000);
  });

  it("preserva códigos de aplicação válidos", () => {
    expect(normalizeWebSocketCloseCode(1000)).toBe(1000);
    expect(normalizeWebSocketCloseCode(1011)).toBe(1011);
    expect(normalizeWebSocketCloseCode(4001)).toBe(4001);
  });
});
