import { Op } from "sequelize";
import moment from "moment";
import Company from "../../models/Company";
import Setting from "../../models/Setting";
import Ticket from "../../models/Ticket";
import Contact from "../../models/Contact";
import Message from "../../models/Message";
import Whatsapp from "../../models/Whatsapp";
import Opportunity from "../../models/Opportunity";
import PipelineStage from "../../models/PipelineStage";
import AiRecoveryAttempt from "../../models/AiRecoveryAttempt";
import { checkCompanyAiBlock } from "../AiActionsServices/CompanyAiBlockService";
import ShowTicketService from "../TicketServices/ShowTicketService";
import SendWhatsAppMessage from "../WbotServices/SendWhatsAppMessage";
import { SendZernioTextMessageService } from "../ChannelHubService/SendZernioMessageService";
import buildRecoveryMessage from "./BuildRecoveryMessageService";
import logger from "../../utils/logger";

// Varredura de conversa abandonada.
//
// O agente responde bem enquanto o cliente fala. Quando o cliente some — e é o
// que acontece na maioria das negociações — ninguém faz nada: o card fica
// parado no funil e a venda morre em silêncio. Recuperar isso é manual hoje, e
// por isso quase nunca acontece.
//
// Esta varredura acha as conversas que pararam no meio e devolve uma retomada
// escrita a partir do que já foi conversado, não um texto padrão.
//
// ⚠️ Isto envia mensagem para cliente real, sozinho. Todo o desenho aqui é
// sobre NÃO mandar demais:
//
// - Nasce DESLIGADO. Cada empresa liga de propósito.
// - Uma tentativa por silêncio, amarrada à mensagem que ficou sem resposta.
// - Limite de tentativas por negócio e intervalo mínimo entre elas.
// - Só em horário comercial: retomada às 3 da manhã queima o contato.
// - Nunca em contato com IA pausada ou que já foi para um humano — seria a IA
//   falando por cima do atendente.
// - Nunca em ticket fechado.

export const RECOVERY_SETTING_KEY = "aiRecoveryPolicy";

export interface RecoveryPolicy {
  enabled: boolean;
  silenceMinutes: number;
  maxAttempts: number;
  minHoursBetweenAttempts: number;
  startHour: number;
  endHour: number;
  onlyWithOpportunity: boolean;
}

// O padrão é o mais conservador que ainda é útil: duas horas de silêncio, duas
// tentativas no total, um dia entre elas, das 9h às 18h, e só quando existe
// negócio aberto no funil. Empresa que quiser mais agressivo aumenta de
// propósito.
export const DEFAULT_RECOVERY_POLICY: RecoveryPolicy = {
  enabled: false,
  silenceMinutes: 120,
  maxAttempts: 2,
  minHoursBetweenAttempts: 24,
  startHour: 9,
  endHour: 18,
  onlyWithOpportunity: true
};

const clampInt = (value: any, min: number, max: number, fallback: number) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
};

export const readRecoveryPolicy = async (
  companyId: number
): Promise<RecoveryPolicy> => {
  try {
    const setting = await Setting.findOne({
      where: { companyId, key: RECOVERY_SETTING_KEY }
    });
    if (!setting?.value) return DEFAULT_RECOVERY_POLICY;

    const parsed = JSON.parse(setting.value);
    return {
      enabled: parsed?.enabled === true,
      // Os limites não são decorativos: 15 minutos de silêncio é gente
      // digitando, e uma varredura com esse valor viraria perseguição.
      silenceMinutes: clampInt(parsed?.silenceMinutes, 30, 10080, 120),
      maxAttempts: clampInt(parsed?.maxAttempts, 1, 5, 2),
      minHoursBetweenAttempts: clampInt(
        parsed?.minHoursBetweenAttempts,
        1,
        168,
        24
      ),
      startHour: clampInt(parsed?.startHour, 0, 23, 9),
      endHour: clampInt(parsed?.endHour, 1, 24, 18),
      onlyWithOpportunity: parsed?.onlyWithOpportunity !== false
    };
  } catch (err: any) {
    // Política ilegível vira política desligada, e não política padrão: ligar
    // envio automático por causa de um JSON torto seria decidir pelo cliente.
    logger.warn(
      `[AI/Recuperação] política ilegível na empresa ${companyId}: ${err?.message}`
    );
    return DEFAULT_RECOVERY_POLICY;
  }
};

