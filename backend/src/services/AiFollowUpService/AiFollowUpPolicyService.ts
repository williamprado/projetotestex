import AiFollowUpPolicy from "../../models/AiFollowUpPolicy";
import Pipeline from "../../models/Pipeline";
import PipelineStage from "../../models/PipelineStage";
import Whatsapp from "../../models/Whatsapp";
import AppError from "../../errors/AppError";

// Política do follow-up autônomo: horários de ANÁLISE (a IA lê as conversas
// e decide quem precisa de follow-up) e horários de DISPARO (envia o que foi
// decidido), com limites para não virar perseguição.

export const AI_FOLLOW_UP_MODES = ["auto", "approval"] as const;
export type AiFollowUpMode = (typeof AI_FOLLOW_UP_MODES)[number];

export interface AiFollowUpPolicyInput {
  enabled?: boolean;
  mode?: string;
  timezone?: string;
  analysisTimes?: string[];
  dispatchTimes?: string[];
  lookbackDays?: number;
  minSilenceMinutes?: number;
  maxAttempts?: number;
  minHoursBetweenAttempts?: number;
  startHour?: number;
  endHour?: number;
  weekdaysOnly?: boolean;
  onlyWithOpportunity?: boolean;
  pipelineIds?: number[];
  excludedStageIds?: number[];
  whatsappIds?: number[];
  dailyLimit?: number;
  maxAnalysisPerRun?: number;
  instructions?: string | null;
  resumeAttendantAi?: boolean;
}

export const DEFAULT_ANALYSIS_TIMES = ["07:00", "11:00", "15:00"];
export const DEFAULT_DISPATCH_TIMES = ["08:00", "17:00"];

const clampInt = (value: any, min: number, max: number, fallback: number): number => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
};

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

// Normaliza lista de horários "HH:MM": remove inválidos e duplicados, ordena.
// Lista vazia é permitida (ex.: só análise, disparo manual); quem decide se
// isso é aceitável é savePolicy.
export const normalizeTimes = (value: any): string[] => {
  const raw: any[] = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[,;\s]+/)
      : [];
  const clean = raw
    .map(item => String(item || "").trim())
    .map(item => (/^\d{1,2}:\d{2}$/.test(item) ? item.padStart(5, "0") : item))
    .filter(item => TIME_RE.test(item));
  const unique = Array.from(new Set(clean)).sort();
  return unique.slice(0, 12);
};

// Mantém só os ids que pertencem à empresa (integridade: um id de outra
// empresa nunca lê nada, mas silenciosamente esvaziaria o escopo).
const ownIds = async (model: any, companyId: number, ids: number[]): Promise<number[]> => {
  if (!ids.length) return [];
  const rows = await model.findAll({ where: { id: ids, companyId }, attributes: ["id"] });
  return rows.map((row: any) => Number(row.id));
};

const normalizeIdList = (value: any): number[] => {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .map(item => Number(item))
        .filter(item => Number.isInteger(item) && item > 0)
    )
  );
};

