jest.mock("../models/SipDid", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../models/SipDidRoute", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../services/VoiceAgentService/FindVoiceAgentService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../models/SipCallLog", () => ({ __esModule: true, default: { findOrCreate: jest.fn() } }));
jest.mock("../models/Company", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../models/Plan", () => ({ __esModule: true, default: {} }));
jest.mock("../models/SipSetting", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
import SipDid from "../models/SipDid";
import SipDidRoute from "../models/SipDidRoute";
import FindVoiceAgentService from "../services/VoiceAgentService/FindVoiceAgentService";
import SipCallLog from "../models/SipCallLog";
import Company from "../models/Company";
import SipSetting from "../models/SipSetting";
import { createInboundVoiceCall } from "../services/VoiceAgentService/CreateInboundVoiceCallService";

describe("createInboundVoiceCall", () => {
  beforeEach(() => jest.clearAllMocks());
  it("derives tenant from DID and creates an idempotent call before media", async () => {
    (Company.findOne as jest.Mock).mockResolvedValue({ id: 7, plan: { useWebphone: true } });
    (SipSetting.findOne as jest.Mock).mockResolvedValue({ id: 2, enabled: true });
    (SipDid.findOne as jest.Mock).mockResolvedValue({ id: 4, companyId: 7 });
    (SipDidRoute.findOne as jest.Mock).mockResolvedValue({ id: 8, voiceAgentId: 12 });
    (FindVoiceAgentService as jest.Mock).mockResolvedValue({ id: 12, config: { voiceAgent: { active: true } } });
    (SipCallLog.findOrCreate as jest.Mock).mockImplementation(async ({ defaults }) => [{ id: 1, didId: 4, ...defaults }]);
    const result = await createInboundVoiceCall({ calledNumber: "+55 (11) 99999999", providerCallId: "asterisk-1", endpointId: "trunk_7" });
    expect(result.companyId).toBe(7); expect(result.agentId).toBe(12); expect(result.mediaId).toMatch(/^[0-9a-f-]{36}$/);
    expect(SipCallLog.findOrCreate).toHaveBeenCalledWith(expect.objectContaining({ where: { inboundVoiceIdempotencyKey: "7:asterisk-1" } }));
  });
  it("rejects a DID manipulated to target another endpoint tenant", async () => {
    (Company.findOne as jest.Mock).mockResolvedValue({ id: 7, plan: { useWebphone: true } });
    (SipSetting.findOne as jest.Mock).mockResolvedValue({ id: 2, enabled: true });
    (SipDid.findOne as jest.Mock).mockResolvedValue(null);
    await expect(createInboundVoiceCall({ calledNumber: "551199999999", providerCallId: "x", endpointId: "trunk_7" })).rejects.toMatchObject({ statusCode: 404 });
    expect(SipCallLog.findOrCreate).not.toHaveBeenCalled();
  });
  it("rejects inactive agent", async () => {
    (Company.findOne as jest.Mock).mockResolvedValue({ id: 7, plan: { useWebphone: true } });
    (SipSetting.findOne as jest.Mock).mockResolvedValue({ id: 2, enabled: true });
    (SipDid.findOne as jest.Mock).mockResolvedValue({ id: 4, companyId: 7 });
    (SipDidRoute.findOne as jest.Mock).mockResolvedValue({ id: 8, voiceAgentId: 12 });
    (FindVoiceAgentService as jest.Mock).mockResolvedValue(null);
    await expect(createInboundVoiceCall({ calledNumber: "551199999999", providerCallId: "x", endpointId: "trunk_7" })).rejects.toMatchObject({ statusCode: 404 });
  });
});
