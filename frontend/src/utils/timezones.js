// Fuso horário da empresa: configuração geral do sistema (Sistema >
// Configurações > Fuso horário). Define o que é "hoje", "mês atual" e
// horário local para todo o ecossistema (financeiro, IAs, agendamentos).
// Gravado em Settings com a chave "timezone"; padrão: São Paulo, Brasil.

export const DEFAULT_TIMEZONE = "America/Sao_Paulo";
export const TIMEZONE_SETTING_KEY = "timezone";

// Lista curada por país (os fusos mais usados pelos clientes). O grupo
// "Outros fusos" traz a lista completa do navegador, quando disponível.
export const TIMEZONE_GROUPS = [
  {
    country: "Brasil",
    options: [
      { value: "America/Sao_Paulo", label: "São Paulo, Rio, Brasília (horário de Brasília)" },
      { value: "America/Bahia", label: "Salvador (Bahia)" },
      { value: "America/Fortaleza", label: "Fortaleza, Ceará, Piauí, Maranhão" },
      { value: "America/Recife", label: "Recife, Pernambuco, Paraíba, RN" },
      { value: "America/Maceio", label: "Maceió, Sergipe" },
      { value: "America/Belem", label: "Belém, Amapá" },
      { value: "America/Araguaina", label: "Tocantins" },
      { value: "America/Cuiaba", label: "Cuiabá (Mato Grosso)" },
      { value: "America/Campo_Grande", label: "Campo Grande (Mato Grosso do Sul)" },
      { value: "America/Manaus", label: "Manaus (Amazonas), Roraima" },
      { value: "America/Porto_Velho", label: "Porto Velho (Rondônia)" },
      { value: "America/Boa_Vista", label: "Boa Vista (Roraima)" },
      { value: "America/Rio_Branco", label: "Rio Branco (Acre)" },
      { value: "America/Noronha", label: "Fernando de Noronha" },
    ],
  },
  {
    country: "Estados Unidos",
    options: [
      { value: "America/New_York", label: "Nova York, Miami (Eastern)" },
      { value: "America/Chicago", label: "Chicago, Houston (Central)" },
      { value: "America/Denver", label: "Denver (Mountain)" },
      { value: "America/Phoenix", label: "Phoenix (Arizona)" },
      { value: "America/Los_Angeles", label: "Los Angeles, São Francisco (Pacific)" },
      { value: "America/Anchorage", label: "Anchorage (Alasca)" },
      { value: "Pacific/Honolulu", label: "Honolulu (Havaí)" },
    ],
  },
  {
    country: "Portugal",
    options: [
      { value: "Europe/Lisbon", label: "Lisboa, Porto" },
      { value: "Atlantic/Azores", label: "Açores" },
    ],
  },
  {
    country: "América Latina",
    options: [
      { value: "America/Argentina/Buenos_Aires", label: "Argentina (Buenos Aires)" },
      { value: "America/Santiago", label: "Chile (Santiago)" },
      { value: "America/Montevideo", label: "Uruguai (Montevidéu)" },
      { value: "America/Asuncion", label: "Paraguai (Assunção)" },
      { value: "America/La_Paz", label: "Bolívia (La Paz)" },
      { value: "America/Lima", label: "Peru (Lima)" },
      { value: "America/Bogota", label: "Colômbia (Bogotá)" },
      { value: "America/Caracas", label: "Venezuela (Caracas)" },
      { value: "America/Guayaquil", label: "Equador (Quito)" },
      { value: "America/Mexico_City", label: "México (Cidade do México)" },
      { value: "America/Panama", label: "Panamá" },
    ],
  },
  {
    country: "Canadá",
    options: [
      { value: "America/Toronto", label: "Toronto, Montreal" },
      { value: "America/Vancouver", label: "Vancouver" },
    ],
  },
  {
    country: "Europa",
    options: [
      { value: "Europe/London", label: "Reino Unido (Londres)" },
      { value: "Europe/Madrid", label: "Espanha (Madri)" },
      { value: "Europe/Paris", label: "França (Paris)" },
      { value: "Europe/Berlin", label: "Alemanha (Berlim)" },
      { value: "Europe/Rome", label: "Itália (Roma)" },
      { value: "Europe/Amsterdam", label: "Holanda (Amsterdã)" },
      { value: "Europe/Zurich", label: "Suíça (Zurique)" },
      { value: "Europe/Dublin", label: "Irlanda (Dublin)" },
    ],
  },
  {
    country: "África",
    options: [
      { value: "Africa/Luanda", label: "Angola (Luanda)" },
      { value: "Africa/Maputo", label: "Moçambique (Maputo)" },
      { value: "Atlantic/Cape_Verde", label: "Cabo Verde" },
      { value: "Africa/Johannesburg", label: "África do Sul (Joanesburgo)" },
    ],
  },
  {
    country: "Ásia e Oceania",
    options: [
      { value: "Asia/Dubai", label: "Emirados Árabes (Dubai)" },
      { value: "Asia/Tokyo", label: "Japão (Tóquio)" },
      { value: "Asia/Shanghai", label: "China (Xangai)" },
      { value: "Asia/Singapore", label: "Singapura" },
      { value: "Asia/Kolkata", label: "Índia (Nova Délhi)" },
      { value: "Australia/Sydney", label: "Austrália (Sydney)" },
      { value: "Pacific/Auckland", label: "Nova Zelândia (Auckland)" },
    ],
  },
];

export const isValidTimezone = (tz) => {
  if (typeof tz !== "string" || !tz.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz.trim() });
    return true;
  } catch (err) {
    return false;
  }
};

// Todos os fusos que o navegador conhece, excluindo os já listados por país.
export const getAllTimezones = () => {
  const known = new Set(TIMEZONE_GROUPS.flatMap((g) => g.options.map((o) => o.value)));
  let list = [];
  try {
    if (typeof Intl.supportedValuesOf === "function") {
      list = Intl.supportedValuesOf("timeZone");
    }
  } catch (err) {
    list = [];
  }
  return list.filter((tz) => !known.has(tz));
};

// Rótulo amigável do fuso (ex.: "São Paulo, Rio, Brasília (horário de Brasília)")
export const timezoneLabel = (tz) => {
  for (const group of TIMEZONE_GROUPS) {
    const option = group.options.find((o) => o.value === tz);
    if (option) return `${option.label} · ${group.country}`;
  }
  return String(tz || "").replace(/_/g, " ");
};

// Diferença do fuso para o UTC em minutos, no instante informado.
const offsetMinutes = (tz, date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
};

// "UTC-03:00", "UTC+00:00", "UTC+05:30"
export const timezoneOffsetLabel = (tz) => {
  try {
    const minutes = offsetMinutes(tz);
    const sign = minutes >= 0 ? "+" : "-";
    const abs = Math.abs(minutes);
    const hh = String(Math.floor(abs / 60)).padStart(2, "0");
    const mm = String(abs % 60).padStart(2, "0");
    return `UTC${sign}${hh}:${mm}`;
  } catch (err) {
    return "";
  }
};

// Data e hora atuais no fuso, em pt-BR (ex.: "22/09/2026, 12:08:22")
export const nowInTzLabel = (tz) => {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: tz,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).format(new Date());
  } catch (err) {
    return "";
  }
};