const withinBusinessHours = (policy: RecoveryPolicy): boolean => {
  const hour = moment().hour();
  return hour >= policy.startHour && hour < policy.endHour;
};

// Contato com a IA pausada, desligada por estágio ou entregue a um humano não
// recebe retomada. A pausa é exatamente a declaração de que a IA não deve
// falar com essa pessoa agora.
const contactIsSilenced = (contact: Contact): boolean => {
  const mode = String((contact as any).aiBlockMode || "");
  if (mode === "disabled_manual") return true;
  if (mode === "pause_until") {
    const until = (contact as any).aiBlockedUntil;
    if (until && new Date(until) > new Date()) return true;
  }
  if ((contact as any).aiBlockedByStageId) return true;
  if ((contact as any).disableBot) return true;
  if ((contact as any).active === false) return true;
  return false;
};

interface Candidate {
  ticket: Ticket;
  contact: Contact;
  lastMessage: Message;
  minutesSilent: number;
  opportunity: Opportunity | null;
  attempt: number;
}

const findCandidates = async (
  companyId: number,
  policy: RecoveryPolicy
): Promise<Candidate[]> => {
  const cutoff = moment().subtract(policy.silenceMinutes, "minutes").toDate();

  // Tickets ainda vivos e parados: a última atualização já passou do tempo de
  // silêncio. updatedAt e não a mensagem, porque é o campo indexado — a
  // conferência exata vem depois, sobre um conjunto já pequeno.
  const tickets = await Ticket.findAll({
    where: {
      companyId,
      status: { [Op.in]: ["open", "pending"] },
      isGroup: false,
      updatedAt: { [Op.lte]: cutoff }
    },
    include: [{ model: Contact, as: "contact" }],
    order: [["updatedAt", "ASC"]],
    limit: 80
  });

  const candidates: Candidate[] = [];

  for (const ticket of tickets) {
    const contact = (ticket as any).contact as Contact;
    if (!contact || contactIsSilenced(contact)) continue;

    // eslint-disable-next-line no-await-in-loop
    const lastMessage = await Message.findOne({
      where: { companyId, ticketId: ticket.id },
      order: [["createdAt", "DESC"]]
    });
    if (!lastMessage) continue;

    // Se a ÚLTIMA mensagem é do cliente, ele não abandonou: quem está devendo
    // resposta é a empresa. Mandar retomada aí é falar por cima de uma pergunta
    // não respondida, que é pior do que o silêncio.
    if (!lastMessage.fromMe) continue;

    const minutesSilent = moment().diff(
      moment((lastMessage as any).createdAt),
      "minutes"
    );
    if (minutesSilent < policy.silenceMinutes) continue;

    // eslint-disable-next-line no-await-in-loop
    const opportunity = await Opportunity.findOne({
      where: {
        companyId,
        status: "OPEN",
        [Op.or]: [{ ticketId: ticket.id }, { contactId: contact.id }]
      },
      order: [["updatedAt", "DESC"]]
    });

    if (policy.onlyWithOpportunity && !opportunity) continue;

    // eslint-disable-next-line no-await-in-loop
    const todas = await AiRecoveryAttempt.findAll({
      where: { companyId, contactId: contact.id },
      order: [["createdAt", "DESC"]],
      limit: 20
    });

    // A contagem de tentativas vale por CICLO, e o ciclo termina quando a
    // pessoa responde. Contar a vida inteira do contato aposentaria para sempre
    // um cliente que já voltou duas vezes e comprou — que é justamente o
    // cliente que a empresa mais quer alcançar da próxima vez.
    const ultimaRespondida = todas.find(item => item.status === "answered");
    const previous = ultimaRespondida
      ? todas.filter(item =>
          moment((item as any).createdAt).isAfter(
            moment((ultimaRespondida as any).answeredAt || (ultimaRespondida as any).createdAt)
          )
        )
      : todas;

    const anchorId = String((lastMessage as any).id || "");

    // Mesmo silêncio, mesma âncora: já tentei. Sem esta conferência a varredura
    // reenviaria a cada dez minutos, para sempre.
    if (previous.some(item => item.anchorMessageId === anchorId)) continue;

    const recent = previous.filter(item =>
      moment((item as any).createdAt).isAfter(
        moment().subtract(policy.minHoursBetweenAttempts, "hours")
      )
    );
    if (recent.length) continue;

    if (previous.length >= policy.maxAttempts) continue;

    candidates.push({
      ticket,
      contact,
      lastMessage,
      minutesSilent,
      opportunity,
      attempt: previous.length + 1
    });
  }

  return candidates;
};

