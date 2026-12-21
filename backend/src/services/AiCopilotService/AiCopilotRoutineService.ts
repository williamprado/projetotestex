import { Op } from "sequelize";
import AiCopilotRoutine from "../../models/AiCopilotRoutine";
import AiCopilotConversation from "../../models/AiCopilotConversation";
import Company from "../../models/Company";
import Plan from "../../models/Plan";
import AiCopilotChatService from "./AiCopilotChatService";
import GetDefaultWhatsApp from "../../helpers/GetDefaultWhatsApp";
import Whatsapp from "../../models/Whatsapp";
import { SendMessage } from "../../helpers/SendMessage";
import CheckContactNumber from "../WbotServices/CheckNumber";
import logger from "../../utils/logger";

const TIMEZONE = "America/Sao_Paulo";

// Prompts dos templates prontos. O modelo consulta as tools e monta o relatório.
const TEMPLATE_PROMPTS: Record<string, string> = {
  morning_briefing: `Monte o briefing da manhã da minha operação para eu começar o dia. Consulte os dados e traga:
1. Situação do funil de vendas (visão geral do CRM)
2. Leads esfriando que precisam de follow-up hoje (top 5)
3. Situação do atendimento (tickets abertos/pendentes agora)
Finalize com as 3 ações mais importantes do dia. Seja direto — formato de mensagem de WhatsApp, sem markdown de títulos, use emojis com moderação.`,
  eod_summary: `Monte o fechamento do dia da minha operação. Consulte os dados e traga:
1. Como foi o atendimento hoje (tickets criados/resolvidos, o que ficou pendente)
2. Movimentação do funil de vendas
3. Desempenho dos atendentes no dia
Finalize com os pontos de atenção para amanhã. Seja direto — formato de mensagem de WhatsApp, sem markdown de títulos, use emojis com moderação.`,
  weekly_summary: `Monte o resumo semanal da minha operação. Consulte os dados dos últimos 7 dias e traga:
1. Funil de vendas: totais, conversão e valor em pipeline
2. Atendimento: volume de tickets e desempenho por atendente
3. Campanhas recentes e resultados
Finalize com as prioridades da próxima semana. Seja direto — formato de mensagem de WhatsApp, sem markdown de títulos, use emojis com moderação.`
};

export const resolveRoutinePrompt = (routine: AiCopilotRoutine): string => {
  if (routine.template === "custom" && routine.prompt?.trim()) {
    return routine.prompt.trim();
  }
  return TEMPLATE_PROMPTS[routine.template] || TEMPLATE_PROMPTS.morning_briefing;
};

const ensureRoutineConversation = async (
  routine: AiCopilotRoutine
): Promise<AiCopilotConversation> => {
  if (routine.conversationId) {
    const existing = await AiCopilotConversation.findOne({
      where: { id: routine.conversationId, companyId: routine.companyId }
    });
    if (existing) return existing;
  }

  const conversation = await AiCopilotConversation.create({
    companyId: routine.companyId,
    userId: routine.userId,
    title: `Rotina: ${routine.name}`.slice(0, 60)
  } as any);

  await routine.update({ conversationId: conversation.id } as any);
  return conversation;
};

const deliverViaWhatsApp = async (
  routine: AiCopilotRoutine,
  reply: string
): Promise<void> => {
  const number = (routine.whatsappNumber || "").replace(/\D/g, "");
  if (!number) {
    throw new Error("Rotina sem número de WhatsApp de destino.");
  }

  // Canal escolhido na rotina. Sem escolha, segue a conexão padrão da empresa
  // — o comportamento que valia quando a rotina não tinha canal.
  let whatsapp: Whatsapp | null = null;
  if (routine.whatsappId) {
    whatsapp = await Whatsapp.findOne({
      where: { id: routine.whatsappId, companyId: routine.companyId }
    });
    if (!whatsapp) {
      throw new Error(
        "O canal escolhido para esta rotina não existe mais. Escolha outro canal."
      );
    }
  }
  if (!whatsapp) {
    whatsapp = await GetDefaultWhatsApp(undefined, routine.companyId);
  }

  const header = `🤖 *Copiloto IA — ${routine.name}*\n\n`;

  // Resolve o JID real via onWhatsApp (trata o nono dígito BR): enviar para
  // JID inexistente não gera erro no Baileys — a mensagem some silenciosamente.
  // Canal do hub (Instagram, Facebook, WhatsApp oficial) não tem essa consulta:
  // lá a entrega é pela conversa já existente com o contato.
  const isHub =
    whatsapp.provider === "zernio" || Boolean((whatsapp as any).zernioAccountId);

  let resolvedNumber = number;
  if (!isHub) {
    try {
      resolvedNumber = await CheckContactNumber(
        number,
        routine.companyId,
        false,
        whatsapp.id
      );
    } catch (err: any) {
      throw new Error(
        `Número ${number} não encontrado no WhatsApp (verifique DDI/DDD e o nono dígito).`
      );
    }
  }

  await SendMessage(whatsapp, {
    number: resolvedNumber,
    body: `${header}${reply}`,
    companyId: routine.companyId
  });
};

