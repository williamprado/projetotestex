// @ts-nocheck
import * as Sentry from "@sentry/node";
import BullQueue from "bull";
import { MessageData, SendMessage } from "./helpers/SendMessage";
import Whatsapp from "./models/Whatsapp";
import logger from "./utils/logger";
import moment from "moment";
import Schedule from "./models/Schedule";
import { Op, QueryTypes, Sequelize } from "sequelize";
import GetDefaultWhatsApp from "./helpers/GetDefaultWhatsApp";
import Campaign from "./models/Campaign";
import Queues from "./models/Queue";
import ContactList from "./models/ContactList";
import ContactListItem from "./models/ContactListItem";
import { isEmpty, isNil, isArray } from "lodash";
import CampaignSetting from "./models/CampaignSetting";
import CampaignShipping from "./models/CampaignShipping";
import { getWbot } from "./libs/wbot";
import GetWhatsappWbot from "./helpers/GetWhatsappWbot";
import { getDispatchWbot } from "./services/whatsapp/ProviderWbotAdapter";
import sequelize from "./database";
import { getMessageOptions } from "./services/WbotServices/SendWhatsAppMedia";
import { getIO } from "./libs/socket";
import path from "path";
import User from "./models/User";
import Company from "./models/Company";
import { companyAccessDate } from "./services/SaasBillingService/CompanyBillingState";
import { suspendOverdueCompany } from "./services/SaasBillingService/SuspendOverdueCompanyService";
import Contact from "./models/Contact";
import Queue from "./models/Queue";
import { ClosedAllOpenTickets } from "./services/WbotServices/wbotClosedTickets";
import Ticket from "./models/Ticket";
import ShowContactService from "./services/ContactServices/ShowContactService";
import UserQueue from "./models/UserQueue";
import ShowTicketService from "./services/TicketServices/ShowTicketService";
import SendWhatsAppMessage from "./services/WbotServices/SendWhatsAppMessage";
import UpdateTicketService from "./services/TicketServices/UpdateTicketService";
import { addSeconds, differenceInSeconds } from "date-fns";
import { GetWhatsapp } from "./helpers/GetWhatsapp";
const CronJob = require('cron').CronJob;
import CompaniesSettings from "./models/CompaniesSettings";
import { verifyMediaMessage, verifyMessage } from "./services/WbotServices/wbotMessageListener";
import FindOrCreateTicketService from "./services/TicketServices/FindOrCreateTicketService";
import CreateLogTicketService from "./services/TicketServices/CreateLogTicketService";
import formatBody from "./helpers/Mustache";
import renderCampaignTemplate from "./helpers/RenderCampaignTemplate";
import TicketTag from "./models/TicketTag";
import Tag from "./models/Tag";
import { delay } from "@whiskeysockets/baileys";
import Plan from "./models/Plan";
import { sendButtonMessage, sendListMessage, sendCarouselMessage } from "./helpers/SendInteractiveMessage";
import runAutomationJob, {
  runBirthdayAutomationJob,
  runKanbanAutomationJob,
  runNoResponseAutomationJob
} from "./services/AutomationServices/ExecuteAutomationsJob";
import runScheduledDispatchers from "./services/ScheduledDispatcherService/DispatchSchedulerService";
import { runCopilotRoutinesJob } from "./services/AiCopilotService/AiCopilotRoutineService";
import startDispatchProcessor from "./services/ScheduledDispatcherService/DispatchProcessorService";
import { runCleanLidContacts } from "./services/ContactServices/CleanLidContactsRunner";
import { runCompanionTextPlaceholderSweep } from "./services/MessageServices/CreateMessageService";
import { GetSmtpSettingByCompany } from "./helpers/GetSmtpSettingByCompany";
import { createTransporter } from "./services/SmtpServices/smtpService";
import nodemailer from "nodemailer";
import { syncAllChips } from "./services/ChipServices/ChipMonitoringService";
import runTaskReminderJob from "./services/NotificationServices/TaskReminderJobService";
import { runScheduledOfficialCampaigns } from "./services/OfficialBroadcastService/OfficialBroadcastService";
import { generateSingleVariation } from "./services/CampaignService/GenerateVariationsService";
import CompanyChannelHubSetting from "./models/CompanyChannelHubSetting";
import { resolveZernioContactProfile } from "./services/ChannelHubService/ProcessZernioWebhookEvent";
import { processVoiceCampaign } from "./services/VoiceCampaignService/ProcessVoiceCampaignService";

const connection = process.env.REDIS_URI || "";
const limiterMax = process.env.REDIS_OPT_LIMITER_MAX || 1;
const limiterDuration = process.env.REDIS_OPT_LIMITER_DURATION || 3000;

interface ProcessCampaignData {
  id: number;
  delay: number;
  companyId: number;
}

interface CampaignSettings {
  messageInterval: number;
  longerIntervalAfter: number;
  greaterInterval: number;
  variables: any[];
  startHour?: string;
}

interface PrepareContactData {
  contactId: number;
  campaignId: number;
  delay: number;
  variables: any[];
  companyId: number;
  contactIndex?: number;
}

interface DispatchCampaignData {
  campaignId: number;
  campaignShippingId: number;
  contactListItemId: number;
  companyId: number;
}

export const userMonitor = new BullQueue("UserMonitor", connection);
export const scheduleMonitor = new BullQueue("ScheduleMonitor", connection);
export const sendScheduledMessages = new BullQueue("SendSacheduledMessages", connection);
export const campaignQueue = new BullQueue("CampaignQueue", connection);
export const queueMonitor = new BullQueue("QueueMonitor", connection);
export const meetingQueue = new BullQueue("MeetingQueue", connection);
// Webhooks de entrada do Copiloto: cada requisição vira um job, com
// repetição em falha de provedor (ver AiCopilotWebhookService).
export const copilotWebhookQueue = new BullQueue("CopilotWebhookQueue", connection);
// Respostas do agente de IA interno que falharam no provedor: refeitas com
// backoff até responder (ver AiOrchestrationService/AiAgentRetryQueueService).
export const aiAgentRetryQueue = new BullQueue("AiAgentRetryQueue", connection);

const syncZernioContactProfiles = async (): Promise<void> => {
  const settings = await CompanyChannelHubSetting.findAll({ where: { active: true } });
  let processed = 0;
  let updated = 0;

  for (const setting of settings) {
    const contacts = await Contact.findAll({
      where: {
        companyId: setting.companyId,
        channel: { [Op.in]: setting.channels || [] },
        [Op.or]: [{ profilePicUrl: { [Op.is]: null } }, { profilePicUrl: "" }]
      },
      limit: 500
    });

    for (const contact of contacts) {
      const contactId = String(contact.number || "").split(":").slice(2).join(":");
      if (!contactId) continue;
      processed += 1;

      try {
        const profile = await resolveZernioContactProfile(
          setting.apiKey,
          contactId,
          String(contact.profilePicUrl || "")
        );
        const nextName = profile.name || contact.name;
        if (profile.avatarUrl || (nextName && nextName !== contact.name)) {
          await contact.update({
            name: nextName,
            profilePicUrl: profile.avatarUrl || contact.profilePicUrl
          });
          updated += 1;
        }
      } catch (error: any) {
        logger.warn(
          `[Zernio Profile Sync] falha companyId=${setting.companyId} contactId=${contactId}: ${error?.message || error}`
        );
      }
    }
  }

  logger.info(`[Zernio Profile Sync] concluído processed=${processed} updated=${updated}`);
};

export const messageQueue = new BullQueue("MessageQueue", connection, {
  limiter: {
    max: limiterMax as number,
    duration: limiterDuration as number
  }
});

let isProcessing = false;

async function handleSendMessage(job) {
  try {
    const { data } = job;

    const whatsapp = await Whatsapp.findOne({
      where: { id: data.whatsappId, companyId: data.companyId }
    });

    if (whatsapp === null) {
      throw Error("Whatsapp não identificado");
    }

    const messageData: MessageData = data.data;

    await SendMessage(whatsapp, messageData);
  } catch (e: any) {
    Sentry.captureException(e);
    logger.error("MessageQueue -> SendMessage: error", e.message);
    throw e;
  }
}

async function handleVerifySchedules(job) {
  try {
    const { count, rows: schedules } = await Schedule.findAndCountAll({
      where: {
        status: "PENDENTE",
        sentAt: null,
        sendAt: {
          [Op.gte]: moment().format("YYYY-MM-DD HH:mm:ss"),
          [Op.lte]: moment().add("30", "seconds").format("YYYY-MM-DD HH:mm:ss")
        }
      },
      include: [{ model: Contact, as: "contact" }, { model: User, as: "user", attributes: ["name"] }],
      distinct: true,
      subQuery: false
    });

    if (count > 0) {
      schedules.map(async schedule => {
        await schedule.update({
          status: "AGENDADA"
        });
        sendScheduledMessages.add(
          "SendMessage",
          { schedule },
          { delay: 40000 }
        );
        logger.info(`Disparo agendado para: ${schedule.contact.name}`);
      });
    }
  } catch (e: any) {
    Sentry.captureException(e);
    logger.error("SendScheduledMessage -> Verify: error", e.message);
    throw e;
  }
}

