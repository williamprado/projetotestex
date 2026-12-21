import AiCopilotSetting from "../../models/AiCopilotSetting";
import Company from "../../models/Company";
import logger from "../../utils/logger";

// Identidade do Copiloto: quem ele é, de quem ele é e como ele fala.
//
// Antes disto, toda empresa ouvia a mesma abertura ("Sou o Copiloto IA do
// AtendZappy"), que é o nome do produto. Num sistema multiempresa isso quebra a
// ilusão logo na primeira mensagem: o gestor batizou o assistente e ele se
// apresenta com outro nome.

export const DEFAULT_ASSISTANT_NAME = "Jarvis";
export const DEFAULT_LANGUAGE = "pt-BR";
export const DEFAULT_TIMEZONE = "America/Sao_Paulo";

// Três idiomas de verdade, e não uma lista grande pela metade. Cada idioma
// aqui precisa de saudação e nome traduzidos abaixo; oferecer um que não tem
// tradução própria entregaria "bom dia" para quem escolheu outro idioma.
export const SUPPORTED_LANGUAGES = [
  { code: "pt-BR", label: "Português (Brasil)" },
  { code: "en-US", label: "English (US)" },
  { code: "es-ES", label: "Español" }
];

export const TONES = [
  {
    key: "proximo",
    label: "Próximo",
    description: "Cordial e pessoal, como um braço direito de confiança."
  },
  {
    key: "formal",
    label: "Formal",
    description: "Tratamento respeitoso e linguagem corporativa."
  },
  {
    key: "direto",
    label: "Direto",
    description: "Sem rodeios: número, leitura e próxima ação."
  },
  {
    key: "consultivo",
    label: "Consultivo",
    description: "Explica o porquê de cada número e questiona premissas."
  }
];

const LANGUAGE_NAMES: Record<string, string> = {
  "pt-BR": "português brasileiro",
  "en-US": "English (United States)",
  "es-ES": "español"
};

// Saudação nas quatro faixas que o usuário reconhece. A madrugada é separada de
// propósito: "boa noite" às três da manhã soa como despedida, não abertura.
const GREETINGS: Record<string, Record<string, string>> = {
  "pt-BR": {
    madrugada: "boa madrugada",
    manha: "bom dia",
    tarde: "boa tarde",
    noite: "boa noite"
  },
  "en-US": {
    madrugada: "good evening",
    manha: "good morning",
    tarde: "good afternoon",
    noite: "good evening"
  },
  "es-ES": {
    madrugada: "buenas madrugadas",
    manha: "buenos días",
    tarde: "buenas tardes",
    noite: "buenas noches"
  }
};

export type DayPeriod = "madrugada" | "manha" | "tarde" | "noite";

// Hora no fuso configurado, e não no fuso do servidor: o contêiner roda em UTC,
// então usar a hora local daria "boa noite" às seis da tarde de Brasília.
export const currentHourIn = (timezone: string): number => {
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone || DEFAULT_TIMEZONE,
      hour: "2-digit",
      hour12: false
    }).format(new Date());
    const hour = Number(formatted);
    return Number.isFinite(hour) ? hour % 24 : new Date().getHours();
  } catch {
    return new Date().getHours();
  }
};

export const periodOfDay = (hour: number): DayPeriod => {
  if (hour < 5) return "madrugada";
  if (hour < 12) return "manha";
  if (hour < 18) return "tarde";
  return "noite";
};

export const greetingFor = (language: string, timezone: string): string => {
  const table = GREETINGS[language] || GREETINGS[DEFAULT_LANGUAGE];
  return table[periodOfDay(currentHourIn(timezone))];
};

export const getCopilotSetting = async (
  companyId: number
): Promise<AiCopilotSetting> => {
  const existing = await AiCopilotSetting.findOne({ where: { companyId } });
  if (existing) return existing;

  // Primeira abertura: nasce com o padrão da casa, já usando a razão social
  // cadastrada como nome falado até o gestor trocar.
  const company = await Company.findByPk(companyId).catch(() => null);
  return AiCopilotSetting.create({
    companyId,
    assistantName: DEFAULT_ASSISTANT_NAME,
    companyDisplayName: company?.name || null,
    ownerTitle: "senhor",
    tone: "proximo",
    language: DEFAULT_LANGUAGE,
    timezone: DEFAULT_TIMEZONE,
    greetingEnabled: true,
    onboardingDone: false
  } as any);
};

const toneInstruction = (tone: string): string => {
  const found = TONES.find(item => item.key === tone);
  return found ? `${found.label}: ${found.description}` : TONES[0].description;
};

// Bloco que entra no início do prompt do sistema. Vem antes das regras técnicas
// de propósito: identidade primeiro, senão o modelo volta a se apresentar como
// o produto.
export const buildIdentityBlock = (setting: AiCopilotSetting): string => {
  const language = setting.language || DEFAULT_LANGUAGE;
  const languageName = LANGUAGE_NAMES[language] || language;
  const companyName = setting.companyDisplayName || "a empresa";
  const greeting = greetingFor(language, setting.timezone || DEFAULT_TIMEZONE);
  const hour = currentHourIn(setting.timezone || DEFAULT_TIMEZONE);

  const lines = [
    `IDENTIDADE:`,
    `- Seu nome é ${setting.assistantName || DEFAULT_ASSISTANT_NAME}. Você se apresenta por esse nome, nunca como "Copiloto IA do AtendZappy" nem como o nome do sistema.`,
    `- Você é o assistente de gestão de ${companyName}. Refira-se à empresa por esse nome.`,
    `- Trate quem fala com você como "${setting.ownerTitle || "senhor"}".`,
    `- Tom: ${toneInstruction(setting.tone)}`,
    `- Responda SEMPRE em ${languageName}, mesmo que a pergunta venha em outro idioma.`
  ];

  if (setting.greetingEnabled) {
    lines.push(
      `- Agora são ${String(hour).padStart(2, "0")}h no fuso da empresa, ou seja, "${greeting}". ` +
        `Ao abrir uma conversa ou responder a um cumprimento, comece com esse cumprimento correto para o horário. ` +
        `No meio de uma conversa já em andamento, não repita a saudação a cada resposta.`
    );
  }

  if (setting.personaNotes) {
    lines.push(`- Sobre você: ${setting.personaNotes}`);
  }

  return lines.join("\n");
};

// Versão curta para o canal (WhatsApp/Instagram), onde a primeira mensagem é a
// apresentação e não há tela para dar contexto.
export const buildChannelGreeting = async (
  companyId: number
): Promise<string> => {
  try {
    const setting = await getCopilotSetting(companyId);
    const greeting = greetingFor(
      setting.language || DEFAULT_LANGUAGE,
      setting.timezone || DEFAULT_TIMEZONE
    );
    const company = setting.companyDisplayName
      ? ` da ${setting.companyDisplayName}`
      : "";
    return `Oi ${setting.ownerTitle}, ${greeting}! Sou o ${setting.assistantName}, seu assistente de gestão${company}.`;
  } catch (err: any) {
    logger.debug(`[CopilotIdentity] saudação padrão: ${err?.message}`);
    return "";
  }
};

export default getCopilotSetting;
