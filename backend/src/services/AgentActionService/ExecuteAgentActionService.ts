import AppError from "../../errors/AppError";
import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import { executeCrmTool, isCrmToolName } from "../IntegrationsServices/AiCrmTools";
import ListPromptToolSettingsService from "../PromptToolSettingService/ListPromptToolSettingsService";
import listAgentProfessionals from "./ListAgentProfessionalsService";
import {
  createAgentAppointment,
  listAgentAgendas,
  listAgentAppointments,
  loadAgentAgendaPolicy,
  type CreateAgentAppointmentArgs,
  type ListAgentAgendasArgs,
  type ListAgentAppointmentsArgs
} from "./AgentAppointmentsService";
import { assertVoiceActionNotCancelled } from "../VoiceAgentService/AssertVoiceActionNotCancelled";

export type AgentActionSurface = "text" | "hub" | "voice";

export interface ExecuteAgentActionInput {
  companyId: number;
  promptId?: number | null;
  surface: AgentActionSurface;
  toolName: string;
  allowedTools?: string[] | null;
  args: Record<string, unknown>;
  ticket: Ticket;
  contact: Contact;
  signal?: AbortSignal;
}

export const AGENT_APPOINTMENT_TOOLS = ["list_agendas", "list_appointments", "create_appointment"];

export const isAgentActionName = (toolName: string): boolean =>
  isCrmToolName(toolName) ||
  toolName === "list_professionals" ||
  AGENT_APPOINTMENT_TOOLS.includes(toolName);

/** Shared tenant-scoped business action contract used by channel adapters. */
export const executeAgentAction = async ({
  companyId,
  promptId,
  surface,
  toolName,
  allowedTools,
  args,
  ticket,
  contact,
  signal
}: ExecuteAgentActionInput): Promise<any> => {
  if (!Number.isSafeInteger(companyId) || companyId < 1 || ticket.companyId !== companyId || contact.companyId !== companyId) {
    throw new AppError("Contexto da empresa inválido para a ação.", 403);
  }
  if ((promptId != null && (!Number.isSafeInteger(promptId) || promptId < 1)) || !isAgentActionName(toolName)) {
    throw new AppError("Ação do agente inválida.", 400);
  }

  if (allowedTools != null && !allowedTools.includes(toolName)) {
    throw new AppError("Ação não habilitada para este agente.", 403);
  }
  const currentPolicy = promptId == null
    ? null
    : await ListPromptToolSettingsService({ companyId, promptId, surface });
  if (currentPolicy !== null && !currentPolicy.includes(toolName)) {
    throw new AppError("Ação revogada ou não autorizada para este agente.", 403);
  }

  assertVoiceActionNotCancelled(signal);

  // Política de agendas do agente (Prompt.config: agentScheduleIds /
  // defaultScheduleId) — aplica às ferramentas de compromisso em qualquer
  // surface (texto, voz e hub), lida a cada execução como a política de tools.
  const agendaPolicy = AGENT_APPOINTMENT_TOOLS.includes(toolName)
    ? await loadAgentAgendaPolicy(companyId, promptId)
    : null;

  if (toolName === "list_professionals") return listAgentProfessionals(companyId, args);
  if (toolName === "list_agendas") {
    return listAgentAgendas(companyId, args as ListAgentAgendasArgs, agendaPolicy);
  }
  if (toolName === "list_appointments") {
    return listAgentAppointments(companyId, args as ListAgentAppointmentsArgs, agendaPolicy);
  }
  if (toolName === "create_appointment") {
    return createAgentAppointment({
      companyId,
      ticket,
      contact,
      args: args as CreateAgentAppointmentArgs,
      policy: agendaPolicy
    });
  }
  return executeCrmTool(toolName, args, ticket, contact, promptId ?? null, signal);
};

export default executeAgentAction;
