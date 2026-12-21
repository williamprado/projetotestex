import AppError from "../../errors/AppError";

import { Op } from "sequelize";
import GetDefaultWhatsApp from "../../helpers/GetDefaultWhatsApp";
import GetDefaultWhatsAppByUser from "../../helpers/GetDefaultWhatsAppByUser";
import Ticket from "../../models/Ticket";
import ShowContactService from "../ContactServices/ShowContactService";
import { getIO } from "../../libs/socket";
import ShowWhatsAppService from "../WhatsappService/ShowWhatsAppService";
import Queue from "../../models/Queue";
import User from "../../models/User";
import CheckContactOpenTickets from "../../helpers/CheckContactOpenTickets";
import resolveLeadClientForContact from "./helpers/resolveLeadClientForContact";

import CreateLogTicketService from "./CreateLogTicketService";
import ShowTicketService from "./ShowTicketService";
import { trackProductEvent } from "../SystemMetricService";
import { dispatch as webhookDispatch } from "../WebhookDispatch/WebhookDispatchService";
import { dispatchFlowTrigger } from "../FlowBuilderService/FlowTriggerDispatchService";

interface Request {
  contactId: number;
  lid?: string | null;
  status: string;
  userId: number;
  companyId: number;
  queueId?: number;
  whatsappId: string;
}

const CreateTicketService = async ({
  contactId,
  lid,
  status,
  userId,
  queueId,
  companyId,
  whatsappId = ""
}: Request): Promise<Ticket> => {

  const io = getIO();
  const { leadId, clientId } = await resolveLeadClientForContact(contactId, companyId);
  const contact = await ShowContactService(contactId, companyId);

  let whatsapp;
  let defaultWhatsapp

  if (whatsappId !== "undefined" && whatsappId !== null && whatsappId !== "") {
    // console.log("GETTING WHATSAPP CREATE TICKETSERVICE", whatsappId)
    whatsapp = await ShowWhatsAppService(whatsappId, companyId)
  }


  defaultWhatsapp = await GetDefaultWhatsAppByUser(userId);

  if (whatsapp) {
    defaultWhatsapp = whatsapp;
  }
  if (!defaultWhatsapp)
    defaultWhatsapp = await GetDefaultWhatsApp(whatsapp.id, companyId);

  // console.log("defaultWhatsapp", defaultWhatsapp.id, defaultWhatsapp.channel)
  await CheckContactOpenTickets(contactId, defaultWhatsapp.id, companyId);

  const { isGroup } = contact;

  // Sempre que possível, reutiliza o último ticket do contato
  let ticket = await Ticket.findOne({
    where: {
      contactId,
      companyId,
      whatsappId: defaultWhatsapp.id
    },
    order: [["updatedAt", "DESC"]]
  });

  if (ticket && ["closed", "nps", "lgpd"].includes(ticket.status)) {
    await ticket.update({
      whatsappId: defaultWhatsapp.id,
      channel: defaultWhatsapp.channel,
      isGroup,
      userId,
      queueId,
      status: isGroup ? "group" : "open",
      isBot: true,
      isActiveDemand: true,
      webhookPausedUntil: null,
      webhookDisabled: false,
      crmLeadId: leadId ?? ticket.crmLeadId,
      crmClientId: clientId ?? ticket.crmClientId
    });
  } else if (ticket && (!ticket.crmLeadId || !ticket.crmClientId)) {
    await ticket.update({
      crmLeadId: leadId ?? ticket.crmLeadId,
      crmClientId: clientId ?? ticket.crmClientId
    });
  }

  if (!ticket) {
    ticket = await Ticket.create({
      contactId,
      lid: contact?.lid || lid || null,
      companyId,
      whatsappId: defaultWhatsapp.id,
      channel: defaultWhatsapp.channel,
      isGroup,
      userId,
      isBot: true,
      queueId,
      status: isGroup ? "group" : "open",
      isActiveDemand: true,
      webhookDisabled: false,
      crmLeadId: leadId,
      crmClientId: clientId
    });
  }

  // await Ticket.update(
  //   { companyId, queueId, userId, status: isGroup? "group": "open", isBot: true },
  //   { where: { id } }
  // );

  ticket = await ShowTicketService(ticket.id, companyId);

  if (!ticket) {
    throw new AppError("ERR_CREATING_TICKET");
  }

  const shouldUpdateLid =
    (contact?.lid && contact?.lid !== ticket.lid) ||
    (lid && lid !== ticket.lid);

  if (shouldUpdateLid) {
    await ticket.update({ lid: contact?.lid || lid || null });
  }

  ticket = await ShowTicketService(ticket.id, companyId);

  if (!ticket) {
    throw new AppError("ERR_CREATING_TICKET");
  }

  io.of(String(companyId))
    // .to(ticket.status)
    // .to("notification")
    // .to(ticket.id.toString())
    .emit(`company-${companyId}-ticket`, {
      action: "update",
      ticket
    });

  await CreateLogTicketService({
    userId,
    queueId,
    ticketId: ticket.id,
    type: "create"
  });

  trackProductEvent("TICKET_CREATED", { companyId, userId });

  webhookDispatch("TICKET_CREATED", companyId, {
    ticket: {
      id: ticket.id,
      status: ticket.status,
      contactId: ticket.contactId,
      queueId: ticket.queueId,
      userId: ticket.userId
    },
    contact: ticket.contact
      ? { id: ticket.contact.id, name: ticket.contact.name, number: ticket.contact.number }
      : { id: contactId },
    queue: ticket.queue ? { id: ticket.queue.id, name: ticket.queue.name } : null
  });

  // Dispatch flow triggers for ticket_created event (fire-and-forget)
  dispatchFlowTrigger("ticket_created", companyId, {
    ticketId: ticket.id,
    whatsappId: ticket.whatsappId,
    contactNumber: ticket.contact?.number,
    contactName: ticket.contact?.name,
  }).catch(() => null);

  return ticket;
};

export default CreateTicketService;
