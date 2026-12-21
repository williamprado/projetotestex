import Company from "../../models/Company";
import Prompt from "../../models/Prompt";
import SipCallLog from "../../models/SipCallLog";
import { synthesizeSpeech } from "../AIProviderService/AiSpeechService";
import { runPromptAi } from "../AiExternalAgentServices/SystemPromptAiService";
import AppError from "../../errors/AppError";
import logger from "../../utils/logger";
import { prepareVoiceRuntime, assertVoiceContext, voiceExecutionError } from "./VoiceContextService";
import { isVoiceCapableAgent } from "./FindVoiceAgentService";
import { voiceActionResponse } from "./VoiceActionResponse";
import { hasUnverifiedVoiceClaim, UNVERIFIED_VOICE_RESPONSE } from "./GuardVoiceFreeResponse";

export interface VoiceTurnInput { tenantId: string; companyId: number; agentId: number; callId: string; transcript: string; safeMode?: boolean; }
const memory = new Map<string, Array<{ role: string; content: string }>>();
const MAX_SESSIONS = 1000;
const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

// Malformed action fields must never be interpreted via JavaScript truthiness.
const hasValidActionFields = (value: Record<string, unknown>): boolean => {
  for (const key of ["handoff", "end_call"]) {
    if (value[key] !== undefined && typeof value[key] !== "boolean") return false;
  }
  if (value.appointment !== undefined && value.appointment !== null && !isObject(value.appointment)) return false;
  if (value.crm !== undefined && value.crm !== null) {
    if (!isObject(value.crm)) return false;
    if (value.crm.toolName !== undefined && typeof value.crm.toolName !== "string") return false;
    if (value.crm.args !== undefined && !isObject(value.crm.args)) return false;
  }
  return true;
};

// Modelos conversáveis respondem com cortesia ("Claro! Aqui está...") ou
// blocos de código ao redor do JSON. O parser anterior aceitava apenas texto
// limpo; qualquer prosa descartava um turno que estava, na verdade, correto.
export const extractTurnJson = (text: string): any => {
  const cleaned = String(text || "").replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/g, "").trim();
  const candidates: string[] = [cleaned];
  const start = cleaned.indexOf("{");
  if (start >= 0) {
    // Primeiro objeto balanceado, respeitando strings e escapes de JSON.
    let depth = 0, inString = false, escaped = false;
    for (let index = start; index < cleaned.length; index++) {
      const char = cleaned[index];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === "\"") inString = false;
        continue;
      }
      if (char === "\"") { inString = true; continue; }
      if (char === "{") depth++;
      else if (char === "}") {
        depth--;
        if (depth === 0) { candidates.push(cleaned.slice(start, index + 1)); break; }
      }
    }
  }
  for (const candidate of candidates) {
    if (!candidate) continue;
    try { return JSON.parse(candidate); } catch (_) { /* next candidate */ }
  }
  return null;
};

export const clearVoiceMemory = (companyId?: number, agentId?: number, callId?: string) => {
  if (companyId === undefined || agentId === undefined || !callId) {
    memory.clear();
    return;
  }
  memory.delete(`${companyId}:${agentId}:${callId}`);
};

