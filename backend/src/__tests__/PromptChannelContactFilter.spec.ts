jest.mock("../models/Prompt", () => ({ __esModule: true, default: class Prompt {} }));
jest.mock("../models/PromptChannelBinding", () => ({
  __esModule: true,
  default: { findAll: jest.fn(), findOne: jest.fn() },
  normalizePromptChannelBindingEvents: (events: string[] | null) => events?.length ? events : ["message_received"]
}));
jest.mock("../utils/logger", () => ({ __esModule: true, default: { info: jest.fn(), warn: jest.fn() } }));

import Binding from "../models/PromptChannelBinding";
import { isContactAllowedForBinding } from "../services/PromptChannelBindingServices/IsContactAllowedForBinding";
import { normalizeAllowedContacts } from "../services/PromptChannelBindingServices/NormalizeAllowedContacts";
import { isPromptAllowedForChannel, resolvePromptChannelBindingDecision, selectPromptForChannel } from "../services/PromptChannelBindingServices/ResolvePromptChannelBindingService";

describe("prompt channel contact filter", () => {
  beforeEach(() => jest.resetAllMocks());
  it("only clears the filter on an explicit empty array", () => {
    expect(normalizeAllowedContacts([])).toEqual([]);
    expect(normalizeAllowedContacts(["@Usuario", "+55 31 99999-8888"])).toEqual(["usuario", "5531999998888"]);
    for (const invalid of [null, "", [""], ["usuario", ""], [123], new Array(101).fill("a")]) {
      expect(() => normalizeAllowedContacts(invalid)).toThrow();
    }
  });
  it("keeps an absent or empty legacy list unrestricted", () => {
    expect(isContactAllowedForBinding(null, null)).toBe(true);
    expect(isContactAllowedForBinding([], null)).toBe(true);
  });
  it("requires identity and rejects a malformed populated list", () => {
    expect(isContactAllowedForBinding(["5531999998888"], null)).toBe(false);
    expect(isContactAllowedForBinding([""], { number: "5531999998888" })).toBe(false);
  });
  it("matches an authorized WhatsApp phone with Brazilian number variants", () => {
    expect(isContactAllowedForBinding(["5531999998888"], { number: "553199998888" })).toBe(true);
    expect(isContactAllowedForBinding(["5531999998888"], { number: "553299998888" })).toBe(false);
  });
  it("matches an Instagram username or provider account id, never a display name", () => {
    expect(isContactAllowedForBinding(["@EXEMPLO"], { username: "exemplo" })).toBe(true);
    expect(isContactAllowedForBinding(["17841400000000"], { number: "zernio:instagram:17841400000000" })).toBe(true);
    expect(isContactAllowedForBinding(["exemplo"], { name: "exemplo", number: "zernio:instagram:7" })).toBe(false);
  });
  it("does not fall back to the legacy connection prompt after a filter denial", async () => {
    const prompt: any = { id: 1, companyId: 9 };
    (Binding.findAll as jest.Mock).mockResolvedValue([{ prompt, promptId: 1, events: [], allowedContacts: ["5531999998888"] }]);
    const decision = await resolvePromptChannelBindingDecision({ companyId: 9, channelType: "whatsapp", whatsappId: 4, contact: { number: "553299998888" } });
    expect(decision.blocked).toBe(true);
    expect(selectPromptForChannel(decision, prompt, 9)).toBeNull();
    expect(Binding.findAll).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ companyId: 9, whatsappId: 4 }) }));
  });
  it("does not use a prompt belonging to another company", async () => {
    (Binding.findAll as jest.Mock).mockResolvedValue([{ prompt: { id: 1, companyId: 10 }, events: [], allowedContacts: [] }]);
    const decision = await resolvePromptChannelBindingDecision({ companyId: 9, channelType: "instagram", whatsappId: 4, contact: { username: "test" } });
    expect(decision.prompt).toBeNull();
    expect(decision.blocked).toBe(true);
  });
  it("preserves legacy fallback when there is no active binding", async () => {
    (Binding.findAll as jest.Mock).mockResolvedValue([]);
    (Binding.findOne as jest.Mock).mockResolvedValue(null);
    const legacy: any = { id: 4, companyId: 9 };
    const decision = await resolvePromptChannelBindingDecision({ companyId: 9, channelType: "whatsapp", whatsappId: 4, legacyPromptId: 4 });
    expect(selectPromptForChannel(decision, legacy, 9)).toBe(legacy);
    expect(selectPromptForChannel(decision, legacy, 10)).toBeNull();
  });
  it("does not revive a disabled binding through the legacy prompt", async () => {
    (Binding.findAll as jest.Mock).mockResolvedValue([]);
    (Binding.findOne as jest.Mock).mockResolvedValue({ isActive: false, events: [], allowedContacts: [] });
    const decision = await resolvePromptChannelBindingDecision({ companyId: 9, channelType: "whatsapp", whatsappId: 4, legacyPromptId: 4 });
    expect(decision.blocked).toBe(true);
  });
  it("enforces the matching agent filter for a flow but leaves other agents without a binding alone", async () => {
    (Binding.findOne as jest.Mock).mockResolvedValueOnce({ isActive: true, events: [], allowedContacts: ["5531999998888"] }).mockResolvedValueOnce(null);
    const input = { companyId: 9, channelType: "whatsapp" as const, whatsappId: 4, promptId: 1, contact: { number: "553299998888" } };
    expect(await isPromptAllowedForChannel(input)).toBe(false);
    expect(await isPromptAllowedForChannel({ ...input, promptId: 2 })).toBe(true);
    expect(Binding.findOne).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: { companyId: 9, channelType: "whatsapp", whatsappId: 4, promptId: 1 } }));
    expect(Binding.findOne).toHaveBeenNthCalledWith(2, expect.objectContaining({ where: { companyId: 9, channelType: "whatsapp", whatsappId: 4, promptId: 2 } }));
  });
  it("denies unresolved channel identity for saved agents", async () => {
    expect(await isPromptAllowedForChannel({ companyId: 9, channelType: "whatsapp", whatsappId: null, promptId: 1 })).toBe(false);
    expect(Binding.findOne).not.toHaveBeenCalled();
  });
  it("denies a flow invocation when its matching binding excludes inbound messages", async () => {
    (Binding.findOne as jest.Mock).mockResolvedValue({ isActive: true, events: ["other_event"], allowedContacts: [] });
    expect(await isPromptAllowedForChannel({ companyId: 9, channelType: "whatsapp", whatsappId: 4, promptId: 1, contact: { number: "5531999998888" } })).toBe(false);
  });
});