async function handleSendScheduledMessage(job) {
  const {
    data: { schedule }
  } = job;
  let scheduleRecord: Schedule | null = null;

  try {
    scheduleRecord = await Schedule.findOne({
      where: { id: schedule.id, companyId: schedule.companyId }
    });
  } catch (e) {
    Sentry.captureException(e);
    logger.info(`Erro ao tentar consultar agendamento: ${schedule.id}`);
  }

  try {
    // Reflete no painel que o agendamento saiu da fila e esta sendo enviado.
    await scheduleRecord?.update({ status: "PROCESSANDO" });

    let whatsapp

    if (!isNil(schedule.whatsappId)) {
      whatsapp = await Whatsapp.findOne({
        where: { id: schedule.whatsappId, companyId: schedule.companyId }
      });
    }

    if (!whatsapp)
      whatsapp = await GetDefaultWhatsApp(whatsapp.id, schedule.companyId);


    // const settings = await CompaniesSettings.findOne({
    //   where: {
    //     companyId: schedule.companyId
    //   }
    // })

    let filePath = null;
    if (schedule.mediaPath) {
      filePath = path.resolve("public", `company${schedule.companyId}`, schedule.mediaPath);
    }

    if (schedule.openTicket === "enabled") {
      // Reaproveita ticket existente do contato sempre que possível
      let ticket = await Ticket.findOne({
        where: {
          contactId: schedule.contact.id,
          companyId: schedule.companyId,
          whatsappId: whatsapp.id,
          status: ["open", "pending"]
        }
      });

      if (!ticket) {
        ticket = await Ticket.findOne({
          where: {
            contactId: schedule.contact.id,
            companyId: schedule.companyId,
            whatsappId: whatsapp.id
          },
          order: [["updatedAt", "DESC"]]
        });

        if (ticket) {
          await ticket.update({
            queueId: schedule.queueId,
            userId: schedule.ticketUserId,
            status: schedule.statusTicket
          });
        }
      }

      if (!ticket) {
        ticket = await Ticket.create({
          companyId: schedule.companyId,
          contactId: schedule.contactId,
          whatsappId: whatsapp.id,
          queueId: schedule.queueId,
          userId: schedule.ticketUserId,
          status: schedule.statusTicket
        });
      }

      ticket = await ShowTicketService(ticket.id, schedule.companyId);

      let bodyMessage;

      // @ts-ignore: Unreachable code error
      if (schedule.assinar && !isNil(schedule.userId)) {
        bodyMessage = `*${schedule?.user?.name}:*\n${schedule.body.trim()}`
      } else {
        bodyMessage = schedule.body.trim();
      }
      const sentMessage = await SendMessage(whatsapp, {
        number: schedule.contact.number,
        body: `\u200e ${formatBody(bodyMessage, ticket)}`,
        mediaPath: filePath,
        companyId: schedule.companyId
      },
        schedule.contact.isGroup
      );

      if (schedule.mediaPath) {
        // Agendamento é envio normal: NÃO é encaminhada nem privada.
        // (isForwarded=false, isPrivate=false)
        await verifyMediaMessage(sentMessage, ticket, ticket.contact, null, false, false, whatsapp);
      } else {
        // isPrivate DEVE ser false — com true a mensagem era gravada como nota
        // privada (bolha amarela) mesmo tendo sido enviada ao WhatsApp.
        await verifyMessage(
          sentMessage,
          ticket,
          ticket.contact,
          null,
          false,
          false,
          false,
          false,
          undefined,
          "system"
        );
      }
      // if (ticket) {
      //   await UpdateTicketService({
      //     ticketData: {
      //       sendFarewellMessage: false,
      //       status: schedule.statusTicket,
      //       userId: schedule.ticketUserId || null,
      //       queueId: schedule.queueId || null
      //     },
      //     ticketId: ticket.id,
      //     companyId: ticket.companyId
      //   })
      // }
    } else {
      await SendMessage(whatsapp, {
        number: schedule.contact.number,
        body: `\u200e ${schedule.body}`,
        mediaPath: filePath,
        companyId: schedule.companyId
      },
        schedule.contact.isGroup);
    }

    if (schedule.valorIntervalo > 0 && (isNil(schedule.contadorEnvio) || schedule.contadorEnvio < schedule.enviarQuantasVezes)) {
      let unidadeIntervalo;
      switch (schedule.intervalo) {
        case 1:
          unidadeIntervalo = 'days';
          break;
        case 2:
          unidadeIntervalo = 'weeks';
          break;
        case 3:
          unidadeIntervalo = 'months';
          break;
        case 4:
          unidadeIntervalo = 'minuts';
          break;
        default:
          throw new Error('Intervalo inválido');
      }

      function isDiaUtil(date) {
        const dayOfWeek = date.day();
        return dayOfWeek >= 1 && dayOfWeek <= 5; // 1 é segunda-feira, 5 é sexta-feira
      }

      function proximoDiaUtil(date) {
        let proximoDia = date.clone();
        do {
          proximoDia.add(1, 'day');
        } while (!isDiaUtil(proximoDia));
        return proximoDia;
      }

      // Função para encontrar o dia útil anterior
      function diaUtilAnterior(date) {
        let diaAnterior = date.clone();
        do {
          diaAnterior.subtract(1, 'day');
        } while (!isDiaUtil(diaAnterior));
        return diaAnterior;
      }

      const dataExistente = new Date(schedule.sendAt);
      const hora = dataExistente.getHours();
      const fusoHorario = dataExistente.getTimezoneOffset();

      // Realizar a soma da data com base no intervalo e valor do intervalo
      let novaData = new Date(dataExistente); // Clone da data existente para não modificar a original

      console.log(unidadeIntervalo)
      if (unidadeIntervalo !== "minuts") {
        novaData.setDate(novaData.getDate() + schedule.valorIntervalo * (unidadeIntervalo === 'days' ? 1 : unidadeIntervalo === 'weeks' ? 7 : 30));
      } else {
        novaData.setMinutes(novaData.getMinutes() + Number(schedule.valorIntervalo));
        console.log(novaData)
      }

      if (schedule.tipoDias === 5 && !isDiaUtil(novaData)) {
        novaData = diaUtilAnterior(novaData);
      } else if (schedule.tipoDias === 6 && !isDiaUtil(novaData)) {
        novaData = proximoDiaUtil(novaData);
      }

      novaData.setHours(hora);
      novaData.setMinutes(novaData.getMinutes() - fusoHorario);

      await scheduleRecord?.update({
        status: "PENDENTE",
        contadorEnvio: schedule.contadorEnvio + 1,
        sendAt: new Date(novaData.toISOString().slice(0, 19).replace('T', ' ')) // Mantendo o formato de hora
      })
    } else {
      await scheduleRecord?.update({
        sentAt: new Date(moment().format("YYYY-MM-DD HH:mm")),
        status: "ENVIADA"
      });
    }
    logger.info(`Mensagem agendada enviada para: ${schedule.contact.name}`);
    sendScheduledMessages.clean(15000, "completed");
  } catch (e: any) {
    Sentry.captureException(e);
    await scheduleRecord?.update({
      status: "ERRO"
    });
    logger.error("SendScheduledMessage -> SendMessage: error", e.message);
    throw e;
  }
}

// ─── E-MAIL CAMPAIGN HELPERS ────────────────────────────────────────────────

async function getEmailCampaign(id, companyId) {
  return await Campaign.findOne({
    where: { id, companyId },
    include: [
      {
        model: ContactList,
        as: "contactList",
        attributes: ["id", "name"],
        include: [
          {
            model: ContactListItem,
            as: "contacts",
            // Para e-mail não exigimos isWhatsappValid, apenas email preenchido
            attributes: ["id", "name", "number", "email", "isWhatsappValid", "isGroup"]
          }
        ]
      }
    ]
  });
}

async function handleProcessEmailCampaign(job) {
  try {
    const { id, companyId }: ProcessCampaignData = job.data;
    const campaign = await getEmailCampaign(id, companyId);

    if (!campaign) return;

    const smtp = await GetSmtpSettingByCompany(companyId);
    if (!smtp) {
      logger.error(`[EmailCampaign] SMTP não configurado para empresa ${companyId}. Abortando campanha ${id}.`);
      await campaign.update({ status: "CANCELADA" });
      return;
    }

    const { contacts } = campaign.contactList;
    if (!isArray(contacts) || contacts.length === 0) return;

    // Filtra apenas contatos com e-mail válido
    const validContacts = contacts.filter(c => c.email && c.email.trim() !== "" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim()));

    if (validContacts.length === 0) {
      logger.warn(`[EmailCampaign] Campanha ${id}: nenhum contato com e-mail válido.`);
      await campaign.update({ status: "FINALIZADA", completedAt: moment() });
      return;
    }

    logger.info(`[EmailCampaign] Campanha ${id}: ${validContacts.length} contatos com e-mail válido.`);

    const queuePromises = validContacts.map((contact, i) =>
      campaignQueue.add(
        "DispatchEmailCampaign",
        { campaignId: campaign.id, contactId: contact.id, companyId },
        { delay: i * 2000, removeOnComplete: true } // 2s entre envios para respeitar limites SMTP
      )
    );

    await Promise.all(queuePromises);
  } catch (err: any) {
    Sentry.captureException(err);
    logger.error(`[EmailCampaign] handleProcessEmailCampaign error: ${err.message}`);
  }
}

async function handleDispatchEmailCampaign(job) {
  const { campaignId, contactId, companyId } = job.data;
  try {
    const campaign = await Campaign.findOne({ where: { id: campaignId, companyId } });
    const contact = await ContactListItem.findByPk(contactId, {
      attributes: ["id", "name", "number", "email"]
    });

    if (!campaign || !contact) return;

    // Garantir que o contato tem e-mail válido
    if (!contact.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim())) {
      logger.warn(`[EmailCampaign] Contato ${contactId} sem e-mail válido. Pulando.`);
      return;
    }

    // Upsert no CampaignShipping para rastrear o envio
    const [shipping] = await CampaignShipping.findOrCreate({
      where: { campaignId, contactId },
      defaults: { campaignId, contactId, number: contact.number || "", message: campaign.emailSubject || "" }
    });

    // Se já foi entregue, pular
    if (shipping.deliveredAt) return;

    const smtp = await GetSmtpSettingByCompany(companyId);
    if (!smtp) {
      await shipping.update({ failedAt: new Date(), errorMessage: "SMTP não configurado" });
      return;
    }

    // Substituir variáveis no assunto e corpo
    const variables: Record<string, string> = {
      nome: contact.name || "",
      name: contact.name || "",
      numero: contact.number || "",
      number: contact.number || "",
      email: contact.email || ""
    };

    const subject = replaceEmailVariables(campaign.emailSubject || "", variables);
    const body = replaceEmailVariables(campaign.emailBody || "", variables);

    const transporter = await createTransporter(companyId);

    await transporter.sendMail({
      from: `"${smtp.senderName}" <${smtp.senderEmail}>`,
      to: contact.email.trim(),
      subject,
      html: body,
      text: body.replace(/<[^>]*>/g, "")
    });

    await shipping.update({ deliveredAt: new Date(), message: subject });
    logger.info(`[EmailCampaign] E-mail enviado para ${contact.email} (campanha ${campaignId})`);

    await verifyAndFinalizeCampaign(campaign);
  } catch (err: any) {
    Sentry.captureException(err);
    logger.error(`[EmailCampaign] handleDispatchEmailCampaign error: ${err.message}`);

    // Registrar falha no shipping apenas se o e-mail ainda não foi entregue
    try {
      const existingShipping = await CampaignShipping.findOne({ where: { campaignId, contactId } });
      if (!existingShipping?.deliveredAt) {
        await CampaignShipping.update(
          { failedAt: new Date(), errorMessage: String(err.message).substring(0, 500) },
          { where: { campaignId, contactId } }
        );
      }
    } catch (_) {}
  }
}

