// Fuso horário da empresa (configuração geral do sistema, em Sistema >
// Configurações > Fuso horário). Define o que é "hoje" e o "mês atual" nas
// métricas. Padrão: São Paulo, Brasil. O DashboardLayout busca o valor em
// GET /settings/timezone e espelha no localStorage para leitura síncrona.

export const DEFAULT_TIMEZONE = "America/Sao_Paulo";
const STORAGE_KEY = "gf-timezone";
export const TIMEZONE_EVENT = "gf-timezone-changed";

export const isValidTimezone = (tz: string): boolean => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const getTimezone = (): string => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && isValidTimezone(stored)) return stored;
  } catch {
    // sem localStorage
  }
  return DEFAULT_TIMEZONE;
};

export const setTimezone = (tz: string): void => {
  const value = isValidTimezone(tz) ? tz : DEFAULT_TIMEZONE;
  try {
    const previous = localStorage.getItem(STORAGE_KEY);
    localStorage.setItem(STORAGE_KEY, value);
    if (previous !== value) window.dispatchEvent(new Event(TIMEZONE_EVENT));
  } catch {
    // sem localStorage
  }
};

const partsIn = (tz: string, date: Date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "";
  return { year: get("year"), month: get("month"), day: get("day"), weekday: get("weekday") };
};

// "YYYY-MM-DD" de hoje no fuso.
export const todayInTz = (tz: string = getTimezone()): string => {
  const { year, month, day } = partsIn(tz);
  return `${year}-${month}-${day}`;
};

// "YYYY-MM" do mês atual no fuso.
export const currentMonthKey = (tz: string = getTimezone()): string => {
  const { year, month } = partsIn(tz);
  return `${year}-${month}`;
};

export const currentYearKey = (tz: string = getTimezone()): string => partsIn(tz).year;

// Primeiro dia da semana (domingo) no fuso, "YYYY-MM-DD".
export const weekStartInTz = (tz: string = getTimezone()): string => {
  const today = todayInTz(tz);
  const [y, m, d] = today.split("-").map(Number);
  const asUtc = new Date(Date.UTC(y, m - 1, d));
  asUtc.setUTCDate(asUtc.getUTCDate() - asUtc.getUTCDay());
  return asUtc.toISOString().slice(0, 10);
};

const dateOnly = (value?: string | null): string => String(value || "").split("T")[0];

export const isCurrentMonth = (value?: string | null, tz: string = getTimezone()): boolean =>
  dateOnly(value).slice(0, 7) === currentMonthKey(tz);

export const isCurrentYear = (value?: string | null, tz: string = getTimezone()): boolean =>
  dateOnly(value).slice(0, 4) === currentYearKey(tz);

export const isToday = (value?: string | null, tz: string = getTimezone()): boolean =>
  dateOnly(value) === todayInTz(tz);

const MONTHS_PT = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

// "Setembro de 2026" do mês atual no fuso.
export const currentMonthLabel = (tz: string = getTimezone()): string => {
  const { year, month } = partsIn(tz);
  return `${MONTHS_PT[Number(month) - 1]} de ${year}`;
};

// "30 de setembro de 2026": data de hoje por extenso no fuso.
export const todayLongLabel = (tz: string = getTimezone()): string => {
  const { year, month, day } = partsIn(tz);
  return `${Number(day)} de ${MONTHS_PT[Number(month) - 1].toLowerCase()} de ${year}`;
};