const sendRecovery = async (
  candidate: Candidate,
  body: string
): Promise<void> => {
  const { ticket, contact } = candidate;

  const connection = ticket.whatsappId
    ? await Whatsapp.findByPk(ticket.whatsappId)
    : null;

  // Contato do hub (Instagram, Facebook e demais) sai pelo hub; WhatsApp sai
  // pelo caminho de sempre. Mandar tudo pelo WhatsApp entregaria a retomada de
  // um contato de Instagram num número que não existe.
  const isHub = String(contact.number || "").startsWith("zernio:");

  if (isHub) {
    if (!connection) {
      throw new Error("conexão do hub não encontrada para o ticket");
    }
    await SendZernioTextMessageService({
      body,
      ticket,
      contact,
      connection
    });
    return;
  }

  const ticketDetails = await ShowTicketService(ticket.id, ticket.companyId);
  await SendWhatsAppMessage({ body, ticket: ticketDetails, quotedMsg: null });
  await ticketDetails.update({ lastMessage: body });
};

// Retomada que trouxe a pessoa de volta fica marcada como respondida.
//
// Não é enfeite de relatório: uma tentativa respondida encerra o ciclo. Sem
// esta marcação, a segunda tentativa sairia para quem JÁ voltou a conversar, o
// que é a pior mensagem possível — mostra que ninguém do outro lado estava
// prestando atenção.
const markAnsweredAttempts = async (companyId: number): Promise<void> => {
  const pendentes = await AiRecoveryAttempt.findAll({
    where: {
      companyId,
      status: "sent",
      answeredAt: null,
      createdAt: { [Op.gte]: moment().subtract(14, "days").toDate() }
    },
    limit: 200
  });

  for (const attempt of pendentes) {
    // eslint-disable-next-line no-await-in-loop
    const resposta = await Message.findOne({
      where: {
        companyId,
        ticketId: attempt.ticketId,
        fromMe: false,
        createdAt: { [Op.gt]: (attempt as any).createdAt }
      },
      order: [["createdAt", "ASC"]],
      attributes: ["id", "createdAt"]
    });

    if (resposta) {
      // eslint-disable-next-line no-await-in-loop
      await attempt.update({
        status: "answered",
        answeredAt: (resposta as any).createdAt
      } as any);
    }
  }
};