function replaceEmailVariables(text: string, variables: Record<string, string>): string {
  let result = text;
  for (const [key, value] of Object.entries(variables)) {
    result = result.replace(new RegExp(`\\{${key}\\}`, "gi"), value || "");
  }
  return result;
}

// ─── CAMPAIGN VERIFICATION (WhatsApp + E-mail) ──────────────────────────────

function calculateNextResumeAt(scheduledAt: Date | null, startHour: string): Date {
  const tomorrow = moment().add(1, "day");
  if (scheduledAt) {
    const s = moment(scheduledAt);
    tomorrow.hours(s.hours()).minutes(s.minutes()).seconds(0).milliseconds(0);
  } else {
    const [h, m] = (startHour || "09:00").split(":").map(Number);
    tomorrow.hours(h || 9).minutes(m || 0).seconds(0).milliseconds(0);
  }
  return tomorrow.toDate();
}

async function handleVerifyCampaigns(job) {
  if (isProcessing) {
    // logger.warn('A campaign verification process is already running.');
    return;
  }

  isProcessing = true;
  try {
    await new Promise(r => setTimeout(r, 1500));

    const campaigns: { id: number; scheduledAt: string; companyId: number; campaignType: string }[] =
      await sequelize.query(
        `SELECT id, "scheduledAt", "companyId", "campaignType" FROM "Campaigns" c
        WHERE "scheduledAt" BETWEEN NOW() AND NOW() + INTERVAL '3 hour' AND status = 'PROGRAMADA'`,
        { type: QueryTypes.SELECT }
      );

    if (campaigns.length > 0) {
      logger.info(`Campanhas encontradas: ${campaigns.length}`);

      const promises = campaigns.map(async (campaign) => {
        try {
          await sequelize.query(
            `UPDATE "Campaigns" SET status = 'EM_ANDAMENTO' WHERE id = ${campaign.id}`
          );

          const now = moment();
          const scheduledAt = moment(campaign.scheduledAt);
          const delay = scheduledAt.diff(now, "milliseconds");
          logger.info(
            `Campanha enviada para a fila de processamento: Campanha=${campaign.id}, Tipo=${campaign.campaignType || "whatsapp"}, Delay Inicial=${delay}`
          );

          const jobName = (campaign.campaignType === "email")
            ? "ProcessEmailCampaign"
            : "ProcessCampaign";

          return campaignQueue.add(
            jobName,
            { id: campaign.id, delay, companyId: campaign.companyId },
            { priority: 3, removeOnComplete: { age: 60 * 60, count: 10 }, removeOnFail: { age: 60 * 60, count: 10 } }
          );

        } catch (err) {
          Sentry.captureException(err);
        }
      });

      await Promise.all(promises);

      logger.info('Todas as campanhas foram processadas e adicionadas à fila.');
    }

    // Retomar campanhas pausadas por limite diário
    const pausedCampaigns: { id: number; companyId: number; campaignType: string }[] =
      await sequelize.query(
        `SELECT id, "companyId", "campaignType" FROM "Campaigns"
         WHERE status = 'paused_daily_limit' AND "nextResumeAt" <= NOW()`,
        { type: QueryTypes.SELECT }
      );

    if (pausedCampaigns.length > 0) {
      logger.info(`[DailyLimit] Campanhas pausadas para retomada: ${pausedCampaigns.length}`);
      const resumePromises = pausedCampaigns.map(async (campaign) => {
        try {
          await sequelize.query(
            `UPDATE "Campaigns" SET status = 'EM_ANDAMENTO', "dailySentCount" = 0,
             "currentBatchDate" = CURRENT_DATE, "nextResumeAt" = NULL
             WHERE id = ${campaign.id}`
          );
          logger.info(`[DailyLimit] Campanha ${campaign.id} retomada — novo ciclo diário iniciado`);

          const jobName = campaign.campaignType === "email" ? "ProcessEmailCampaign" : "ProcessCampaign";
          return campaignQueue.add(
            jobName,
            { id: campaign.id, delay: 0, companyId: campaign.companyId },
            { priority: 3, removeOnComplete: { age: 60 * 60, count: 10 }, removeOnFail: { age: 60 * 60, count: 10 } }
          );
        } catch (err) {
          Sentry.captureException(err);
        }
      });
      await Promise.all(resumePromises);
    }
  } catch (err) {
    Sentry.captureException(err);
    logger.error(`Error processing campaigns: ${err.message}`);
  } finally {
    isProcessing = false;
  }
}


async function getCampaign(id, companyId) {
  return await Campaign.findOne({
    where: companyId ? { id, companyId } : { id },
    include: [
      {
        model: ContactList,
        as: "contactList",
        where: companyId ? { companyId } : undefined,
        required: true,
        attributes: ["id", "name"],
        include: [
          {
            model: ContactListItem,
            as: "contacts",
            attributes: ["id", "name", "number", "email", "isWhatsappValid", "isGroup"],
            where: companyId ? { isWhatsappValid: true, companyId } : { isWhatsappValid: true }
          }
        ]
      },
      {
        model: Whatsapp,
        as: "whatsapp",
        where: companyId ? { companyId } : undefined,
        required: false,
        attributes: ["id", "name", "companyId"]
      },
      // {
      //   model: CampaignShipping,
      //   as: "shipping",
      //   include: [{ model: ContactListItem, as: "contact" }]
      // }
    ]
  });
}

async function getContact(id) {
  return await ContactListItem.findByPk(id, {
    attributes: ["id", "name", "number", "email", "isGroup"]
  });
}

async function getOwnedContact(id, companyId) {
  return await ContactListItem.findOne({
    where: { id, companyId },
    attributes: ["id", "name", "number", "email", "isGroup", "companyId"]
  });
}

function canProcessCampaign(campaign) {
  return Boolean(
    campaign &&
    campaign.contactList &&
    !["CANCELADA", "FINALIZADA"].includes(campaign.status)
  );
}

async function getSettings(campaign): Promise<CampaignSettings> {
  try {
    const settings = await CampaignSetting.findAll({
      where: { companyId: campaign.companyId },
      attributes: ["key", "value"]
    });

    let messageInterval: number = 20;
    let longerIntervalAfter: number = 20;
    let greaterInterval: number = 60;
    let variables: any[] = [];
    let startHour: string = "09:00";

    settings.forEach(setting => {
      if (setting.key === "messageInterval") {
        messageInterval = JSON.parse(setting.value);
      }
      if (setting.key === "longerIntervalAfter") {
        longerIntervalAfter = JSON.parse(setting.value);
      }
      if (setting.key === "greaterInterval") {
        greaterInterval = JSON.parse(setting.value);
      }
      if (setting.key === "variables") {
        variables = JSON.parse(setting.value);
      }
      if (setting.key === "startHour") {
        startHour = setting.value || "09:00";
      }
    });

    return {
      messageInterval,
      longerIntervalAfter,
      greaterInterval,
      variables,
      startHour
    };

  } catch (error) {
    console.log(error);
    throw error; // rejeita a Promise com o erro original
  }
}

export function parseToMilliseconds(seconds) {
  return seconds * 1000;
}

async function sleep(seconds) {
  logger.info(
    `Sleep de ${seconds} segundos iniciado: ${moment().format("HH:mm:ss")}`
  );
  return new Promise(resolve => {
    setTimeout(() => {
      logger.info(
        `Sleep de ${seconds} segundos finalizado: ${moment().format(
          "HH:mm:ss"
        )}`
      );
      resolve(true);
    }, parseToMilliseconds(seconds));
  });
}

function getCampaignValidMessages(campaign) {
  const messages = [];

  if (!isEmpty(campaign.message1) && !isNil(campaign.message1)) {
    messages.push(campaign.message1);
  }

  if (!isEmpty(campaign.message2) && !isNil(campaign.message2)) {
    messages.push(campaign.message2);
  }

  if (!isEmpty(campaign.message3) && !isNil(campaign.message3)) {
    messages.push(campaign.message3);
  }

  if (!isEmpty(campaign.message4) && !isNil(campaign.message4)) {
    messages.push(campaign.message4);
  }

  if (!isEmpty(campaign.message5) && !isNil(campaign.message5)) {
    messages.push(campaign.message5);
  }

  return messages;
}

function getCampaignValidConfirmationMessages(campaign) {
  const messages = [];

  if (
    !isEmpty(campaign.confirmationMessage1) &&
    !isNil(campaign.confirmationMessage1)
  ) {
    messages.push(campaign.confirmationMessage1);
  }

  if (
    !isEmpty(campaign.confirmationMessage2) &&
    !isNil(campaign.confirmationMessage2)
  ) {
    messages.push(campaign.confirmationMessage2);
  }

  if (
    !isEmpty(campaign.confirmationMessage3) &&
    !isNil(campaign.confirmationMessage3)
  ) {
    messages.push(campaign.confirmationMessage3);
  }

  if (
    !isEmpty(campaign.confirmationMessage4) &&
    !isNil(campaign.confirmationMessage4)
  ) {
    messages.push(campaign.confirmationMessage4);
  }

  if (
    !isEmpty(campaign.confirmationMessage5) &&
    !isNil(campaign.confirmationMessage5)
  ) {
    messages.push(campaign.confirmationMessage5);
  }

  return messages;
}

function getProcessedMessage(msg: string, variables: any[], contact: any) {
  return renderCampaignTemplate(msg, contact, variables);
}

const checkerWeek = async (companyId: number) => {
  const sab = moment().day() === 6;
  const dom = moment().day() === 0;

  const sabado = await CampaignSetting.findOne({
    where: { key: "sabado", companyId }
  });

  const domingo = await CampaignSetting.findOne({
    where: { key: "domingo", companyId }
  });

  if (sabado?.value === "false" && sab) {
    return false;
  }

  if (domingo?.value === "false" && dom) {
    return false;
  }

  return true;
};

