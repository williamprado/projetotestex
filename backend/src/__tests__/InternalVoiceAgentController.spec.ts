jest.mock("../services/VoiceAgentService/InternalVoiceAgentService", () => ({ executeVoiceTurn: jest.fn() }));
import { turn } from "../controllers/InternalVoiceAgentController";
import { executeVoiceTurn } from "../services/VoiceAgentService/InternalVoiceAgentService";

const response = () => {
  const res: any = { statusCode: 200 };
  res.status = jest.fn((code: number) => { res.statusCode = code; return res; });
  res.json = jest.fn(value => value);
  return res;
};
const request = (secret?: string, body: any = {}) => ({ header: () => secret, body, on: jest.fn() }) as any;

describe("InternalVoiceAgentController", () => {
  afterEach(() => { delete process.env.VOICE_ENGINE_INTERNAL_SECRET; jest.clearAllMocks(); });
  it("fails closed when the server secret is absent", async () => {
    const res = response(); await turn(request("guess"), res);
    expect(res.status).toHaveBeenCalledWith(401); expect(executeVoiceTurn).not.toHaveBeenCalled();
  });
  it("rejects invalid authentication and oversized payloads", async () => {
    process.env.VOICE_ENGINE_INTERNAL_SECRET = "correct";
    const invalid = response(); await turn(request("wrong"), invalid); expect(invalid.status).toHaveBeenCalledWith(401);
    const large = response(); await turn(request("correct", { tenantId:"1", companyId:1, agentId:1, callId:"call", transcript:"x".repeat(8001) }), large);
    expect(large.status).toHaveBeenCalledWith(400);
  });
  it("passes a scoped valid turn to the service", async () => {
    process.env.VOICE_ENGINE_INTERNAL_SECRET = "correct";
    (executeVoiceTurn as jest.Mock).mockResolvedValue({ response:"ok" });
    const res = response(); await turn(request("correct", { tenantId:"2", companyId:2, agentId:3, callId:"call", transcript:"olá" }), res);
    expect(executeVoiceTurn).toHaveBeenCalledWith(expect.objectContaining({ companyId:2, agentId:3, callId:"call" }), expect.any(AbortSignal));
  });
});