const isValidTimezone = (tz: string): boolean => {
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const getOrCreatePolicy = async (companyId: number): Promise<AiFollowUpPolicy> => {
  const existing = await AiFollowUpPolicy.findOne({ where: { companyId } });
  if (existing) return existing;
  return AiFollowUpPolicy.create({
    companyId,
    enabled: false,
    mode: "auto",
    timezone: "America/Sao_Paulo",
    analysisTimes: DEFAULT_ANALYSIS_TIMES,
    dispatchTimes: DEFAULT_DISPATCH_TIMES,
    pipelineIds: [],
    excludedStageIds: [],
    whatsappIds: []
  } as any);
};

export const savePolicy = async (
  companyId: number,
  input: AiFollowUpPolicyInput
): Promise<AiFollowUpPolicy> => {
  const policy = await getOrCreatePolicy(companyId);
  const patch: Record<string, any> = {};

  if (typeof input.enabled === "boolean") patch.enabled = input.enabled;
  if (typeof input.mode === "string") {
    if (!AI_FOLLOW_UP_MODES.includes(input.mode as AiFollowUpMode)) {
      throw new AppError("Modo inválido: use auto ou approval.", 400);
    }
    patch.mode = input.mode;
  }
  if (typeof input.timezone === "string" && input.timezone.trim()) {
    if (!isValidTimezone(input.timezone.trim())) {
      throw new AppError("Fuso horário inválido.", 400);
    }
    patch.timezone = input.timezone.trim();
  }
  if (input.analysisTimes !== undefined) {
    patch.analysisTimes = normalizeTimes(input.analysisTimes);
  }
  if (input.dispatchTimes !== undefined) {
    patch.dispatchTimes = normalizeTimes(input.dispatchTimes);
  }
  if (input.lookbackDays !== undefined) patch.lookbackDays = clampInt(input.lookbackDays, 1, 90, 7);
  if (input.minSilenceMinutes !== undefined) {
    patch.minSilenceMinutes = clampInt(input.minSilenceMinutes, 30, 10080, 120);
  }
  if (input.maxAttempts !== undefined) patch.maxAttempts = clampInt(input.maxAttempts, 1, 10, 3);
  if (input.minHoursBetweenAttempts !== undefined) {
    patch.minHoursBetweenAttempts = clampInt(input.minHoursBetweenAttempts, 1, 168, 20);
  }
  if (input.startHour !== undefined) patch.startHour = clampInt(input.startHour, 0, 23, 8);
  if (input.endHour !== undefined) patch.endHour = clampInt(input.endHour, 1, 24, 20);
  if (typeof input.weekdaysOnly === "boolean") patch.weekdaysOnly = input.weekdaysOnly;
  if (typeof input.onlyWithOpportunity === "boolean") patch.onlyWithOpportunity = input.onlyWithOpportunity;
  if (input.pipelineIds !== undefined) {
    patch.pipelineIds = await ownIds(Pipeline, companyId, normalizeIdList(input.pipelineIds));
  }
  if (input.excludedStageIds !== undefined) {
    patch.excludedStageIds = await ownIds(PipelineStage, companyId, normalizeIdList(input.excludedStageIds));
  }
  if (input.whatsappIds !== undefined) {
    patch.whatsappIds = await ownIds(Whatsapp, companyId, normalizeIdList(input.whatsappIds));
  }
  if (input.dailyLimit !== undefined) patch.dailyLimit = clampInt(input.dailyLimit, 1, 5000, 100);
  if (input.maxAnalysisPerRun !== undefined) {
    patch.maxAnalysisPerRun = clampInt(input.maxAnalysisPerRun, 5, 500, 60);
  }
  if (input.instructions !== undefined) {
    patch.instructions = String(input.instructions || "").trim().slice(0, 4000) || null;
  }
  if (typeof input.resumeAttendantAi === "boolean") patch.resumeAttendantAi = input.resumeAttendantAi;

  const start = patch.startHour ?? policy.startHour;
  const end = patch.endHour ?? policy.endHour;
  if (end <= start) {
    throw new AppError("O horário final deve ser maior que o inicial.", 400);
  }

  // Ligado sem horário de análise não faz nada: melhor avisar do que salvar.
  const enabled = patch.enabled ?? policy.enabled;
  const analysisTimes = patch.analysisTimes ?? policy.analysisTimes ?? [];
  if (enabled && !analysisTimes.length) {
    throw new AppError("Informe ao menos um horário de análise para ligar o follow-up autônomo.", 400);
  }

  await policy.update(patch);
  return policy;
};

// ── Fuso horário e horários ────────────────────────────────────────────────
export interface LocalNow {
  hhmm: string;
  isoDate: string;
  weekday: number; // 0 = domingo
  hour: number;
  minute: number;
}

// Cache por fuso: nextOccurrence chama isto milhares de vezes por consulta.
const formatterCache = new Map<string, Intl.DateTimeFormat>();

const getFormatter = (timezone: string): Intl.DateTimeFormat => {
  let tz = timezone || "America/Sao_Paulo";
  if (!isValidTimezone(tz)) tz = "America/Sao_Paulo";
  let formatter = formatterCache.get(tz);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    });
    formatterCache.set(tz, formatter);
  }
  return formatter;
};

export const getLocalNow = (timezone: string, at: Date = new Date()): LocalNow => {
  const formatter = getFormatter(timezone);
  const parts = formatter.formatToParts(at);
  const get = (type: string) => parts.find(part => part.type === type)?.value || "";
  const hour = Number(get("hour")) % 24;
  const minute = Number(get("minute"));
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    hhmm: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    isoDate: `${get("year")}-${get("month")}-${get("day")}`,
    weekday: weekdayMap[get("weekday")] ?? at.getDay(),
    hour,
    minute
  };
};

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

