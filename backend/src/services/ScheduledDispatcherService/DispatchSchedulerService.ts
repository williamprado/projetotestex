import moment from "moment-timezone";
import { Op } from "sequelize";
import ScheduledDispatcher from "../../models/ScheduledDispatcher";
import ScheduledDispatchLog from "../../models/ScheduledDispatchLog";
import Contact from "../../models/Contact";
import FinanceiroFatura from "../../models/FinanceiroFatura";
import CrmClient from "../../models/CrmClient";
import CrmLead from "../../models/CrmLead";
import { addDispatchJob } from "../../queues/dispatchQueue";
import { resolveInvoiceContact } from "../FinanceiroFaturaService/resolveInvoiceContact";
import logger from "../../utils/logger";
import { resolveDispatchWhatsapp } from "../ChipServices/ChipRoutingService";

const TZ = process.env.TZ || "America/Sao_Paulo";
const OPEN_INVOICE_STATUS = ["aberta", "vencida"];

interface DispatchTarget {
  contact: Contact;
  client?: CrmClient | null;
  extra?: Record<string, any>;
}

const hasRunForContactToday = async (
  dispatcherId: number,
  companyId: number,
  contactId: number,
  dayStart: Date,
  dayEnd: Date
) => {
  const existing = await ScheduledDispatchLog.findOne({
    where: {
      dispatcherId,
      companyId,
      contactId,
      createdAt: {
        [Op.between]: [dayStart, dayEnd]
      } as any
    }
  });

  return !!existing;
};

// Faturas: uma cobrança por FATURA por dia (e não por contato), para um
// cliente com duas faturas vencendo receber as duas.
const hasRunForInvoiceToday = async (
  dispatcherId: number,
  companyId: number,
  invoiceId: number,
  dayStart: Date,
  dayEnd: Date
) => {
  const existing = await ScheduledDispatchLog.findOne({
    where: {
      dispatcherId,
      companyId,
      invoiceId,
      createdAt: {
        [Op.between]: [dayStart, dayEnd]
      } as any
    }
  });

  return !!existing;
};

// Inclui cliente (com contato) e lead: fatura de lead também é cobrada.
const INVOICE_INCLUDES = [
  {
    model: CrmClient,
    include: [
      {
        model: Contact,
        as: "contact"
      }
    ]
  },
  { model: CrmLead }
];

const invoicesToTargets = async (invoices: FinanceiroFatura[]): Promise<DispatchTarget[]> => {
  const targets: DispatchTarget[] = [];
  for (const invoice of invoices) {
    const { contact, client } = await resolveInvoiceContact(invoice);
    if (!contact?.id || !contact.number) continue;
    targets.push({ contact, client, extra: { invoice } });
  }
  return targets;
};

const collectBirthdayTargets = async (
  dispatcher: ScheduledDispatcher,
  now: moment.Moment
): Promise<DispatchTarget[]> => {
  const clients = await CrmClient.findAll({
    where: {
      companyId: dispatcher.companyId,
      birthDate: { [Op.ne]: null },
      status: "active"
    },
    include: [
      {
        model: Contact,
        as: "contact"
      }
    ]
  });

  const today = now.format("MM-DD");

  return clients
    .map(client => {
      if (!client.birthDate) return null;
      const birthday = moment(client.birthDate).tz(TZ).format("MM-DD");
      if (birthday !== today) return null;
      const contact = client.contact;
      if (!contact?.id || !contact.number) return null;
      return { contact, client };
    })
    .filter(Boolean) as DispatchTarget[];
};

const collectReminderTargets = async (
  dispatcher: ScheduledDispatcher,
  now: moment.Moment
): Promise<DispatchTarget[]> => {
  const daysBefore = dispatcher.daysBeforeDue ?? 0;
  const targetDate = now
    .clone()
    .add(daysBefore, "days")
    .format("YYYY-MM-DD");

  const invoices = await FinanceiroFatura.findAll({
    where: {
      companyId: dispatcher.companyId,
      status: { [Op.in]: OPEN_INVOICE_STATUS },
      ativa: true,
      dataVencimento: targetDate
    },
    include: INVOICE_INCLUDES
  });

  return invoicesToTargets(invoices);
};

