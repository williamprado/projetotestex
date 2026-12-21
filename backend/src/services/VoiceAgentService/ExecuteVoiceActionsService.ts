import Contact from "../../models/Contact"; import SipCallLog from "../../models/SipCallLog"; import Ticket from "../../models/Ticket"; import User from "../../models/User"; import VoiceToolExecution from "../../models/VoiceToolExecution";
import { createVoiceAppointment } from "../AppointmentServices/VoiceAppointmentService";
import executeAgentAction, { isAgentActionName } from "../AgentActionService/ExecuteAgentActionService";
import ListPromptToolSettingsService from "../PromptToolSettingService/ListPromptToolSettingsService";
import resolveVoiceActionIdempotencyKey, { voiceActionFingerprint } from "./VoiceActionIdempotency";
import { assertVoiceActionNotCancelled } from "./AssertVoiceActionNotCancelled";

export const executeVoiceActions = async (companyId: number, agentId: number, call: SipCallLog, turn: any, signal?: AbortSignal) => {
  assertVoiceActionNotCancelled(signal);
  const requested = turn?.appointment ? { toolName: "create_contact_schedule", args: turn.appointment } : turn?.crm?.toolName ? { toolName: String(turn.crm.toolName), args: turn.crm.args || {} } : turn?.handoff ? { toolName: "request_human_handoff", args: turn.crm || {} } : null;
  if (!requested) return {};
  if (call.companyId !== companyId) return { success: false, reason: "invalid_company_context" };
  const permissions = await ListPromptToolSettingsService({ companyId, promptId: agentId, surface: "voice" });
  assertVoiceActionNotCancelled(signal);
  if (!permissions?.includes(requested.toolName)) return { success: false, reason: "tool_not_authorized" };
  const readOnly =
    requested.toolName === "list_professionals" ||
    requested.toolName === "get_crm_context" ||
    requested.toolName === "list_agendas" ||
    requested.toolName === "list_appointments";
  const suppliedKey = String(requested.args.idempotencyKey || "");
  const idempotencyKey = resolveVoiceActionIdempotencyKey(
    String(call.callId),
    requested.toolName,
    suppliedKey,
    readOnly,
    requested.args
  );
  if (!idempotencyKey) return { success: false, reason: "invalid_idempotency_key" };
  const requestFingerprint = voiceActionFingerprint(agentId, call, requested.toolName, requested.args);
  const [execution, created] = await VoiceToolExecution.findOrCreate({ where: { companyId, idempotencyKey }, defaults: { companyId, sipCallLogId: call.id, voiceAgentId: agentId, toolName: requested.toolName, idempotencyKey, requestFingerprint, status: "processing", result: {} } as any });
  if (!created) {
    // Old records lack enough information to prove equivalence. Never replay or
    // retry them, and never disclose another agent's result on a key collision.
    if (!execution.requestFingerprint) return { success: false, reason: "idempotency_legacy_unverifiable" };
    if (execution.requestFingerprint !== requestFingerprint) return { success: false, reason: "idempotency_conflict" };
    if (execution.status === "completed" || execution.status === "rejected") return execution.result;
    if (execution.status === "processing") return { success: false, reason: "action_in_progress" };
    // Appointment creation is protected by a second unique key in Appointments.
    // A failed attempt can therefore be retried safely with the same arguments.
    // Other mutations remain blocked after an uncertain failure to avoid duplicates.
    if (execution.status !== "failed" || requested.toolName !== "create_contact_schedule") {
      return execution.result || { success: false, reason: "previous_execution_failed" };
    }
    const [claimed] = await VoiceToolExecution.update(
      { status: "processing", result: {} },
      { where: { id: execution.id, companyId, status: "failed" } }
    );
    if (!claimed) return { success: false, reason: "action_in_progress" };
  }
  let result: any;
  try {
    assertVoiceActionNotCancelled(signal);
    if (requested.toolName === "create_contact_schedule") {
      const user = call.userId ? await User.findOne({ where: { id: call.userId, companyId } }) : null;
      if (!user) throw new Error("voice call has no authorized user");
      assertVoiceActionNotCancelled(signal);
      const appointment = await createVoiceAppointment(companyId, user.id, user.profile, { ...requested.args, voiceAgentId: agentId, voiceCallId: call.id, contactId: call.contactId, idempotencyKey }, signal);
      result = { success: true, appointmentId: appointment.id };
    } else if (isAgentActionName(requested.toolName)) {
      const [ticket, contact] = await Promise.all([call.ticketId ? Ticket.findOne({ where: { id: call.ticketId, companyId } }) : null, call.contactId ? Contact.findOne({ where: { id: call.contactId, companyId } }) : null]);
      if (!ticket || !contact) throw new Error("voice call has no authorized CRM context");
      assertVoiceActionNotCancelled(signal);
      result = await executeAgentAction({
        companyId,
        promptId: agentId,
        surface: "voice",
        toolName: requested.toolName,
        allowedTools: permissions,
        args: requested.args,
        ticket,
        contact,
        signal
      });
    } else result = { success: false, reason: "unsupported_voice_tool" };
    // Read results may contain CRM data; keep them only in the current response.
    // Mutation results remain intact because they are needed for safe replay.
    const persistedResult = readOnly ? { success: result.success === true } : result;
    await execution.update({ status: result.success ? "completed" : "rejected", result: persistedResult }); return result;
  } catch (error: any) {
    const cancelled = error?.statusCode === 499;
    result = { success: false, reason: cancelled ? "cancelled" : "execution_failed" };
    await execution.update({ status: "failed", result });
    if (cancelled) throw error;
    return result;
  }
};
