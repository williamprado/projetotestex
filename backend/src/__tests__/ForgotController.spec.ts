jest.mock("../services/ForgotPassWordServices/SendMail", () => ({
  __esModule: true,
  default: jest.fn()
}));
jest.mock("../services/ResetPasswordService/ResetPassword", () => ({
  __esModule: true,
  default: jest.fn()
}));
jest.mock("../utils/logger", () => ({
  __esModule: true,
  default: { error: jest.fn() }
}));

import SendMail from "../services/ForgotPassWordServices/SendMail";
import { store } from "../controllers/ForgotController";

const sendMail = SendMail as jest.Mock;

const createResponse = () => {
  const response: any = {};
  response.status = jest.fn().mockReturnValue(response);
  response.json = jest.fn().mockReturnValue(response);
  return response;
};

describe("password recovery endpoint", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns the same accepted response whether the address exists or not", async () => {
    const req: any = { body: { email: " USER@example.com " } };
    const responseForAccount = createResponse();
    sendMail.mockResolvedValueOnce(true);
    await store(req, responseForAccount);

    const responseForUnknown = createResponse();
    sendMail.mockResolvedValueOnce(false);
    await store(req, responseForUnknown);

    expect(responseForAccount.status).toHaveBeenCalledWith(202);
    expect(responseForUnknown.status).toHaveBeenCalledWith(202);
    expect(responseForAccount.json).toHaveBeenCalledWith(responseForUnknown.json.mock.calls[0][0]);
    expect(sendMail).toHaveBeenNthCalledWith(1, "user@example.com", expect.any(String));
  });

  it("rejects malformed email input before trying to send", async () => {
    const response = createResponse();

    await store({ body: { email: "invalid" } } as any, response);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(sendMail).not.toHaveBeenCalled();
  });
});
