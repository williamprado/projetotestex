import Setting from "../models/Setting";

// Período de teste das contas criadas pelo cadastro público. Configurável
// pelo superadmin (Whitelabel > Período de Teste, chave "trialDays" da
// empresa 1). Padrão: 14 dias.
export const TRIAL_DAYS_SETTING_KEY = "trialDays";
export const DEFAULT_TRIAL_DAYS = 14;
const MIN_TRIAL_DAYS = 1;
const MAX_TRIAL_DAYS = 365;

export const normalizeTrialDays = (value: unknown): number => {
  const parsed = parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(parsed) || parsed < MIN_TRIAL_DAYS) return DEFAULT_TRIAL_DAYS;
  return Math.min(parsed, MAX_TRIAL_DAYS);
};

export const getTrialDays = async (): Promise<number> => {
  try {
    const setting = await Setting.findOne({ where: { companyId: 1, key: TRIAL_DAYS_SETTING_KEY } });
    if (!setting?.value) return DEFAULT_TRIAL_DAYS;
    return normalizeTrialDays(setting.value);
  } catch {
    return DEFAULT_TRIAL_DAYS;
  }
};

// Data de vencimento do teste (YYYY-MM-DD), sempre calculada no servidor.
export const getTrialDueDate = (trialDays: number, from: Date = new Date()): string => {
  const due = new Date(from.getTime());
  due.setDate(due.getDate() + trialDays);
  return due.toISOString().split("T")[0];
};