const checkTime = async (companyId: number) => {
  const startHour = await CampaignSetting.findOne({
    where: {
      key: "startHour",
      companyId
    }
  });

  const endHour = await CampaignSetting.findOne({
    where: {
      key: "endHour",
      companyId
    }
  });

  if (!startHour || !endHour) return true;

  const hour = startHour.value as unknown as number;
  const endHours = endHour.value as unknown as number;

  const timeNow = moment().format("HH:mm") as unknown as number;

  if (timeNow <= endHours && timeNow >= hour) {
    return true;
  }

  logger.info(
    `Empresa ${companyId}: Envio inicia as ${hour} e termina as ${endHours}, hora atual ${timeNow} não está dentro do horário`
  );

  return false;
};

// const checkerLimitToday = async (whatsappId: number) => {
//   try {

//     const setting = await SettingMessage.findOne({
//       where: { whatsappId: whatsappId }
//     });


//     const lastUpdate = moment(setting.dateStart);

//     const now = moment();

//     const passou = now.isAfter(lastUpdate, "day");



//     if (setting.sendToday <= setting.limit) {
//       await setting.update({
//         dateStart: moment().format()
//       });

//       return true;
//     }

//     const zerar = true
//     if(passou) {
//       await setting.update({
//         sendToday: 0,
//         dateStart: moment().format()
//       });

//       setting.reload();
//     }


//     setting.reload();

//     logger.info(`Enviada hoje ${setting.sendToday} limite ${setting.limit}`);
//     // sendMassMessage.clean(0, "delayed");
//     // sendMassMessage.clean(0, "wait");
//     // sendMassMessage.clean(0, "active");
//     // sendMassMessage.clean(0, "completed");
//     // sendMassMessage.clean(0, "failed");
//     // sendMassMessage.pause();
//     return false;
//   } catch (error) {
//     logger.error("conexão não tem configuração de envio.");
//   }
// };

export function randomValue(min, max) {
  return Math.floor(Math.random() * max) + min;
}

async function verifyAndFinalizeCampaign(campaign) {
  const currentCampaign = await Campaign.findByPk(campaign.id);
  if (!currentCampaign) return;

  const count1 = await ContactListItem.count({
    where: { contactListId: currentCampaign.contactListId }
  });

  const count2 = await CampaignShipping.count({
    where: {
      campaignId: currentCampaign.id,
      deliveredAt: {
        [Op.ne]: null
      },
      confirmation: currentCampaign.confirmation ? true : { [Op.or]: [null, false] }
    }
  });

  if (count1 > 0 && count1 === count2) {
    await currentCampaign.update({ status: "FINALIZADA", completedAt: moment(), nextResumeAt: null });
  } else if (
    currentCampaign.dailyLimit > 0 &&
    (currentCampaign.dailySentCount || 0) >= currentCampaign.dailyLimit &&
    count2 < count1
  ) {
    const nextResumeAt = calculateNextResumeAt(currentCampaign.scheduledAt, "09:00");
    await currentCampaign.update({
      status: "paused_daily_limit",
      nextResumeAt
    });
    logger.info(
      `[DailyLimit] Campanha ${currentCampaign.id}: limite diário atingido (${currentCampaign.dailySentCount}/${currentCampaign.dailyLimit}). Pausada até ${nextResumeAt.toISOString()}`
    );
  }

  const io = getIO();
  io.of(String(currentCampaign.companyId))
    .emit(`company-${currentCampaign.companyId}-campaign`, {
      action: "update",
      record: currentCampaign
    });
}

async function handleProcessCampaign(job) {
  try {
    const { id, companyId }: ProcessCampaignData = job.data;
    const campaign = await getCampaign(id, companyId);
    if (!canProcessCampaign(campaign)) {
      logger.warn(`[Campaign] Processamento ignorado: campanha indisponivel ou bloqueada. Campanha=${id};Empresa=${companyId}`);
      return;
    }
    const settings = await getSettings(campaign);
    if (campaign) {
      const { contacts } = campaign.contactList;
      if (isArray(contacts)) {
        const contactData = contacts.map(contact => ({
          contactId: contact.id,
          campaignId: campaign.id,
          variables: settings.variables,
          isGroup: contact.isGroup
        }));

        const longerIntervalAfterCount = Number(settings.longerIntervalAfter) || 20;
        const greaterIntervalSeconds = Number(settings.greaterInterval) || 60;
        const messageIntervalSeconds = Number(settings.messageInterval) || 20;
        const randomizedDispatch = Boolean(campaign.randomizedDispatch);
        const randomMinDelay = Math.max(
          5,
          Number(campaign.dispatchMinDelaySeconds || messageIntervalSeconds || 5)
        );
        const randomMaxDelay = Math.max(
          randomMinDelay,
          Number(campaign.dispatchMaxDelaySeconds || greaterIntervalSeconds || 60)
        );

        let nextDispatchAt = campaign.scheduledAt ? new Date(campaign.scheduledAt) : new Date();

        const isAllowedTime = await checkTime(campaign.companyId);
        const isAllowedWeek = await checkerWeek(campaign.companyId);

        // Aplicar limite diário: filtrar contatos já enviados e limitar lote
        const dailyLimit = Number(campaign.dailyLimit) || 0;
        let batchContactData = contactData;

        if (dailyLimit > 0) {
          const sentShippings = await CampaignShipping.findAll({
            where: { campaignId: campaign.id, deliveredAt: { [Op.ne]: null } },
            attributes: ["contactId"]
          });
          const sentContactIds = new Set(sentShippings.map((s: any) => s.contactId));
          const pendingContactData = contactData.filter(c => !sentContactIds.has(c.contactId));

          const remainingToday = Math.max(0, dailyLimit - (Number(campaign.dailySentCount) || 0));
          batchContactData = pendingContactData.slice(0, remainingToday);

          if (batchContactData.length === 0) {
            const nextResumeAt = calculateNextResumeAt(campaign.scheduledAt, settings.startHour || "09:00");
            const estimated = Math.ceil(pendingContactData.length / dailyLimit);
            await campaign.update({
              status: "paused_daily_limit",
              nextResumeAt,
              estimatedDays: estimated
            });
            logger.info(`[DailyLimit] Campanha ${campaign.id}: cota diária já atingida para hoje. Próxima retomada: ${nextResumeAt.toISOString()}`);
            return;
          }

          if (pendingContactData.length > remainingToday) {
            const nextResumeAt = calculateNextResumeAt(campaign.scheduledAt, settings.startHour || "09:00");
            const estimated = Math.ceil(pendingContactData.length / dailyLimit);
            await campaign.update({
              nextResumeAt,
              estimatedDays: estimated
            });
            logger.info(
              `[DailyLimit] Campanha ${campaign.id}: lote de ${batchContactData.length}/${pendingContactData.length} pendentes em envio hoje. Próxima retomada agendada para: ${nextResumeAt.toISOString()}`
            );
          }
        }

        const queuePromises = [];
        for (let i = 0; i < batchContactData.length; i++) {
          const intervalSeconds = randomizedDispatch
            ? Math.floor(Math.random() * (randomMaxDelay - randomMinDelay + 1)) + randomMinDelay
            : (longerIntervalAfterCount > 0 && i >= longerIntervalAfterCount
              ? greaterIntervalSeconds
              : messageIntervalSeconds);

          nextDispatchAt = addSeconds(nextDispatchAt, intervalSeconds);

          const { contactId, campaignId, variables } = batchContactData[i];
          let delay = Math.max(differenceInSeconds(nextDispatchAt, new Date()), 0) * 1000;

          // Se não for horário permitido, adicionamos um delay de 1 hora para reprocessar
          if (!isAllowedTime || !isAllowedWeek) {
            delay += 3600000; // +1 hora
          }

          const queuePromise = campaignQueue.add(
            "PrepareContact",
            { contactId, campaignId, variables, delay, companyId: campaign.companyId, contactIndex: i },
            { removeOnComplete: true, delay }
          );
          queuePromises.push(queuePromise);
          logger.info(
            `Registro enviado pra fila de disparo: Campanha=${campaign.id};delay=${delay};intervalSeconds=${intervalSeconds};randomized=${randomizedDispatch};index=${i}`
          );
        }
        await Promise.all(queuePromises);
        // await campaign.update({ status: "EM_ANDAMENTO" });
      }
    }
  } catch (err: any) {
    Sentry.captureException(err);
  }
}

function calculateDelay(index, baseDelay, longerIntervalAfter, greaterInterval, messageInterval) {
  const diffSeconds = differenceInSeconds(baseDelay, new Date());
  if (index > longerIntervalAfter) {
    return diffSeconds * 1000 + greaterInterval
  } else {
    return diffSeconds * 1000 + messageInterval
  }
}

