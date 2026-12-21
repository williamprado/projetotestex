jest.mock("../models/SipCallLog", () => ({ findOne: jest.fn(), create: jest.fn() }));
jest.mock("../services/VoiceAgentService/FindVoiceAgentService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../models/SipDid", () => ({ findOne: jest.fn() }));
jest.mock("../models/ContactListItem", () => ({ findOne: jest.fn() }));
jest.mock("../services/SipServices/AsteriskAmiService", () => ({ originateVoiceAgentCall: jest.fn() }));
import SipCallLog from "../models/SipCallLog"; import FindVoiceAgentService from "../services/VoiceAgentService/FindVoiceAgentService"; import SipDid from "../models/SipDid"; import ContactListItem from "../models/ContactListItem";
import { originateVoiceAgentCall } from "../services/SipServices/AsteriskAmiService";
import { originateVoiceCall } from "../services/VoiceAgentService/OriginateVoiceCallService";

const input = { companyId: 7, userId: 2, agentId: 3, didId: 4, contactListItemId: 5, idempotencyKey: "campaign:contact" };
describe("OriginateVoiceCallService", () => {
  afterEach(() => { delete process.env.VOICE_OUTBOUND_ENABLED; delete process.env.VOICE_OUTBOUND_ALLOWLIST; jest.clearAllMocks(); });
  it("fails before database/provider access while the feature flag is off", async () => {
    await expect(originateVoiceCall(input)).rejects.toMatchObject({ statusCode: 503 }); expect(SipCallLog.findOne).not.toHaveBeenCalled();
  });
  it("creates the scoped UUID log before the authorized AMI originate", async () => {
    process.env.VOICE_OUTBOUND_ENABLED = "true"; process.env.VOICE_OUTBOUND_ALLOWLIST = "55119999";
    (SipCallLog.findOne as jest.Mock).mockResolvedValue(null); (FindVoiceAgentService as jest.Mock).mockResolvedValue({ id: 3 });
    (SipDid.findOne as jest.Mock).mockResolvedValue({ id: 4, number: "1130000000", metadata: { outboundEndpoint: "trunk_7" } });
    (ContactListItem.findOne as jest.Mock).mockResolvedValue({ number: "5511999912345", voiceConsentAt: new Date(), voiceBlockedAt: null, isGroup: false });
    const call = { id: 10, metadata: {}, update: jest.fn() }; (SipCallLog.create as jest.Mock).mockResolvedValue(call); (originateVoiceAgentCall as jest.Mock).mockResolvedValue(undefined);
    await expect(originateVoiceCall(input)).resolves.toBe(call);
    const created = (SipCallLog.create as jest.Mock).mock.calls[0][0]; expect(created.companyId).toBe(7); expect(created.callId).toMatch(/^[0-9a-f-]{36}$/);
    expect(originateVoiceAgentCall).toHaveBeenCalledWith({ channel: "Local/5511999912345@voice-campaign-outbound", context: "from-voice-agent", exten: "s", priority: "1", callerId: "1130000000", variables: { VOICE_MEDIA_UUID: created.callId, VOICE_TRUNK_ENDPOINT: "trunk_7" } });
  });
});
