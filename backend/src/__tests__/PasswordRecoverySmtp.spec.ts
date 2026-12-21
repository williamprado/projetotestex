const mockSendMail = jest.fn();
const mockSendRecoveryWhatsApp = jest.fn();

jest.mock("../models/User", () => ({
  __esModule: true,
  default: { findOne: jest.fn(), update: jest.fn() }
}));
jest.mock("../models/Setting", () => ({
  __esModule: true,
  default: { findAll: jest.fn().mockResolvedValue([]) }
}));
jest.mock("../services/ForgotPassWordServices/SendRecoveryWhatsApp", () => ({
  __esModule: true,
  default: (...args: any[]) => mockSendRecoveryWhatsApp(...args)
}));
jest.mock("../helpers/GetSmtpSettingByCompany", () => ({
  GetSmtpSettingByCompany: jest.fn()
}));
jest.mock("../services/SmtpServices/smtpService", () => ({
  createTransporterFromConfig: jest.fn(() => ({ sendMail: mockSendMail }))
}));
jest.mock("../utils/logger", () => ({
  __esModule: true,
  default: { warn: jest.fn(), error: jest.fn() }
}));

import { createHash } from "crypto";
import User from "../models/User";
import { GetSmtpSettingByCompany } from "../helpers/GetSmtpSettingByCompany";
import { createTransporterFromConfig } from "../services/SmtpServices/smtpService";
import SendMail from "../services/ForgotPassWordServices/SendMail";
import ResetPassword from "../services/ResetPasswordService/ResetPassword";

const userModel = User as any;
const getSmtp = GetSmtpSettingByCompany as jest.Mock;
const createTransporter = createTransporterFromConfig as jest.Mock;

describe("global SMTP password recovery", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    userModel.findOne.mockResolvedValue({ id: 42, companyId: 900 });
    userModel.update.mockResolvedValue([1]);
    getSmtp.mockResolvedValue({
      host: "smtp.example.test",
      port: 587,
      secure: false,
      user: "system@example.test",
      password: "test-only-secret",
      senderName: "System",
      senderEmail: "system@example.test",
      source: "smtp_setting"
    });
    mockSendMail.mockResolvedValue({ messageId: "test-message" });
    mockSendRecoveryWhatsApp.mockResolvedValue(false);
    createTransporter.mockImplementation(() => ({ sendMail: mockSendMail }));
  });

  it("uses the Super Admin SMTP and stores only a short-lived token hash", async () => {
    const rawToken = "recovery-token-that-is-never-stored";

    await expect(SendMail(" User@Example.com ", rawToken)).resolves.toBe(true);

    expect(userModel.findOne).toHaveBeenCalledWith({
      where: { email: "user@example.com" }
    });
    expect(getSmtp).toHaveBeenCalledWith(1);
    const storedValues = userModel.update.mock.calls[0][0];
    expect(storedValues.passwordResetTokenHash).toBe(
      createHash("sha256").update(rawToken).digest("hex")
    );
    expect(storedValues.passwordResetTokenHash).not.toBe(rawToken);
    expect(storedValues.passwordResetExpiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(createTransporter).toHaveBeenCalledWith(expect.objectContaining({
      host: "smtp.example.test",
      user: "system@example.test"
    }));
    expect(mockSendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: "user@example.com"
    }));
  });

  it("does not disclose whether an unknown address has an account through SMTP work", async () => {
    userModel.findOne.mockResolvedValue(null);

    await expect(SendMail("missing@example.com", "token")).resolves.toBe(false);

    expect(getSmtp).not.toHaveBeenCalled();
    expect(mockSendMail).not.toHaveBeenCalled();
  });

  it("clears a recovery token when the global SMTP send fails", async () => {
    const rawToken = "another-recovery-token-never-stored";
    mockSendMail.mockRejectedValue(Object.assign(new Error("private SMTP detail"), {
      code: "EAUTH"
    }));

    await expect(SendMail("user@example.com", rawToken)).resolves.toBe(false);

    expect(userModel.update).toHaveBeenCalledTimes(2);
    expect(userModel.update.mock.calls[1][0]).toEqual({
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null
    });
    expect(userModel.update.mock.calls[1][1].where.passwordResetTokenHash).toBe(
      createHash("sha256").update(rawToken).digest("hex")
    );
  });

  it("updates the password atomically and consumes only a matching unexpired token", async () => {
    const rawToken = "single-use-recovery-token";

    await expect(
      ResetPassword(" User@Example.com ", rawToken, "StrongPass1")
    ).resolves.toBe(true);

    const [values, options] = userModel.update.mock.calls[0];
    expect(values.passwordHash).toMatch(/^\$2/);
    expect(values.passwordResetTokenHash).toBeNull();
    expect(options.where.email).toBe("user@example.com");
    expect(options.where.passwordResetTokenHash).toBe(
      createHash("sha256").update(rawToken).digest("hex")
    );
    expect(options.where.passwordResetExpiresAt).toBeDefined();
  });
});