async function handlePrepareContact(job) {
  try {
    const { contactId, campaignId, delay, variables, companyId, contactIndex }: PrepareContactData =
      job.data;
    const campaign = await getCampaign(campaignId, companyId);
    if (!canProcessCampaign(campaign)) {
      logger.warn(`[Campaign] PrepareContact ignorado: campanha indisponivel ou bloqueada. Campanha=${campaignId};Empresa=${companyId}`);
      return;
    }

    const contact = await getOwnedContact(contactId, campaign.companyId);
    if (!contact) {
      logger.warn(`[Campaign] PrepareContact ignorado: contato/lista fora da empresa. Campanha=${campaignId};Empresa=${companyId}`);
      return;
    }
    const campaignShipping: any = {};
    campaignShipping.number = contact.number;
    campaignShipping.contactId = contactId;
    campaignShipping.campaignId = campaignId;
    const messages = getCampaignValidMessages(campaign);

    if (messages.length > 0) {
      // Distribuição balanceada (Round-Robin pelos índices dos contatos na lista)
      const selectedIndex = typeof contactIndex === "number"
        ? Math.abs(contactIndex) % messages.length
        : Math.floor(Math.random() * messages.length);

      let baseMessage = messages[selectedIndex] || messages[0] || "";

      // Personalização inteligente com IA no envio (quando habilitada para texto simples)
      if (
        campaign.enableAiMessageVariation &&
        campaign.messageType === "text" &&
        baseMessage
      ) {
        try {
          const result = await generateSingleVariation(baseMessage, campaign.companyId);
          if (result.reason === "no_credits") {
            logger.info(
              `[Campaign] IA: créditos insuficientes (empresa ${campaign.companyId}). ` +
              `Campanha ${campaignId}, contato ${contactId} — mensagem original será usada.`
            );
          } else if (result.reason === "error") {
            logger.warn(
              `[Campaign] IA: erro ao gerar variação (empresa ${campaign.companyId}). ` +
              `Campanha ${campaignId}, contato ${contactId} — mensagem original será usada.`
            );
          } else if (result.reason === "ok" && result.message) {
            baseMessage = result.message;
          }
        } catch (aiErr: any) {
          logger.warn(`[Campaign] IA: falha ao gerar variação para contato ${contactId}: ${aiErr?.message || aiErr}`);
        }
      }

      const message = getProcessedMessage(baseMessage, variables, contact);
      campaignShipping.message = message === null ? "" : `\u200c ${message}`;
    }
    if (campaign.confirmation) {
      const confirmationMessages =
        getCampaignValidConfirmationMessages(campaign);
      if (confirmationMessages.length) {
        const confIndex = typeof contactIndex === "number"
          ? Math.abs(contactIndex) % confirmationMessages.length
          : Math.floor(Math.random() * confirmationMessages.length);
        const message = getProcessedMessage(
          confirmationMessages[confIndex] || confirmationMessages[0] || "",
          variables,
          contact
        );
        campaignShipping.confirmationMessage = `\u200c ${message}`;
      }
    }
    const [record, created] = await CampaignShipping.findOrCreate({
      where: {
        campaignId: campaignShipping.campaignId,
        contactId: campaignShipping.contactId
      },
      defaults: campaignShipping
    });

    if (
      !created &&
      record.deliveredAt === null &&
      record.confirmationRequestedAt === null
    ) {
      record.set(campaignShipping);
      await record.save();
    }

    if (
      record.deliveredAt === null &&
      record.confirmationRequestedAt === null
    ) {
      const nextJob = await campaignQueue.add(
        "DispatchCampaign",
        {
          campaignId: campaign.id,
          campaignShippingId: record.id,
          contactListItemId: contactId,
          companyId: campaign.companyId
        },
        {
          delay: 0,
          removeOnComplete: true
        }
      );

      await record.update({ jobId: String(nextJob.id) });
    }

    await verifyAndFinalizeCampaign(campaign);
  } catch (err: any) {
    Sentry.captureException(err);
    logger.error(`campaignQueue -> PrepareContact -> error: ${err.message}`);
  }
}

async function handleDispatchCampaign(job) {
  try {
    const { data } = job;
    const { campaignShippingId, campaignId, companyId }: DispatchCampaignData = data;
    const campaign = await getCampaign(campaignId, companyId);
    if (!canProcessCampaign(campaign)) {
      logger.warn(`[Campaign] Dispatch ignorado: campanha indisponivel ou bloqueada. Campanha=${campaignId};Empresa=${companyId}`);
      return;
    }

    if (!campaign.whatsapp || Number(campaign.whatsapp.companyId || campaign.companyId) !== Number(campaign.companyId)) {
      await CampaignShipping.update(
        { failedAt: moment(), errorMessage: "INVALID_CAMPAIGN_RELATIONSHIP" },
        { where: { id: campaignShippingId, campaignId } }
      );
      logger.warn(`[Campaign] Dispatch bloqueado: whatsapp invalido. Campanha=${campaignId};Empresa=${companyId}`);
      return;
    }

    // Engine-aware: Baileys retorna o socket real; whatsmeow retorna o
    // ProviderWbotAdapter (mesma interface sendMessage/sendPresenceUpdate/user).
    const wbot = await getDispatchWbot(campaign.whatsapp, campaign.companyId);

    if (!wbot) {
      logger.error(`campaignQueue -> DispatchCampaign -> error: wbot not found`);
      return;
    }

    if (!campaign.whatsapp) {
      logger.error(`campaignQueue -> DispatchCampaign -> error: whatsapp not found`);
      return;
    }

    if (!wbot?.user?.id) {
      logger.error(`campaignQueue -> DispatchCampaign -> error: wbot user not found`);
      return;
    }

    logger.info(
      `Disparo de campanha solicitado: Campanha=${campaignId};Registro=${campaignShippingId}`
    );

    const campaignShipping = await CampaignShipping.findByPk(
      campaignShippingId,
      {
        include: [{ model: ContactListItem, as: "contact", where: { companyId: campaign.companyId } }]
      }
    );

    if (!campaignShipping || Number(campaignShipping.campaignId) !== Number(campaign.id)) {
      logger.warn(`[Campaign] Dispatch ignorado: registro de envio invalido. Campanha=${campaignId};Empresa=${companyId}`);
      return;
    }

    const renderedButtons = renderCampaignTemplate(campaign.buttons || [], campaignShipping.contact, []);
    const renderedListSections = renderCampaignTemplate(campaign.listSections || [], campaignShipping.contact, []);
    const renderedCarouselCards = renderCampaignTemplate(campaign.carouselCards || [], campaignShipping.contact, []);
    const renderedListButtonText = renderCampaignTemplate(campaign.listButtonText || "", campaignShipping.contact, []);
    const renderedListFooter = renderCampaignTemplate(campaign.listFooter || "", campaignShipping.contact, []);
    const renderedConfirmationMessage = renderCampaignTemplate(campaignShipping.confirmationMessage || "", campaignShipping.contact, []);

    campaign.buttons = renderedButtons;
    campaign.listSections = renderedListSections;
    campaign.carouselCards = renderedCarouselCards;
    campaign.listButtonText = renderedListButtonText || campaign.listButtonText;
    campaign.listFooter = renderedListFooter || campaign.listFooter;
    campaignShipping.confirmationMessage = renderedConfirmationMessage;

    const chatId = campaignShipping.contact.isGroup ? `${campaignShipping.number}@g.us` : `${campaignShipping.number}@s.whatsapp.net`;

    // Typing indicator antes do envio
    if (campaign.enableTypingIndicator && campaign.typingDurationSeconds > 0) {
      try {
        const durationMs = Math.min(campaign.typingDurationSeconds, 20) * 1000;
        await wbot.sendPresenceUpdate("composing", chatId);
        await new Promise(r => setTimeout(r, durationMs));
        await wbot.sendPresenceUpdate("paused", chatId);
      } catch (typingErr: any) {
        logger.warn(`[Campaign] Typing indicator falhou (ignorado): ${typingErr.message}`);
      }
    }

    const emitTicketUpdate = async (ticketId: number) => {
      const refreshedTicket = await ShowTicketService(ticketId, campaign.companyId);
      const io = getIO();

      io.of(String(campaign.companyId)).emit(`company-${campaign.companyId}-ticket`, {
        action: "update",
        ticket: refreshedTicket,
        ticketId: refreshedTicket.id
      });

      return refreshedTicket;
    };

    const [contact] = await Contact.findOrCreate({
      where: {
        number: campaignShipping.number,
        companyId: campaign.companyId
      },
      defaults: {
        companyId: campaign.companyId,
        name: campaignShipping.contact?.name || campaignShipping.number,
        number: campaignShipping.number,
        email: campaignShipping.contact?.email || "",
        whatsappId: campaign.whatsappId,
        profilePicUrl: ""
      }
    });

    const whatsapp = await Whatsapp.findOne({
      where: { id: campaign.whatsappId, companyId: campaign.companyId }
    });

    let ticket = await Ticket.findOne({
      where: {
        contactId: contact.id,
        companyId: campaign.companyId,
        whatsappId: whatsapp ? whatsapp.id : campaign.whatsappId,
        status: ["open", "pending"]
      }
    });

    const targetStatus = campaign.openTicket === "enabled"
      ? (campaign.statusTicket || "open")
      : "closed";

    if (!ticket) {
      ticket = await Ticket.findOne({
        where: {
          contactId: contact.id,
          companyId: campaign.companyId,
          whatsappId: whatsapp ? whatsapp.id : campaign.whatsappId
        },
        order: [["updatedAt", "DESC"]]
      });

      if (ticket) {
        if (campaign.openTicket === "enabled") {
          await ticket.update({
            queueId: campaign?.queueId || ticket.queueId,
            userId: campaign?.userId || ticket.userId,
            status: targetStatus
          });
        }
      }
    }

    if (!ticket) {
      ticket = await Ticket.create({
        companyId: campaign.companyId,
        contactId: contact.id,
        whatsappId: whatsapp ? whatsapp.id : campaign.whatsappId,
        queueId: campaign?.queueId || null,
        userId: campaign?.userId || null,
        status: targetStatus
      });
    }

    ticket = await ShowTicketService(ticket.id, campaign.companyId);

    if (campaign.confirmation && campaignShipping.confirmation === null) {
      const confirmationMessage = await wbot.sendMessage(chatId, {
        text: `\u200c ${renderedConfirmationMessage}`
      });

      await verifyMessage(
        confirmationMessage,
        ticket,
        contact,
        null,
        false,
        false,
        false,
        false,
        undefined,
        "system"
      );

      await campaignShipping.update({ confirmationRequestedAt: moment() });
    } else {
      if (!campaign.mediaPath) {
        let sentMessage;
        if (campaign.messageType === "buttons" && renderedButtons?.length) {
          sentMessage = await sendButtonMessage(wbot, chatId, campaignShipping.message, "", renderedButtons);
        } else if (campaign.messageType === "list" && ((renderedListSections as any[])?.length || renderedButtons?.length)) {
          sentMessage = await sendListMessage(
            wbot,
            chatId,
            campaignShipping.message,
            campaign.listButtonText || "Ver opções",
            (campaign.listSections as any[])?.length ? campaign.listSections : campaign.buttons,
            campaign.listFooter || undefined
          );
        } else if (campaign.messageType === "carousel" && campaign.carouselCards?.length) {
          sentMessage = await sendCarouselMessage(wbot, chatId, campaign.carouselCards);
        } else if (campaign.messageType === "poll" && campaignShipping.message && campaign.buttons?.length) {
          // Para enquete: message = pergunta, buttons[].displayText = opções
          const pollOptions = (campaign.buttons as any[]).map((b: any) => b.displayText).filter(Boolean);
          if (pollOptions.length >= 2) {
            sentMessage = await wbot.sendMessage(chatId, {
              poll: { name: campaignShipping.message, values: pollOptions, selectableCount: 1 }
            } as any);
          } else {
            sentMessage = await wbot.sendMessage(chatId, { text: `\u200c ${campaignShipping.message}` });
          }
        } else {
          sentMessage = await wbot.sendMessage(chatId, {
            text: `\u200c ${campaignShipping.message}`
          });
        }

        if (sentMessage) {
          await verifyMessage(
            sentMessage,
            ticket,
            contact,
            null,
            false,
            false,
            false,
            false,
            undefined,
            "system"
          );
        }
      }

      if (campaign.mediaPath) {
        const publicFolder = path.resolve(__dirname, "..", "public");
        const filePath = path.join(publicFolder, `company${campaign.companyId}`, campaign.mediaPath);

        const options = await getMessageOptions(campaign.mediaName, filePath, String(campaign.companyId), `\u200c ${campaignShipping.message}`);
        if (Object.keys(options).length) {
          if (options.mimetype === "audio/mp4") {
            const audioMessage = await wbot.sendMessage(chatId, {
              text: `\u200c ${campaignShipping.message}`
            });

            await verifyMessage(
              audioMessage,
              ticket,
              contact,
              null,
              false,
              false,
              false,
              false,
              undefined,
              "system"
            );
          }
          const sentMessage = await wbot.sendMessage(chatId, { ...options });

          await verifyMediaMessage(sentMessage, ticket, ticket.contact, null, false, false, wbot);
        }
      }
    }

    await campaignShipping.update({ deliveredAt: moment() });
    await Campaign.increment("dailySentCount", { by: 1, where: { id: campaign.id } });
    ticket = await emitTicketUpdate(ticket.id);
    await verifyAndFinalizeCampaign(campaign);

    const io = getIO();
    io.of(String(campaign.companyId))
      .emit(`company-${campaign.companyId}-campaign`, {
        action: "update",
        record: campaign
      });

    logger.info(
      `Campanha enviada para: Campanha=${campaignId};Contato=${campaignShipping.contact.name}`
    );
  } catch (err: any) {
    Sentry.captureException(err);
    logger.error(err.message);
    console.log(err.stack);
  }
}

