jest.mock("../models/SmtpSetting", () => ({
  __esModule: true,
  default: { findOne: jest.fn() }
}));
jest.mock("../models/Setting", () => ({
  __esModule: true,
  default: { findAll: jest.fn() }
}));

import SmtpSetting from "../models/SmtpSetting";
import Setting from "../models/Setting";
import { encrypt } from "../helpers/crypto";
import { GetSmtpSettingByCompany } from "../helpers/GetSmtpSettingByCompany";

describe("global SMTP settings", () => {
  beforeEach(() => jest.clearAllMocks());

  it("prefers the shared White Label settings for the Super Admin and decrypts its password", async () => {
    (Setting.findAll as jest.Mock).mockResolvedValue([
      { key: "smtpHost", value: "smtp.global.test" },
      { key: "smtpPort", value: "587" },
      { key: "smtpUser", value: "global@example.test" },
      { key: "smtpPass", value: encrypt("global-secret") },
      { key: "smtpFrom", value: "no-reply@example.test" },
      { key: "smtpFromName", value: "WA Painel" },
      { key: "smtpSecure", value: "false" }
    ]);
    (SmtpSetting.findOne as jest.Mock).mockResolvedValue({ host: "stale.tenant.test" });

    await expect(GetSmtpSettingByCompany(1)).resolves.toMatchObject({
      host: "smtp.global.test",
      user: "global@example.test",
      password: "global-secret",
      senderName: "WA Painel",
      senderEmail: "no-reply@example.test",
      source: "whitelabel"
    });
    expect(SmtpSetting.findOne).not.toHaveBeenCalled();
  });
});