export const executeRoutine = async (
  routine: AiCopilotRoutine
): Promise<{ status: string; reply?: string }> => {
  try {
    const conversation = await ensureRoutineConversation(routine);
    const prompt = resolveRoutinePrompt(routine);

    const result = await AiCopilotChatService({
      companyId: routine.companyId,
      userId: routine.userId,
      conversationId: conversation.id,
      message: prompt
    });

    if (routine.deliveryChannel === "whatsapp") {
      await deliverViaWhatsApp(routine, result.reply);
    }

    await routine.update({ lastRunAt: new Date(), lastStatus: "success" } as any);
    logger.info(
      `[AiCopilotRoutine] Rotina ${routine.id} (${routine.name}) executada para company ${routine.companyId}`
    );
    return { status: "success", reply: result.reply };
  } catch (err: any) {
    const errorMessage = err?.message || "erro desconhecido";
    await routine
      .update({ lastRunAt: new Date(), lastStatus: `error: ${errorMessage}`.slice(0, 250) } as any)
      .catch(() => undefined);
    logger.error(
      `[AiCopilotRoutine] Falha na rotina ${routine.id} (company ${routine.companyId}): ${errorMessage}`
    );
    return { status: "error" };
  }
};

const getBrasiliaNow = (): {
  hhmm: string;
  weekday: number;
  monthDay: number;
  isoDate: string;
} => {
  const formatter = new Intl.DateTimeFormat("pt-BR", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  });

  const parts = formatter.formatToParts(new Date());
  const hour = parts.find(part => part.type === "hour")?.value || "00";
  const minute = parts.find(part => part.type === "minute")?.value || "00";
  const day = parts.find(part => part.type === "day")?.value || "01";
  const month = parts.find(part => part.type === "month")?.value || "01";
  const year = parts.find(part => part.type === "year")?.value || "1970";
  const weekdayLabel = (parts.find(part => part.type === "weekday")?.value || "").toLowerCase();

  const weekdayMap: Record<string, number> = {
    "dom.": 0, dom: 0,
    "seg.": 1, seg: 1,
    "ter.": 2, ter: 2,
    "qua.": 3, qua: 3,
    "qui.": 4, qui: 4,
    "sex.": 5, sex: 5,
    "sáb.": 6, "sab.": 6, sáb: 6, sab: 6
  };

  return {
    hhmm: `${hour}:${minute}`,
    weekday: weekdayMap[weekdayLabel] ?? new Date().getDay(),
    monthDay: Number(day),
    // Data no fuso de Brasília, que é o fuso em que o usuário escolheu a data.
    isoDate: `${year}-${month}-${day}`
  };
};

const matchesFrequency = (
  routine: AiCopilotRoutine,
  now: { weekday: number; monthDay: number; isoDate: string }
): boolean => {
  if (routine.frequency === "weekdays") {
    return now.weekday >= 1 && now.weekday <= 5;
  }
  if (routine.frequency === "weekly") {
    return routine.weekday === now.weekday;
  }
  if (routine.frequency === "monthly") {
    // Dia 31 num mês de 30: roda no último dia, senão a rotina pularia o mês.
    const target = Number(routine.monthDay) || 1;
    const lastDayOfMonth = new Date(
      Number(now.isoDate.slice(0, 4)),
      Number(now.isoDate.slice(5, 7)),
      0
    ).getDate();
    return now.monthDay === Math.min(target, lastDayOfMonth);
  }
  if (routine.frequency === "once") {
    return String(routine.runDate || "").slice(0, 10) === now.isoDate;
  }
  return true; // daily
};

// Roda a cada minuto (CronJob em queues.ts). Executa rotinas ativas cujo horário
// (HH:MM Brasília) bate com o minuto atual, com trava anti-duplicidade de 5 min.
export const runCopilotRoutinesJob = async (): Promise<void> => {
  const now = getBrasiliaNow();
  const { hhmm } = now;

  const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

  const dueRoutines = await AiCopilotRoutine.findAll({
    where: {
      active: true,
      time: hhmm,
      [Op.or]: [{ lastRunAt: null }, { lastRunAt: { [Op.lt]: fiveMinutesAgo } }]
    },
    include: [
      {
        model: Company,
        as: "company",
        attributes: ["id", "status"],
        include: [{ model: Plan, as: "plan", attributes: ["id", "useCopiloto"] }]
      }
    ]
  }).catch(() => [] as AiCopilotRoutine[]);

  const runnable = dueRoutines.filter(routine => {
    const company: any = (routine as any).company;
    if (!company?.status) return false;
    if (!company?.plan?.useCopiloto) return false;
    return matchesFrequency(routine, now);
  });

  if (runnable.length === 0) return;

  logger.info(`[AiCopilotRoutine] ${runnable.length} rotina(s) devida(s) às ${hhmm}`);

  for (const routine of runnable) {
    // Sequencial de propósito: evita estourar rate limit dos provedores de IA.
    // eslint-disable-next-line no-await-in-loop
    await executeRoutine(routine);

    // Envio pontual já cumpriu o seu papel: desativa para não ficar pendurado
    // esperando uma data que não volta mais.
    if (routine.frequency === "once") {
      // eslint-disable-next-line no-await-in-loop
      await routine.update({ active: false } as any).catch(() => undefined);
    }
  }
};