const collectClientExpirationTargets = async (
  dispatcher: ScheduledDispatcher,
  now: moment.Moment
): Promise<DispatchTarget[]> => {
  const daysBefore = dispatcher.daysBeforeDue ?? 0;
  const targetDate = now
    .clone()
    .add(daysBefore, "days")
    .format("YYYY-MM-DD");

  const clients = await CrmClient.findAll({
    where: {
      companyId: dispatcher.companyId,
      expirationDate: targetDate,
      status: "active"
    },
    include: [
      {
        model: Contact,
        as: "contact"
      }
    ]
  });

  return clients
    .map(client => {
      const contact = client.contact;
      if (!contact?.id || !contact.number) return null;
      return { contact, client };
    })
    .filter(Boolean) as DispatchTarget[];
};

const collectOverdueTargets = async (
  dispatcher: ScheduledDispatcher,
  now: moment.Moment
): Promise<DispatchTarget[]> => {
  const daysAfter = dispatcher.daysAfterDue ?? 0;
  const limitDate = now.clone().subtract(daysAfter, "days").format("YYYY-MM-DD");

  const invoices = await FinanceiroFatura.findAll({
    where: {
      companyId: dispatcher.companyId,
      status: { [Op.in]: OPEN_INVOICE_STATUS },
      ativa: true,
      dataVencimento: { [Op.lte]: limitDate }
    },
    include: INVOICE_INCLUDES
  });

  return invoicesToTargets(invoices);
};

const formatCurrencyPtBr = (value?: string | number | null) => {
  const numericValue = Number(value ?? 0);
  return numericValue.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
};

export const buildVariables = (
  dispatcher: Pick<ScheduledDispatcher, "title">,
  contact: Contact,
  extra?: Record<string, any>,
  client?: CrmClient | null
) => {
  const variables: Record<string, any> = {
    contactName: contact.name,
    firstName: contact.name?.split(" ")[0] || "",
    contactNumber: contact.number,
    contactEmail: contact.email,
    dispatcherTitle: dispatcher.title
  };

  if (client) {
    variables.clientName = client.name || client.companyName;
    variables.clientType = client.type;
    variables.clientStatus = client.status;
    variables.clientProduct = client.acquiredProduct || "";
    variables.acquiredProduct = client.acquiredProduct || "";
    variables.clientPurchaseValue = client.purchaseValue
      ? formatCurrencyPtBr(client.purchaseValue)
      : "";
    if (client.expirationDate) {
      const expirationMoment = moment.tz(
        String(client.expirationDate).substring(0, 10),
        "YYYY-MM-DD",
        TZ
      );
      variables.clientExpirationDate = expirationMoment.format("DD/MM/YYYY");
      variables.clientExpirationDateISO = expirationMoment.format("YYYY-MM-DD");
      if (!extra?.invoice) {
        variables.invoiceDueDate = variables.clientExpirationDate;
        variables.invoiceDueDateISO = variables.clientExpirationDateISO;
      }
    }
    if (client.birthDate) {
      variables.clientBirthday = moment(client.birthDate).format("YYYY-MM-DD");
    }
  }

  if (contact.birthday) {
    variables.contactBirthday = moment(contact.birthday).format("YYYY-MM-DD");
  }

  if (extra?.invoice) {
    const invoice = extra.invoice as FinanceiroFatura;
    const dueMoment = moment(invoice.dataVencimento).tz(TZ);
    const invoiceNumericValue = Number(invoice.valor ?? 0);
    variables.invoiceId = invoice.id;
    variables.invoiceValue = formatCurrencyPtBr(invoice.valor);
    variables.invoiceValueRaw = invoiceNumericValue;
    variables.invoiceDueDate = dueMoment.format("DD/MM/YYYY");
    variables.invoiceDueDateISO = dueMoment.format("YYYY-MM-DD");
    variables.invoiceStatus = invoice.status;
    variables.invoiceDescription = invoice.descricao || "";
    const today = moment().tz(TZ);
    variables.daysUntilDue = dueMoment.diff(today, "days");
    variables.daysLate = today.diff(dueMoment, "days");
    // Link de pagamento: o do gateway ou o checkout público da fatura
    const frontendUrl = String(process.env.FRONTEND_URL || "").replace(/\/$/, "");
    variables.paymentLink =
      invoice.paymentLink ||
      (invoice.checkoutToken && frontendUrl ? `${frontendUrl}/checkout/${invoice.checkoutToken}` : "");
    variables.checkoutUrl = variables.paymentLink;
    if (!variables.clientName) {
      variables.clientName = (invoice.lead as any)?.name || contact.name || "";
    }
  }

  return variables;
};