async function handleLoginStatus(job) {
  const thresholdTime = new Date();
  thresholdTime.setMinutes(thresholdTime.getMinutes() - 5);

  await User.update({ online: false }, {
    where: {
      updatedAt: { [Op.lt]: thresholdTime },
      online: true,
    },
  });
}

async function handleResumeTicketsOutOfHour(job) {
  // logger.info("Buscando atendimentos perdidos nas filas");
  try {
    const companies = await Company.findAll({
      attributes: ['id', 'name'],
      where: {
        status: true
      },
      include: [
        {
          model: Whatsapp,
          attributes: ["id", "name", "status", "timeSendQueue", "sendIdQueue"],
          where: {
            timeSendQueue: { [Op.gt]: 0 }
          }
        },
      ]
    });

    companies.map(async c => {

      c.whatsapps.map(async w => {

        if (w.status === "CONNECTED") {
          var companyId = c.id;

          const moveQueue = w.timeSendQueue ? w.timeSendQueue : 0;
          const moveQueueId = w.sendIdQueue;
          const moveQueueTime = moveQueue;
          const idQueue = moveQueueId;
          const timeQueue = moveQueueTime;

          if (moveQueue > 0) {

            if (!isNaN(idQueue) && Number.isInteger(idQueue) && !isNaN(timeQueue) && Number.isInteger(timeQueue)) {

              const tempoPassado = moment().subtract(timeQueue, "minutes").utc().format();
              // const tempoAgora = moment().utc().format();

              const { count, rows: tickets } = await Ticket.findAndCountAll({
                attributes: ["id"],
                where: {
                  status: "pending",
                  queueId: null,
                  companyId: companyId,
                  whatsappId: w.id,
                  updatedAt: {
                    [Op.lt]: tempoPassado
                  },
                  // isOutOfHour: false
                },
                include: [
                  {
                    model: Contact,
                    as: "contact",
                    attributes: ["id", "name", "number", "email", "profilePicUrl", "acceptAudioMessage", "active", "disableBot", "urlPicture", "lgpdAcceptedAt", "companyId"],
                    include: ["extraInfo", "tags"]
                  },
                  {
                    model: Queue,
                    as: "queue",
                    attributes: ["id", "name", "color"]
                  },
                  {
                    model: Whatsapp,
                    as: "whatsapp",
                    attributes: ["id", "name", "expiresTicket", "groupAsTicket"]
                  }
                ]
              });

              if (count > 0) {
                tickets.map(async ticket => {
                  await ticket.update({
                    queueId: idQueue
                  });

                  await ticket.reload();

                  const io = getIO();
                  io.of(String(companyId))
                    // .to("notification")
                    // .to(ticket.id.toString())
                    .emit(`company-${companyId}-ticket`, {
                      action: "update",
                      ticket,
                      ticketId: ticket.id
                    });

                  // io.to("pending").emit(`company-${companyId}-ticket`, {
                  //   action: "update",
                  //   ticket,
                  // });

                  logger.info(`Atendimento Perdido: ${ticket.id} - Empresa: ${companyId}`);
                });
              }
            } else {
              logger.info(`Condição não respeitada - Empresa: ${companyId}`);
            }
          }
        }
      });
    });
  } catch (e: any) {
    Sentry.captureException(e);
    logger.error("SearchForQueue -> VerifyQueue: error", e.message);
    throw e;
  }
};

async function handleVerifyQueue(job) {
  // logger.info("Buscando atendimentos perdidos nas filas");
  try {
    const companies = await Company.findAll({
      attributes: ['id', 'name'],
      where: {
        status: true
      },
      include: [
        {
          model: Whatsapp,
          attributes: ["id", "name", "status", "timeSendQueue", "sendIdQueue"]
        },
      ]
    });

    companies.map(async c => {

      c.whatsapps.map(async w => {

        if (w.status === "CONNECTED") {
          var companyId = c.id;

          const moveQueue = w.timeSendQueue ? w.timeSendQueue : 0;
          const moveQueueId = w.sendIdQueue;
          const moveQueueTime = moveQueue;
          const idQueue = moveQueueId;
          const timeQueue = moveQueueTime;

          if (moveQueue > 0) {

            if (!isNaN(idQueue) && Number.isInteger(idQueue) && !isNaN(timeQueue) && Number.isInteger(timeQueue)) {

              const tempoPassado = moment().subtract(timeQueue, "minutes").utc().format();
              // const tempoAgora = moment().utc().format();

              const { count, rows: tickets } = await Ticket.findAndCountAll({
                attributes: ["id"],
                where: {
                  status: "pending",
                  queueId: null,
                  companyId: companyId,
                  whatsappId: w.id,
                  updatedAt: {
                    [Op.lt]: tempoPassado
                  },
                  // isOutOfHour: false
                },
                include: [
                  {
                    model: Contact,
                    as: "contact",
                    attributes: ["id", "name", "number", "email", "profilePicUrl", "acceptAudioMessage", "active", "disableBot", "urlPicture", "lgpdAcceptedAt", "companyId"],
                    include: ["extraInfo", "tags"]
                  },
                  {
                    model: Queue,
                    as: "queue",
                    attributes: ["id", "name", "color"]
                  },
                  {
                    model: Whatsapp,
                    as: "whatsapp",
                    attributes: ["id", "name", "expiresTicket", "groupAsTicket"]
                  }
                ]
              });

              if (count > 0) {
                tickets.map(async ticket => {
                  await ticket.update({
                    queueId: idQueue
                  });

                  await CreateLogTicketService({
                    userId: null,
                    queueId: idQueue,
                    ticketId: ticket.id,
                    type: "redirect"
                  });

                  await ticket.reload();

                  const io = getIO();
                  io.of(String(companyId))
                    // .to("notification")
                    // .to(ticket.id.toString())
                    .emit(`company-${companyId}-ticket`, {
                      action: "update",
                      ticket,
                      ticketId: ticket.id
                    });

                  // io.to("pending").emit(`company-${companyId}-ticket`, {
                  //   action: "update",
                  //   ticket,
                  // });

                  logger.info(`Atendimento Perdido: ${ticket.id} - Empresa: ${companyId}`);
                });
              }
            } else {
              logger.info(`Condição não respeitada - Empresa: ${companyId}`);
            }
          }
        }
      });
    });
  } catch (e: any) {
    Sentry.captureException(e);
    logger.error("SearchForQueue -> VerifyQueue: error", e.message);
    throw e;
  }
};