// Horários da lista que "venceram" nos últimos `toleranceMinutes` minutos
// (inclusive agora). Usado pelo agendador de minuto em minuto: se o processo
// perdeu o minuto exato, ainda executa dentro da tolerância.
export const dueSlots = (
  times: string[],
  now: LocalNow,
  toleranceMinutes = 5
): string[] => {
  const nowMin = now.hour * 60 + now.minute;
  return (times || []).filter(time => {
    if (!TIME_RE.test(time)) return false;
    const diff = nowMin - toMinutes(time);
    return diff >= 0 && diff <= toleranceMinutes;
  });
};

// Próxima ocorrência (Date, UTC) de um dos horários da lista no fuso dado.
export const nextOccurrence = (
  times: string[],
  timezone: string,
  from: Date = new Date()
): Date | null => {
  const list = (times || []).filter(time => TIME_RE.test(time)).sort();
  if (!list.length) return null;

  // Avança minuto a minuto no máximo 2 dias: simples e imune a DST.
  const limit = 48 * 60;
  const start = new Date(from.getTime() + 60 * 1000);
  start.setSeconds(0, 0);
  for (let i = 0; i < limit; i += 1) {
    const candidate = new Date(start.getTime() + i * 60 * 1000);
    const local = getLocalNow(timezone, candidate);
    if (list.includes(local.hhmm)) return candidate;
  }
  return null;
};

export const withinBusinessWindow = (policy: AiFollowUpPolicy, now: LocalNow): boolean => {
  if (policy.weekdaysOnly && (now.weekday === 0 || now.weekday === 6)) return false;
  return now.hour >= policy.startHour && now.hour < policy.endHour;
};

// Início do dia local da empresa, em UTC (limite diário e "enviados hoje").
export const startOfLocalDay = (timezone: string, at: Date = new Date()): Date => {
  const local = getLocalNow(timezone, at);
  const minutesIntoDay = local.hour * 60 + local.minute;
  const start = new Date(at.getTime() - minutesIntoDay * 60 * 1000);
  start.setSeconds(0, 0);
  return start;
};

// Formata uma data no fuso da empresa (prompts da IA).
export const formatLocal = (timezone: string, value: Date | string | null | undefined, withYear = false): string => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  const local = getLocalNow(timezone, date);
  const [year, month, day] = local.isoDate.split("-");
  return withYear ? `${day}/${month}/${year} ${local.hhmm}` : `${day}/${month} ${local.hhmm}`;
};

export const serializePolicy = (policy: AiFollowUpPolicy) => ({
  id: policy.id,
  companyId: policy.companyId,
  enabled: Boolean(policy.enabled),
  mode: policy.mode || "auto",
  timezone: policy.timezone || "America/Sao_Paulo",
  analysisTimes: Array.isArray(policy.analysisTimes) ? policy.analysisTimes : [],
  dispatchTimes: Array.isArray(policy.dispatchTimes) ? policy.dispatchTimes : [],
  lookbackDays: policy.lookbackDays,
  minSilenceMinutes: policy.minSilenceMinutes,
  maxAttempts: policy.maxAttempts,
  minHoursBetweenAttempts: policy.minHoursBetweenAttempts,
  startHour: policy.startHour,
  endHour: policy.endHour,
  weekdaysOnly: Boolean(policy.weekdaysOnly),
  onlyWithOpportunity: Boolean(policy.onlyWithOpportunity),
  pipelineIds: Array.isArray(policy.pipelineIds) ? policy.pipelineIds : [],
  excludedStageIds: Array.isArray(policy.excludedStageIds) ? policy.excludedStageIds : [],
  whatsappIds: Array.isArray(policy.whatsappIds) ? policy.whatsappIds : [],
  dailyLimit: policy.dailyLimit,
  maxAnalysisPerRun: policy.maxAnalysisPerRun,
  instructions: policy.instructions || "",
  resumeAttendantAi: policy.resumeAttendantAi !== false,
  lastAnalysisAt: policy.lastAnalysisAt,
  lastDispatchAt: policy.lastDispatchAt,
  nextAnalysisAt: nextOccurrence(policy.analysisTimes || [], policy.timezone),
  nextDispatchAt: nextOccurrence(policy.dispatchTimes || [], policy.timezone)
});
