jest.mock("../models/Company", () => ({ __esModule: true, default: { findByPk: jest.fn() } }));
jest.mock("../models/Prompt", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../models/SipCallLog", () => ({ __esModule: true, default: { findOne: jest.fn() } }));
jest.mock("../services/VoiceAgentService/FindVoiceAgentService", () => ({ isVoiceCapableAgent: jest.fn(() => true) }));
jest.mock("../services/VoiceAgentService/VoiceContextService", () => ({ prepareVoiceRuntime: jest.fn(), assertVoiceContext: jest.fn(), voiceExecutionError: (error: any) => error }));
jest.mock("../services/VoiceAgentService/ExecuteVoiceActionsService", () => ({ executeVoiceActions: jest.fn() }));
jest.mock("../services/AiExternalAgentServices/SystemPromptAiService", () => ({ runPromptAi: jest.fn() }));
jest.mock("../services/AIProviderService/AiSpeechService", () => ({ synthesizeSpeech: jest.fn() }));
jest.mock("../utils/logger", () => ({ __esModule: true, default: { warn: jest.fn() } }));
import Company from "../models/Company";
import Prompt from "../models/Prompt";
import SipCallLog from "../models/SipCallLog";
import { executeVoiceTurn, clearVoiceMemory } from "../services/VoiceAgentService/InternalVoiceAgentService";
import { prepareVoiceRuntime } from "../services/VoiceAgentService/VoiceContextService";
import { executeVoiceActions } from "../services/VoiceAgentService/ExecuteVoiceActionsService";
import { runPromptAi } from "../services/AiExternalAgentServices/SystemPromptAiService";
import { synthesizeSpeech } from "../services/AIProviderService/AiSpeechService";
import { isVoiceCapableAgent } from "../services/VoiceAgentService/FindVoiceAgentService";

describe("voice action confirmation", () => {
  const input = { tenantId: "7", companyId: 7, agentId: 8, callId: "call", transcript: "marque" };
  beforeEach(() => {
    jest.clearAllMocks(); clearVoiceMemory();
    (isVoiceCapableAgent as jest.Mock).mockReturnValue(true);
    (Company.findByPk as jest.Mock).mockResolvedValue({ status: true });
    (Prompt.findOne as jest.Mock).mockResolvedValue({ config: {}, maxMessages: 10 });
    (SipCallLog.findOne as jest.Mock).mockResolvedValue({ companyId: 7 });
    (prepareVoiceRuntime as jest.Mock).mockResolvedValue({ resolved: {}, systemMsg: "", userMsg: "", maxOutputTokens: 10, chain: [], runtime: {} });
    (synthesizeSpeech as jest.Mock).mockResolvedValue({ audio: Buffer.from("audio"), contentType: "audio/wav" });
  });
  it("does not speak or retain a success claim when booking fails", async () => {
    (runPromptAi as jest.Mock).mockResolvedValue(JSON.stringify({ text: "Consulta agendada!", appointment: { scheduleId: 1 }, end_call: true }));
    (executeVoiceActions as jest.Mock).mockResolvedValue({ success: false, reason: "execution_failed" });
    const result = await executeVoiceTurn(input);
    expect(result.response).toContain("Não consegui confirmar"); expect(result.endCall).toBe(false);
    expect(synthesizeSpeech).toHaveBeenCalledWith(expect.objectContaining({ text: result.response }));
    await executeVoiceTurn(input);
    expect((prepareVoiceRuntime as jest.Mock).mock.calls[1][2][1].content).toBe(result.response);
  });
  it("reports safe mode without executing actions", async () => {
    (SipCallLog.findOne as jest.Mock).mockResolvedValue({ companyId: 7, direction: "test", metadata: { test: true, voiceAgentId: 8 } });
    (runPromptAi as jest.Mock).mockResolvedValue(JSON.stringify({ text: "Agendado!", appointment: {} }));
    const result = await executeVoiceTurn({ ...input, safeMode: true });
    expect(result.response).toContain("não foi executada"); expect(executeVoiceActions).not.toHaveBeenCalled();
  });
  it("allows a saved hybrid agent to be tested in its own sandbox without enabling voice", async () => {
    (isVoiceCapableAgent as jest.Mock).mockReturnValue(false);
    (SipCallLog.findOne as jest.Mock).mockResolvedValue({ companyId: 7, direction: "test", metadata: { test: true, voiceAgentId: 8 } });
    (runPromptAi as jest.Mock).mockResolvedValue(JSON.stringify({ text: "Como posso ajudar?" }));
    const result = await executeVoiceTurn({ ...input, safeMode: true });
    expect(result.response).toBe("Como posso ajudar?");
    expect(executeVoiceActions).not.toHaveBeenCalled();
  });
  it("rejects sandbox sessions belonging to another agent", async () => {
    (isVoiceCapableAgent as jest.Mock).mockReturnValue(false);
    (SipCallLog.findOne as jest.Mock).mockResolvedValue({ companyId: 7, direction: "test", metadata: { test: true, voiceAgentId: 9 } });
    await expect(executeVoiceTurn({ ...input, safeMode: true })).rejects.toMatchObject({ statusCode: 404 });
    expect(runPromptAi).not.toHaveBeenCalled();
  });
  it("does not permit real execution on a sandbox session", async () => {
    (SipCallLog.findOne as jest.Mock).mockResolvedValue({ companyId: 7, direction: "test", metadata: { test: true, voiceAgentId: 8 } });
    await expect(executeVoiceTurn(input)).rejects.toMatchObject({ statusCode: 404 });
    expect(runPromptAi).not.toHaveBeenCalled();
  });
  it("speaks only the confirmed booking outcome", async () => {
    (runPromptAi as jest.Mock).mockResolvedValue(JSON.stringify({ text: "Consulta agendada!", appointment: {} }));
    (executeVoiceActions as jest.Mock).mockResolvedValue({ success: true, appointmentId: 5 });
    expect((await executeVoiceTurn(input)).response).toBe("O compromisso foi registrado na agenda.");
  });
  it("does not treat a successful read as proof of a booking or transfer", async () => {
    (runPromptAi as jest.Mock).mockResolvedValue(JSON.stringify({ text: "Agendado e transferido!", crm: { toolName: "list_professionals", args: {} }, intent: "handoff", end_call: true }));
    (executeVoiceActions as jest.Mock).mockResolvedValue({ success: true, professionals: [{ nome: "Amanda" }] });
    const result = await executeVoiceTurn(input);
    expect(result.response).toBe("Encontrei os seguintes profissionais: Amanda.");
    expect(result.handoff).toBe(false); expect(result.endCall).toBe(false); expect(result.intent).toBe("conversation");
  });
  it("does not claim booking when the result does not identify an appointment", async () => {
    (runPromptAi as jest.Mock).mockResolvedValue(JSON.stringify({ text: "Agendado!", appointment: {} }));
    (executeVoiceActions as jest.Mock).mockResolvedValue({ success: true });
    expect((await executeVoiceTurn(input)).response).toContain("Não consegui confirmar");
  });
  it("preserves ordinary conversational responses", async () => {
    (runPromptAi as jest.Mock).mockResolvedValue(JSON.stringify({ text: "Como posso ajudar?" }));
    const result = await executeVoiceTurn(input);
    expect(result.response).toBe("Como posso ajudar?");
    expect(result.actions).toEqual({});
    expect(executeVoiceActions).not.toHaveBeenCalled();
  });
  it("returns only action success, while formatting and synthesizing the full read result", async () => {
    (runPromptAi as jest.Mock).mockResolvedValue(JSON.stringify({ text: "Consulta", crm: { toolName: "list_professionals", args: {} } }));
    (executeVoiceActions as jest.Mock).mockResolvedValue({ success: true, professionals: [{ nome: "Amanda", email: "private@example.com" }], internalId: 987 });
    const result = await executeVoiceTurn(input);
    expect(result.actions).toEqual({ success: true });
    expect(result.response).toContain("Amanda");
    expect(synthesizeSpeech).toHaveBeenCalledWith(expect.objectContaining({ text: result.response }));
    expect(result.audio).toBe(Buffer.from("audio").toString("base64"));
  });
  it("does not expose internal reasons or other fields from failed actions", async () => {
    (runPromptAi as jest.Mock).mockResolvedValue(JSON.stringify({ text: "Consulta", crm: { toolName: "get_crm_context", args: {} } }));
    (executeVoiceActions as jest.Mock).mockResolvedValue({ success: false, reason: "private@example.com", internalId: 987 });
    const result = await executeVoiceTurn(input);
    expect(result.actions).toEqual({ success: false });
    expect(result.response).not.toContain("private@example.com");
    expect(synthesizeSpeech).toHaveBeenCalledWith(expect.objectContaining({ text: result.response }));
  });
  it.each(["Agendei sua consulta.", "Sua chamada foi transferida.", "Não agendei, mas registrei o pedido."])("does not speak or retain an unverified claim: %s", async text => {
    (runPromptAi as jest.Mock).mockResolvedValue(JSON.stringify({ text, end_call: true }));
    const result = await executeVoiceTurn(input);
    expect(result.response).toContain("Não consigo confirmar");
    expect(result.endCall).toBe(false);
    expect(executeVoiceActions).not.toHaveBeenCalled();
    expect(synthesizeSpeech).toHaveBeenCalledWith(expect.objectContaining({ text: result.response }));
    await executeVoiceTurn(input);
    expect((prepareVoiceRuntime as jest.Mock).mock.calls[1][2][1].content).toBe(result.response);
  });
  it.each(["Não agendei sua consulta.", "Sua consulta não foi agendada.", "Posso agendar para amanhã?", "Como posso ajudar?"])("preserves ordinary or negated speech: %s", async text => {
    (runPromptAi as jest.Mock).mockResolvedValue(JSON.stringify({ text }));
    expect((await executeVoiceTurn(input)).response).toBe(text);
  });
  it("does not speak an invalid model response even in safe mode", async () => {
    (SipCallLog.findOne as jest.Mock).mockResolvedValue({ companyId: 7, direction: "test", metadata: { test: true, voiceAgentId: 8 } });
    (runPromptAi as jest.Mock).mockResolvedValue("Agendei sua consulta!");
    const result = await executeVoiceTurn({ ...input, safeMode: true });
    expect(result.response).toContain("Não consigo confirmar");
    expect(result.endCall).toBe(false);
    expect(synthesizeSpeech).toHaveBeenCalledWith(expect.objectContaining({ text: result.response }));
  });
  it.each([
    { handoff: "false" },
    { end_call: "false" },
    { appointment: "yes" },
    { appointment: [] },
    { crm: "yes" },
    { crm: { toolName: 123 } },
    { crm: { toolName: "move_crm_stage", args: [] } }
  ])("rejects malformed action fields instead of executing them: %j", async fields => {
    (runPromptAi as jest.Mock).mockResolvedValue(JSON.stringify({ text: "Tudo certo!", ...fields }));
    const result = await executeVoiceTurn(input);
    expect(result.response).toContain("Não consigo confirmar");
    expect(result.handoff).toBe(false);
    expect(result.endCall).toBe(false);
    expect(executeVoiceActions).not.toHaveBeenCalled();
  });
  it("rejects multiple simultaneous actions and suppresses transfer", async () => {
    (runPromptAi as jest.Mock).mockResolvedValue(JSON.stringify({ text: "Transferido e agendado", appointment: {}, handoff: true, end_call: true }));
    const result = await executeVoiceTurn(input);
    expect(result.actions).toEqual({ success: false });
    expect(result.handoff).toBe(false); expect(result.endCall).toBe(false); expect(executeVoiceActions).not.toHaveBeenCalled();
  });
  it("does not start an action if cancellation occurs while the model responds", async () => {
    const controller = new AbortController();
    (runPromptAi as jest.Mock).mockImplementation(async () => { controller.abort(); return JSON.stringify({ text: "Agendado", appointment: {} }); });
    await expect(executeVoiceTurn(input, controller.signal)).rejects.toMatchObject({ statusCode: 499 });
    expect(executeVoiceActions).not.toHaveBeenCalled();
  });
});