export const executeVoiceTurn = async (input: VoiceTurnInput, signal?: AbortSignal) => {
  if (input.tenantId !== String(input.companyId)) throw new AppError("Empresa inválida para esta sessão de voz.", 403);
  const [company, prompt, call] = await Promise.all([
    Company.findByPk(input.companyId),
    Prompt.findOne({ where: { id: input.agentId, companyId: input.companyId } }),
    SipCallLog.findOne({ where: { callId: input.callId, companyId: input.companyId } })
  ]);
  if (!company || !company.status) throw new AppError("Empresa indisponível.", 404);
  const authorizedTest = input.safeMode === true && call?.direction === "test" &&
    call.metadata?.test === true && Number(call.metadata?.voiceAgentId) === input.agentId;
  if (!prompt || (!isVoiceCapableAgent(prompt) && !authorizedTest)) throw new AppError("Agente indisponível.", 404);
  if (prompt.config?.voiceAgent?.active === false) throw new AppError("Agente de voz inativo.", 409);
  if (!call) throw new AppError("Sessão de voz indisponível.", 404);
  if (input.safeMode && !authorizedTest) throw new AppError("Sessão de teste indisponível.", 404);
  if (!input.safeMode && call.direction === "test") throw new AppError("Sessão de voz indisponível.", 404);
  if (signal?.aborted) throw new AppError("Teste cancelado.", 499);

  const key = `${input.companyId}:${input.agentId}:${input.callId}`;
  if (!memory.has(key) && memory.size >= MAX_SESSIONS) memory.delete(memory.keys().next().value as string);
  const history = memory.get(key) || [];
  let prepared: Awaited<ReturnType<typeof prepareVoiceRuntime>> | undefined;
  let lastAttempt: { provider: string; model: string } | undefined;
  try {
    prepared = await prepareVoiceRuntime(input.companyId, prompt, history, input.transcript);
    const { resolved, systemMsg, userMsg, maxOutputTokens, chain } = prepared;
    // Saída estruturada em JSON ainda é prosa para o modelo: temperatura alta
    // aumenta respostas quebradas. O limite de 0.7 preserva variações de tom
    // com segurança de formato. O clamp é registrado para não mudar o
    // comportamento de chamadas reais sem nenhum rastro.
    const originalTemperature = Number(prompt.temperature) || 0.3;
    const voiceTemperature = Math.max(0, Math.min(originalTemperature, 0.7));
    if (voiceTemperature !== originalTemperature) logger.info({ event: "voice_temperature_clamped", companyId: input.companyId, agentId: input.agentId, originalTemperature, voiceTemperature });
    // Em teste, uma segunda tentativa com instrução reforçada evita que o
    // operador perca minutos de validação por um deslize de formato do modelo.
    const maxAttempts = input.safeMode ? 2 : 1;
    let turn: any;
    let rawPreview: string | undefined;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (signal?.aborted) throw new AppError("Teste cancelado.", 499);
      const formatNudge = attempt > 1
        ? "\nATENÇÃO: a resposta anterior foi inválida. Responda EXCLUSIVAMENTE com um objeto JSON válido como especificado acima, sem texto, comentários ou blocos de código fora do JSON."
        : "";
      const raw = await runPromptAi(input.companyId, systemMsg + formatNudge, userMsg, voiceTemperature, maxOutputTokens, 1, {
        resolved, beforeAttempt: config => {
          lastAttempt = { provider: config.provider, model: config.model };
          return assertVoiceContext(config, systemMsg + formatNudge, userMsg, maxOutputTokens);
        }
      });
      rawPreview = String(raw || "");
      turn = extractTurnJson(raw);
      if (isObject(turn) && typeof turn.text === "string" && turn.text.trim() && hasValidActionFields(turn)) {
        if (attempt > 1) logger.info({ event: "voice_turn_recovered", companyId: input.companyId, agentId: input.agentId, attempt });
        break;
      }
      turn = null;
    }
    const invalidTurn = !turn;
    if (invalidTurn) {
      // O fallback silencioso escondia a causa raiz do teste do operador.
      // Agora o motivo fica no log com um preview curto da resposta crua.
      logger.warn({ event: "voice_turn_fallback", companyId: input.companyId, agentId: input.agentId,
        safeMode: Boolean(input.safeMode), reason: "invalid_turn",
        rawPreview: rawPreview!.slice(0, 240),
        rawLength: String(rawPreview || "").length });
      turn = { text: UNVERIFIED_VOICE_RESPONSE, intent: "conversation", handoff: false, end_call: false, crm: {} };
    }
    if (signal?.aborted) throw new AppError("Teste cancelado.", 499);
    const requestedActions = Number(Boolean(turn.appointment)) + Number(Boolean(turn.crm?.toolName)) + Number(Boolean(turn.handoff));
    const actionResult = !input.safeMode && requestedActions === 1
      ? await import("./ExecuteVoiceActionsService").then(module => {
          if (signal?.aborted) throw new AppError("Teste cancelado.", 499);
          return module.executeVoiceActions(input.companyId, input.agentId, call, turn, signal);
        })
      : requestedActions ? { success: false, reason: input.safeMode ? "test_not_executed" : "ambiguous_actions" } : {};
    // Replace speculative text when a structured action was not confirmed.
    // The free-text guard catches common claims but is not a semantic guarantee.
    const unverifiedClaim = !requestedActions && hasUnverifiedVoiceClaim(turn.text);
    if (unverifiedClaim) logger.warn({ event: "voice_turn_fallback", companyId: input.companyId, agentId: input.agentId,
      safeMode: Boolean(input.safeMode), reason: "unverified_claim", rawPreview: String(turn.text || "").slice(0, 240) });
    const response = requestedActions ? voiceActionResponse(turn, actionResult, Boolean(input.safeMode)) : unverifiedClaim ? UNVERIFIED_VOICE_RESPONSE : turn.text;
    // A successful CRM action is not proof of a real voice transfer.
    const handoff = false;
    const endCall = requestedActions || invalidTurn || unverifiedClaim ? false : Boolean(turn.end_call);
    const voice = prompt.voice && prompt.voice !== "texto" ? prompt.voice : undefined;
    const audio = await synthesizeSpeech({ text: response, companyId: input.companyId, voice, signal, timeoutMs: 30000, chain });
    history.push({ role: "user", content: input.transcript }, { role: "assistant", content: response });
    memory.set(key, history.slice(-Math.max(2, (prompt.maxMessages || 10) * 2)));
    // The formatter above consumes the full result, but clients need only the
    // execution outcome, never internal CRM records, identifiers or reasons.
    const actions = typeof (actionResult as any)?.success === "boolean"
      ? { success: (actionResult as any).success as boolean }
      : {};
    return { transcript: input.transcript, response, intent: requestedActions || invalidTurn || unverifiedClaim ? "conversation" : (turn.intent === "end_call" ? "end_call" : "conversation"), handoff, endCall, actions, audio: audio.audio.toString("base64"), audioContentType: audio.contentType, audioProvider: audio.resolvedProvider, fallbackIndex: audio.fallbackIndex };
  } catch (error: any) {
    logger.warn({ event: "voice_turn_failed", companyId: input.companyId, agentId: input.agentId,
      provider: lastAttempt?.provider || prepared?.runtime.provider, model: lastAttempt?.model || prepared?.runtime.model, code: error?.code,
      status: error?.status || error?.statusCode || error?.response?.status });
    throw voiceExecutionError(error, lastAttempt || prepared?.resolved);
  }
};
