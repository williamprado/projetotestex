import { renderPasswordRecoveryEmail, replaceMessageVariables } from "../services/ForgotPassWordServices/PasswordRecoveryMessage";

describe("password recovery message rendering", () => {
  it("uses the configured support number and escapes inserted values", () => {
    const html = renderPasswordRecoveryEmail({
      appName: "WA <Painel>",
      token: "safe-token",
      supportWhatsappNumber: "+55 (11) 99999-0000",
      customText: "Olá <cliente>"
    });

    expect(html).toContain("https://wa.me/5511999990000");
    expect(html).toContain("WA &lt;Painel&gt;");
    expect(html).toContain("Olá &lt;cliente&gt;");
    expect(html).not.toContain("552433540335");
  });

  it("substitutes the recovery code variable in the WhatsApp template", () => {
    expect(replaceMessageVariables("Código: {codigo} / {sistema}", {
      codigo: "test-token",
      sistema: "WA Painel"
    })).toBe("Código: test-token / WA Painel");
  });
});