async function handleRandomUser() {
  // logger.info("Iniciando a randomização dos atendimentos...");

  const jobR = new CronJob('0 */2 * * * *', async () => {

    try {
      const companies = await Company.findAll({
        attributes: ['id', 'name'],
        where: {
          status: true
        },
        include: [
          {
            model: Queues,
            attributes: ["id", "name", "ativarRoteador", "tempoRoteador"],
            where: {
              ativarRoteador: true,
              tempoRoteador: {
                [Op.ne]: 0
              }
            }
          },
        ]
      });

      if (companies) {
        companies.map(async c => {
          c.queues.map(async q => {
            const { count, rows: tickets } = await Ticket.findAndCountAll({
              where: {
                companyId: c.id,
                status: "pending",
                queueId: q.id,
              },
            });

            //logger.info(`Localizado: ${count} filas para randomização.`);

            const getRandomUserId = (userIds) => {
              const randomIndex = Math.floor(Math.random() * userIds.length);
              return userIds[randomIndex];
            };

            // Function to fetch the User record by userId
            const findUserById = async (userId, companyId) => {
              try {
                const user = await User.findOne({
                  where: {
                    id: userId,
                    companyId
                  },
                });

                if (user && user?.profile === "user") {
                  if (user.online === true) {
                    return user.id;
                  } else {
                    // logger.info("USER OFFLINE");
                    return 0;
                  }
                } else {
                  // logger.info("ADMIN");
                  return 0;
                }

              } catch (errorV) {
                Sentry.captureException(errorV);
                logger.error("SearchForUsersRandom -> VerifyUsersRandom: error", errorV.message);
                throw errorV;
              }
            };

            if (count > 0) {
              for (const ticket of tickets) {
                const { queueId, userId } = ticket;
                const tempoRoteador = q.tempoRoteador;
                // Find all UserQueue records with the specific queueId
                const userQueues = await UserQueue.findAll({
                  where: {
                    queueId: queueId,
                  },
                });

                const contact = await ShowContactService(ticket.contactId, ticket.companyId);

                // Extract the userIds from the UserQueue records
                const userIds = userQueues.map((userQueue) => userQueue.userId);

                const tempoPassadoB = moment().subtract(tempoRoteador, "minutes").utc().toDate();
                const updatedAtV = new Date(ticket.updatedAt);

                let settings = await CompaniesSettings.findOne({
                  where: {
                    companyId: ticket.companyId
                  }
                });
                const sendGreetingMessageOneQueues = settings.sendGreetingMessageOneQueues === "enabled" || false;

                if (!userId) {
                  // ticket.userId is null, randomly select one of the provided userIds
                  const randomUserId = getRandomUserId(userIds);


                  if (randomUserId !== undefined && await findUserById(randomUserId, ticket.companyId) > 0) {
                    // Update the ticket with the randomly selected userId
                    //ticket.userId = randomUserId;
                    //ticket.save();

                    if (sendGreetingMessageOneQueues) {
                      const ticketToSend = await ShowTicketService(ticket.id, ticket.companyId);

                      await SendWhatsAppMessage({ body: `\u200e *Assistente Virtual*:\nAguarde enquanto localizamos um atendente... Você será atendido em breve!`, ticket: ticketToSend });

                    }

                    await UpdateTicketService({
                      ticketData: { status: "pending", userId: randomUserId },
                      ticketId: ticket.id,
                      companyId: ticket.companyId,

                    });

                    //await ticket.reload();
                    logger.info(`Ticket ID ${ticket.id} atualizado para UserId ${randomUserId} - ${ticket.updatedAt}`);
                  } else {
                    //logger.info(`Ticket ID ${ticket.id} NOT updated with UserId ${randomUserId} - ${ticket.updatedAt}`);            
                  }

                } else if (userIds.includes(userId)) {
                  if (tempoPassadoB > updatedAtV) {
                    // ticket.userId is present and is in userIds, exclude it from random selection
                    const availableUserIds = userIds.filter((id) => id !== userId);

                    if (availableUserIds.length > 0) {
                      // Randomly select one of the remaining userIds
                      const randomUserId = getRandomUserId(availableUserIds);

                      if (randomUserId !== undefined && await findUserById(randomUserId, ticket.companyId) > 0) {
                        // Update the ticket with the randomly selected userId
                        //ticket.userId = randomUserId;
                        //ticket.save();

                        if (sendGreetingMessageOneQueues) {

                          const ticketToSend = await ShowTicketService(ticket.id, ticket.companyId);
                          await SendWhatsAppMessage({ body: "*Assistente Virtual*:\nAguarde enquanto localizamos um atendente... Você será atendido em breve!", ticket: ticketToSend });
                        };

                        await UpdateTicketService({
                          ticketData: { status: "pending", userId: randomUserId },
                          ticketId: ticket.id,
                          companyId: ticket.companyId,

                        });

                        logger.info(`Ticket ID ${ticket.id} atualizado para UserId ${randomUserId} - ${ticket.updatedAt}`);
                      } else {
                        //logger.info(`Ticket ID ${ticket.id} NOT updated with UserId ${randomUserId} - ${ticket.updatedAt}`);            
                      }

                    }
                  }
                }

              }
            }
          })
        })
      }
    } catch (e) {
      Sentry.captureException(e);
      logger.error("SearchForUsersRandom -> VerifyUsersRandom: error", e.message);
      throw e;
    }

  });

  jobR.start();
}

async function handleProcessLanes() {
  const job = new CronJob('*/1 * * * *', async () => {
    const companies = await Company.findAll({
      include: [
        {
          model: Plan,
          as: "plan",
          attributes: ["id", "name", "useKanban"],
          where: {
            useKanban: true
          }
        },
      ]
    });
    companies.map(async c => {

      try {
        const companyId = c.id;

        const ticketTags = await TicketTag.findAll({
          include: [{
            model: Ticket,
            as: "ticket",
            where: {
              status: "open",
              fromMe: true,
              companyId
            },
            attributes: ["id", "contactId", "updatedAt", "whatsappId"]
          }, {
            model: Tag,
            as: "tag",
            attributes: ["id", "timeLane", "nextLaneId", "greetingMessageLane"],
            where: {
              companyId
            }
          }]
        })

        if (ticketTags.length > 0) {
          ticketTags.map(async t => {
            if (!isNil(t?.tag.nextLaneId) && t?.tag.nextLaneId > 0 && t?.tag.timeLane > 0) {
              const nextTag = await Tag.findOne({
                where: { id: t?.tag.nextLaneId, companyId }
              });

              const dataLimite = new Date();
              dataLimite.setHours(dataLimite.getHours() - Number(t.tag.timeLane));
              const dataUltimaInteracaoChamado = new Date(t.ticket.updatedAt)

              if (dataUltimaInteracaoChamado < dataLimite) {
                await TicketTag.destroy({ where: { ticketId: t.ticketId, tagId: t.tagId } });
                await TicketTag.create({ ticketId: t.ticketId, tagId: nextTag.id });

                const whatsapp = await Whatsapp.findOne({
                  where: { id: t.ticket.whatsappId, companyId }
                });

                if (!isNil(nextTag.greetingMessageLane) && nextTag.greetingMessageLane !== "") {
                  const bodyMessage = nextTag.greetingMessageLane;

                  const contact = await Contact.findOne({
                    where: { id: t.ticket.contactId, companyId }
                  });
                  const ticketUpdate = await ShowTicketService(t.ticketId, companyId);

                  await SendMessage(whatsapp, {
                    number: contact.number,
                    body: `${formatBody(bodyMessage, ticketUpdate)}`,
                    mediaPath: null,
                    companyId: companyId
                  },
                    contact.isGroup
                  )
                }
              }
            }
          })
        }
      } catch (e: any) {
        Sentry.captureException(e);
        logger.error("Process Lanes -> Verify: error", e.message);
        throw e;
      }

    });
  });
  job.start()
}

async function handleCloseTicketsAutomatic() {
  const job = new CronJob('*/1 * * * *', async () => {
    const companies = await Company.findAll({
      where: {
        status: true
      }
    });
    companies.map(async c => {

      try {
        const companyId = c.id;
        await ClosedAllOpenTickets(companyId);
      } catch (e: any) {
        Sentry.captureException(e);
        logger.error("ClosedAllOpenTickets -> Verify: error", e.message);
        throw e;
      }

    });
  });
  job.start()
}

async function handleWhatsapp() {
  const jobW = new CronJob('* 15 3 * * *', async () => {
    //*Whatsapp
    GetWhatsapp();
    jobW.stop();
  }, null, false, 'America/Sao_Paulo')
  jobW.start();
}

async function handleInvoiceCreate() {
  logger.info("GERANDO RECEITA...");
  const job = new CronJob('*/30 * * * * *', async () => {
    try {
      const companies = await Company.findAll();
      for (const c of companies) {
        try {

      // Empresas com plano ilimitado nunca expiram — pular processamento de faturamento
      if (c.id === 1 || c.billing_cycle === "unlimited" || ["Ilimitado", "ILIMITADO", "unlimited"].includes(c.recurrence)) {
        continue;
      }

      const status = c.status;
      const dueDate = companyAccessDate(c);

      // Se dueDate estiver vazio ou inválido, não há como calcular vencimento — pular
      if (!dueDate) {
        continue;
      }

      const date = moment(dueDate).format();
      const timestamp = moment().format();
      const hoje = moment().format("DD/MM/yyyy");
      const vencimento = moment(dueDate).format("DD/MM/yyyy");
      const diff = moment(vencimento, "DD/MM/yyyy").diff(moment(hoje, "DD/MM/yyyy"));
      const dias = moment.duration(diff).asDays();

      if (status === true) {
        //logger.info(`EMPRESA: ${c.id} está ATIVA com vencimento em: ${vencimento} | ${dias}`);

        //Verifico se a empresa está a mais de 10 dias sem pagamento

        if (dias <= -3) {

          // A date alone is not evidence of debt. The service re-reads and
          // locks company -> invoices, preserving newer grants/payments and
          // requiring a real overdue invoice before changing the account.
          const suspended = await suspendOverdueCompany(Number(c.id));
          if (!suspended) continue;
          logger.info(`EMPRESA: ${c.id} foi INATIVADA pela fatura vencida ${suspended.invoiceId}.`);
          logger.info(`EMPRESA: ${c.id} Desativando conexões com o WhatsApp...`);

          try {
            const whatsapps = await Whatsapp.findAll({
              where: {
                companyId: c.id,
              },
              attributes: ['id', 'status', 'session'],
            });
            for (const whatsapp of whatsapps) {
              if (whatsapp.session) {
                // Payment or an administrative grant can arrive while another
                // channel is logging out. Re-read before each independent
                // disconnect; never hold database locks across provider I/O.
                const currentCompany = await Company.findByPk(c.id, {
                  attributes: ["id", "status", "dueDate", "expiration_date", "billing_cycle", "recurrence"]
                });
                if (!currentCompany || currentCompany.status !== false ||
                  companyAccessDate(currentCompany) !== suspended.accessDate ||
                  currentCompany.billing_cycle !== suspended.billing_cycle || currentCompany.recurrence !== suspended.recurrence) break;
                await whatsapp.update({ status: "DISCONNECTED", session: "" });
                const wbot = getWbot(whatsapp.id);
                await wbot.logout();
                logger.info(`EMPRESA: ${c.id} teve o WhatsApp ${whatsapp.id} desconectado...`);
              }
            }

          } catch (error) {
            // Lidar com erros, se houver
            logger.error(`Erro ao buscar os IDs de WhatsApp da empresa ${c.id}: ${error}`);
          }

        } else { // ELSE if(dias <= -3){

          // Empresa 1 é a conta admin/master do sistema — nunca processar faturamento
          if (c.id === 1) {
            continue;
          }

          const plan = await Plan.findByPk(c.planId);

          if (!plan || !plan.amount || !plan.name) {
            logger.warn(`[Invoice Job] Empresa ${c.id} ignorada: plano ausente ou incompleto (planId=${c.planId || "null"})`);
            continue;
          }

          // Escada de faturas: mantém a fatura do mês e as dos próximos meses
          // em aberto (Meu Plano), para o cliente antecipar se quiser.
          const { ensureInvoiceLadder } = await import(
            "./services/SaasBillingService/EnsureInvoiceLadderService"
          );
          await ensureInvoiceLadder(c, plan);




        } // if(dias <= -6){

      } else { // ELSE if(status === true){

        //logger.info(`EMPRESA: ${c.id} está INATIVA`);

      }

        } catch (error) {
          logger.error(`[Invoice Job] Erro ao processar empresa ${c.id}: ${error}`);
        }
      }
    } catch (error) {
      logger.error(`[Invoice Job] Erro ao carregar empresas: ${error}`);
    }
  });
  job.start();
}
// Recorrência de faturas do CRM: gera o próximo ciclo 3 dias antes do
// vencimento (diário às 06:10, horário de São Paulo)
async function handleFaturasRecorrentes() {
  const jobFR = new CronJob("0 10 6 * * *", async () => {
    try {
      const { gerarFaturasRecorrentes } = await import(
        "./services/FinanceiroFaturaService/GerarFaturasRecorrentesService"
      );
      await gerarFaturasRecorrentes();
    } catch (error) {
      logger.error(`[FaturaRecorrente] erro no cron: ${error}`);
    }
  }, null, false, "America/Sao_Paulo");
  jobFR.start();
}