const loadTargets = async (
  dispatcher: ScheduledDispatcher,
  now: moment.Moment
): Promise<DispatchTarget[]> => {
  switch (dispatcher.eventType) {
    case "birthday":
      return collectBirthdayTargets(dispatcher, now);
    case "invoice_reminder":
      return collectReminderTargets(dispatcher, now);
    case "client_expiration":
      return collectClientExpirationTargets(dispatcher, now);
    case "invoice_overdue":
      return collectOverdueTargets(dispatcher, now);
    default:
      return [];
  }
};

const ensureDispatcherReady = (
  dispatcher: ScheduledDispatcher,
  now: moment.Moment
) => {
  const startDateTime = moment
    .tz(`${now.format("YYYY-MM-DD")} ${dispatcher.startTime}`, "YYYY-MM-DD HH:mm", TZ);
  if (now.isBefore(startDateTime)) {
    return false;
  }
  if (!dispatcher.whatsappId && (!Array.isArray(dispatcher.chipIds) || dispatcher.chipIds.length === 0)) {
    logger.warn(
      `[ScheduledDispatcher] Dispatcher ${dispatcher.id} sem whatsapp configurado`
    );
    return false;
  }
  return true;
};

const runScheduledDispatchers = async () => {
  const now = moment().tz(TZ);
  const dayStart = now.clone().startOf("day").toDate();
  const dayEnd = now.clone().endOf("day").toDate();

  const dispatchers = await ScheduledDispatcher.findAll({
    where: { active: true }
  });

  for (const dispatcher of dispatchers) {
    if (!ensureDispatcherReady(dispatcher, now)) {
      continue;
    }

    let sendOffset = 0;
    const targets = await loadTargets(dispatcher, now);

    if (!targets.length) {
      continue;
    }

    logger.info(
      `[ScheduledDispatcher] Dispatcher ${dispatcher.id} - ${targets.length} alvos encontrados`
    );

    for (const target of targets) {
      const { contact, extra, client } = target;
      if (!contact?.id || !contact.number) {
        continue;
      }

      const invoiceId: number | null = extra?.invoice?.id ? Number(extra.invoice.id) : null;
      const alreadySent = invoiceId
        ? await hasRunForInvoiceToday(dispatcher.id, dispatcher.companyId, invoiceId, dayStart, dayEnd)
        : await hasRunForContactToday(dispatcher.id, dispatcher.companyId, contact.id, dayStart, dayEnd);

      if (alreadySent) {
        continue;
      }

      const log = await ScheduledDispatchLog.create({
        dispatcherId: dispatcher.id,
        invoiceId,
        origin: "dispatcher",
        contactId: contact.id,
        companyId: dispatcher.companyId,
        status: "queued"
      } as any);

      const delayMs =
        sendOffset * (dispatcher.sendIntervalSeconds || 30) * 1000;
      sendOffset += 1;

      const variables = buildVariables(dispatcher, contact, extra, client || null);

      const routing = await resolveDispatchWhatsapp({
        companyId: dispatcher.companyId,
        dispatchMode: dispatcher.dispatchMode,
        chipIds: dispatcher.chipIds,
        fallbackWhatsappId: dispatcher.whatsappId,
        rotationCursor: dispatcher.rotationCursor
      });

      if (!routing.whatsappId) {
        logger.warn(`[ScheduledDispatcher] Nenhum chip/conexao disponivel para dispatcher ${dispatcher.id}`);
        continue;
      }

      if (dispatcher.dispatchMode === "round_robin" && routing.nextCursor !== dispatcher.rotationCursor) {
        await dispatcher.update({ rotationCursor: routing.nextCursor });
      }

      await addDispatchJob(
        {
          logId: log.id,
          dispatcherId: dispatcher.id,
          companyId: dispatcher.companyId,
          contactId: contact.id,
          whatsappId: routing.whatsappId,
          template: dispatcher.messageTemplate,
          variables,
          delayMs,
          mediaUrl: dispatcher.mediaUrl ?? null,
          mediaType: dispatcher.mediaType ?? null,
          mediaCaption: dispatcher.mediaCaption ?? null
        },
        {}
      );
    }
  }
};

export default runScheduledDispatchers;