export const runAiRecoveryForCompany = async (
  companyId: number
): Promise<{ enviadas: number; avaliadas: number }> => {
  const policy = await readRecoveryPolicy(companyId);
  if (!policy.enabled) return { enviadas: 0, avaliadas: 0 };

  // Antes de decidir mandar qualquer coisa: quem já voltou a falar sai da fila.
  await markAnsweredAttempts(companyId).catch(err =>
    logger.warn(
      `[AI/Recuperação] falha ao marcar respondidas na empresa ${companyId}: ${err?.message}`
    )
  );

  if (!withinBusinessHours(policy)) return { enviadas: 0, avaliadas: 0 };

  // O bloqueio geral da empresa (sem crédito, IA desligada) vale aqui também:
  // é a mesma IA gastando o mesmo saldo.
  const blocked = await checkCompanyAiBlock(companyId).catch(() => null);
  if (blocked?.blocked) return { enviadas: 0, avaliadas: 0 };

  const candidates = await findCandidates(companyId, policy);
  let enviadas = 0;

  for (const candidate of candidates) {
    const anchorId = String((candidate.lastMessage as any).id || "");

    let stageName: string | null = null;
    if (candidate.opportunity?.stageId) {
      // eslint-disable-next-line no-await-in-loop
      const stage = await PipelineStage.findByPk(candidate.opportunity.stageId);
      stageName = stage ? stage.name : null;
    }

    try {
      // eslint-disable-next-line no-await-in-loop
      const body = await buildRecoveryMessage({
        companyId,
        ticket: candidate.ticket,
        contact: candidate.contact,
        opportunity: candidate.opportunity,
        stageName,
        attempt: candidate.attempt,
        minutesSilent: candidate.minutesSilent
      });

      if (!body) {
        // eslint-disable-next-line no-await-in-loop
        await AiRecoveryAttempt.create({
          companyId,
          ticketId: candidate.ticket.id,
          contactId: candidate.contact.id,
          opportunityId: candidate.opportunity?.id || null,
          attempt: candidate.attempt,
          anchorMessageId: anchorId,
          minutesSilent: candidate.minutesSilent,
          status: "skipped",
          error: "sem mensagem gerada"
        } as any);
        // eslint-disable-next-line no-continue
        continue;
      }

      // eslint-disable-next-line no-await-in-loop
      await sendRecovery(candidate, body);

      // eslint-disable-next-line no-await-in-loop
      await AiRecoveryAttempt.create({
        companyId,
        ticketId: candidate.ticket.id,
        contactId: candidate.contact.id,
        opportunityId: candidate.opportunity?.id || null,
        attempt: candidate.attempt,
        anchorMessageId: anchorId,
        minutesSilent: candidate.minutesSilent,
        status: "sent",
        message: body
      } as any);

      enviadas += 1;
      logger.info(
        `[AI/Recuperação] retomada ${candidate.attempt} enviada no ticket ${candidate.ticket.id} (${candidate.minutesSilent} min de silêncio)`
      );
    } catch (err: any) {
      // A falha também vira registro, com a âncora: sem isso a varredura
      // tentaria de novo em dez minutos no mesmo contato que acabou de falhar.
      // eslint-disable-next-line no-await-in-loop
      await AiRecoveryAttempt.create({
        companyId,
        ticketId: candidate.ticket.id,
        contactId: candidate.contact.id,
        opportunityId: candidate.opportunity?.id || null,
        attempt: candidate.attempt,
        anchorMessageId: anchorId,
        minutesSilent: candidate.minutesSilent,
        status: "failed",
        error: String(err?.message || "falha desconhecida").slice(0, 2000)
      } as any).catch(() => undefined);

      logger.warn(
        `[AI/Recuperação] falha no ticket ${candidate.ticket.id}: ${err?.message}`
      );
    }
  }

  return { enviadas, avaliadas: candidates.length };
};

export const runAiRecoverySweep = async (): Promise<void> => {
  try {
    const companies = await Company.findAll({
      where: { status: true },
      attributes: ["id"]
    });

    for (const company of companies) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await runAiRecoveryForCompany(company.id);
      } catch (err: any) {
        // Empresa que falha não derruba a varredura das outras.
        logger.warn(
          `[AI/Recuperação] falha na empresa ${company.id}: ${err?.message}`
        );
      }
    }
  } catch (err: any) {
    logger.error(`[AI/Recuperação] varredura falhou: ${err?.message}`);
  }
};

export default runAiRecoverySweep;