handleInvoiceCreate();
handleWhatsapp();
handleFaturasRecorrentes();
handleProcessLanes();
handleCloseTicketsAutomatic();
handleRandomUser();

async function handleProcessMeeting(job) {
  try {
    const { meetingId, companyId } = job.data;
    const { processMeeting } = await import("./services/MeetingServices/MeetingProcessingService");
    await processMeeting(meetingId, companyId);

    const io = getIO();
    io.to(String(companyId)).emit(`company-${companyId}-meeting`, {
      action: "updated",
      meetingId
    });
  } catch (e: any) {
    Sentry.captureException(e);
    logger.error("MeetingQueue -> ProcessMeeting: error", e.message);
    throw e;
  }
}

export async function startQueueProcess() {
  logger.info("Iniciando processamento de filas");

  const queueConcurrency = parseInt(process.env.QUEUE_CONCURRENCY) || 10;
  const campaignConcurrency = parseInt(process.env.CAMPAIGN_CONCURRENCY) || 20;

  messageQueue.process("SendMessage", queueConcurrency, handleSendMessage);

  scheduleMonitor.process("Verify", 3, handleVerifySchedules);

  sendScheduledMessages.process("SendMessage", 5, handleSendScheduledMessage);

  campaignQueue.process("VerifyCampaignsDaatabase", 2, handleVerifyCampaigns);

  campaignQueue.process("ProcessCampaign", 5, handleProcessCampaign);

  campaignQueue.process("PrepareContact", campaignConcurrency, handlePrepareContact);

  campaignQueue.process("DispatchCampaign", campaignConcurrency, handleDispatchCampaign);

  campaignQueue.process("ProcessEmailCampaign", 10, handleProcessEmailCampaign);

  campaignQueue.process("DispatchEmailCampaign", 10, handleDispatchEmailCampaign);
  campaignQueue.process("ProcessVoiceCampaign", Math.max(1, Number(process.env.VOICE_CAMPAIGN_WORKERS) || 1), async job => {
    const result = await processVoiceCampaign(job.data.id, job.data.companyId);
    if (result.nextDelayMs) await campaignQueue.add("ProcessVoiceCampaign", job.data, { delay: result.nextDelayMs, jobId: `voice-campaign-${job.data.companyId}-${job.data.id}-${Date.now()}`, removeOnComplete: true });
    return result;
  });

  userMonitor.process("VerifyLoginStatus", 2, handleLoginStatus);

  queueMonitor.process("VerifyQueueStatus", 2, handleVerifyQueue);

  meetingQueue.process("ProcessMeeting", 3, handleProcessMeeting);

  const aiAgentRetryConcurrency = parseInt(process.env.AI_AGENT_RETRY_CONCURRENCY) || 2;
  aiAgentRetryQueue.process("RetryReply", aiAgentRetryConcurrency, async job => {
    const { handleAgentRetryJob } = await import(
      "./services/AiOrchestrationService/AiAgentRetryQueueService"
    );
    await handleAgentRetryJob(job as any);
  });
  aiAgentRetryQueue.on("failed", (job, err) => {
    logger.warn(
      `[AiAgentRetry] tentativa ${job?.attemptsMade}/${job?.opts?.attempts} falhou ticket=${job?.data?.ticketId}: ${err?.message}`
    );
  });
  import("./services/AiOrchestrationService/AiAgentRetryQueueService")
    .then(({ registerAgentRetryQueue }) => registerAgentRetryQueue(aiAgentRetryQueue))
    .catch(() => undefined);

  const copilotWebhookConcurrency = parseInt(process.env.COPILOT_WEBHOOK_CONCURRENCY) || 4;
  copilotWebhookQueue.process("ProcessDelivery", copilotWebhookConcurrency, async job => {
    const { handleCopilotWebhookJob } = await import(
      "./services/AiCopilotService/AiCopilotWebhookService"
    );
    await handleCopilotWebhookJob(job as any);
  });

  scheduleMonitor.add(
    "Verify",
    {},
    {
      repeat: { cron: "0 * * * * *", key: "verify" },
      removeOnComplete: true
    }
  );

  campaignQueue.add(
    "VerifyCampaignsDaatabase",
    {},
    {
      repeat: { cron: "*/20 * * * * *", key: "verify-campaing" },
      removeOnComplete: true
    }
  );

  userMonitor.add(
    "VerifyLoginStatus",
    {},
    {
      repeat: { cron: "* * * * *", key: "verify-login" },
      removeOnComplete: true
    }
  );

  queueMonitor.add(
    "VerifyQueueStatus",
    {},
    {
      repeat: { cron: "0 * * * * *", key: "verify-queue" },
      removeOnComplete: true
    }
  );

  // Execuções agendadas - roda a cada 2 minutos
  const automationJob = new CronJob('*/2 * * * *', async () => {
    try {
      await runAutomationJob();
    } catch (error) {
      logger.error(`[Automation Job] Erro: ${error}`);
    }
  });
  automationJob.start();
  logger.info("[Automation Job] Execuções agendadas - a cada 2 minutos");

  // Rotinas do Copiloto IA (briefings agendados) - verifica a cada minuto
  const copilotRoutinesJob = new CronJob('* * * * *', async () => {
    try {
      await runCopilotRoutinesJob();
    } catch (error) {
      logger.error(`[AiCopilotRoutine Job] Erro: ${error}`);
    }
  });
  copilotRoutinesJob.start();
  logger.info("[AiCopilotRoutine Job] Rotinas do Copiloto IA - verificação a cada minuto");

  // Aniversários - roda diariamente às 09:00
  const birthdayJob = new CronJob('0 9 * * *', async () => {
    try {
      await runBirthdayAutomationJob();
    } catch (error) {
      logger.error(`[Automation Birthday Job] Erro: ${error}`);
    }
  });
  birthdayJob.start();
  logger.info("[Automation Birthday Job] Iniciado - diária às 09:00");

  // Kanban Time - a cada 10 minutos
  const kanbanJob = new CronJob('*/10 * * * *', async () => {
    try {
      await runKanbanAutomationJob();
    } catch (error) {
      logger.error(`[Automation Kanban Job] Erro: ${error}`);
    }
  });
  kanbanJob.start();
  logger.info("[Automation Kanban Job] Iniciado - a cada 10 minutos");

  // No Response - a cada 15 minutos
  const noResponseJob = new CronJob('*/15 * * * *', async () => {
    try {
      await runNoResponseAutomationJob();
    } catch (error) {
      logger.error(`[Automation NoResponse Job] Erro: ${error}`);
    }
  });
  noResponseJob.start();
  logger.info("[Automation NoResponse Job] Iniciado - a cada 15 minutos");

  const dispatchJob = new CronJob('*/5 * * * *', async () => {
    try {
      await runScheduledDispatchers();
    } catch (error) {
      logger.error(`[Scheduled Dispatch Job] Erro: ${error}`);
    }
  });
  dispatchJob.start();
  logger.info("[Scheduled Dispatch Job] Iniciado - a cada 5 minutos");

  const officialDispatchJob = new CronJob('*/1 * * * *', async () => {
    try {
      await runScheduledOfficialCampaigns();
    } catch (error) {
      logger.error(`[Official Dispatch Job] Erro: ${error}`);
    }
  });
  officialDispatchJob.start();
  logger.info("[Official Dispatch Job] Iniciado - a cada 1 minuto");

  // Companion text placeholder sweep - relabela placeholders de texto presos
  // (sem evento gatilho no ticket) - a cada 1 minuto
  const companionSweepJob = new CronJob('*/1 * * * *', async () => {
    try {
      await runCompanionTextPlaceholderSweep();
    } catch (error) {
      logger.error(`[CompanionSync TimeoutSweep] Erro: ${error}`);
    }
  });
  companionSweepJob.start();
  logger.info("[CompanionSync TimeoutSweep] Iniciado - a cada 1 minuto");

  const cleanContactsJob = new CronJob('0 7,19 * * *', async () => {
    try {
      logger.info("[cleanLidContacts Job] Iniciando execução agendada");
      await runCleanLidContacts();
      logger.info("[cleanLidContacts Job] Execução concluída");
    } catch (error) {
      logger.error(`[cleanLidContacts Job] Erro: ${error}`);
    }
  });
  cleanContactsJob.start();
  logger.info("[cleanLidContacts Job] Agendado para 07:00 e 19:00 diariamente");

  const chipMonitoringJob = new CronJob('*/15 * * * *', async () => {
    try {
      await syncAllChips();
    } catch (error) {
      logger.error(`[Chip Monitoring Job] Erro: ${error}`);
    }
  });
  chipMonitoringJob.start();
  logger.info("[Chip Monitoring Job] Iniciado - a cada 15 minutos");

  const taskReminderJob = new CronJob('0 * * * *', async () => {
    try {
      await runTaskReminderJob();
    } catch (error) {
      logger.error('[Task Reminder Job] Erro:', error);
    }
  });
  taskReminderJob.start();
  logger.info('[Task Reminder Job] Iniciado - a cada hora');

  const zernioProfileSyncJob = new CronJob("0 30 3 * * *", async () => {
    try {
      await syncZernioContactProfiles();
    } catch (error) {
      logger.error(`[Zernio Profile Sync] Erro: ${error}`);
    }
  });
  zernioProfileSyncJob.start();
  logger.info("[Zernio Profile Sync] Agendado diariamente às 03:30");

  startDispatchProcessor();
}
