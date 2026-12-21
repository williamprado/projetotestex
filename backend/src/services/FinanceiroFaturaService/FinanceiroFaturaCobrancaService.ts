import { Op } from "sequelize";
import FinanceiroFatura from "../../models/FinanceiroFatura";
import CrmClient from "../../models/CrmClient";
import CrmLead from "../../models/CrmLead";
import Contact from "../../models/Contact";
import ScheduledDispatcher from "../../models/ScheduledDispatcher";
import ScheduledDispatchLog from "../../models/ScheduledDispatchLog";
import Whatsapp from "../../models/Whatsapp";
import AppError from "../../errors/AppError";
import GetDefaultWhatsApp from "../../helpers/GetDefaultWhatsApp";
import logger from "../../utils/logger";
import { buildVariables } from "../ScheduledDispatcherService/DispatchSchedulerService";
import { executeScheduledDispatchDelivery } from "../ScheduledDispatcherService/DispatchProcessorService";
import { resolveInvoiceContact } from "./resolveInvoiceContact";

// Cobrança manual de fatura pelo WhatsApp (botão "Cobrar" na tela de faturas,
// IA Financeira e Copiloto). Usa a MESMA entrega dos lembretes automáticos
// (ticket + SendWhatsAppMessage) e grava no mesmo log, com origin "manual",
// para a tela mostrar o histórico de cobranças de cada fatura.

export const DEFAULT_INVOICE_CHARGE_TEMPLATE = `Olá {{firstName}}! 👋

Passando para lembrar da fatura *{{invoiceDescription}}* no valor de *{{invoiceValue}}*, com vencimento em *{{invoiceDueDate}}*.

{{#paymentLink}}Você pode pagar pelo link: {{paymentLink}}

{{/paymentLink}}Qualquer dúvida, é só responder por aqui. Obrigado!`;

export const INVOICE_TEMPLATE_VARIABLES = [
  "firstName",
  "contactName",
  "clientName",
  "invoiceId",
  "invoiceDescription",
  "invoiceValue",
  "invoiceDueDate",
  "invoiceStatus",
  "daysUntilDue",
  "daysLate",
  "paymentLink"
];

const loadInvoice = async (companyId: number, invoiceId: number) =>
  FinanceiroFatura.findOne({
    where: { id: invoiceId, companyId },
    include: [
      { model: CrmClient, include: [{ model: Contact, as: "contact" }] },
      { model: CrmLead }
    ]
  });

interface SendInvoiceChargeParams {
  companyId: number;
  invoiceId: number;
  whatsappId?: number | null;
  template?: string | null;
  userId?: number | null;
}

export const sendInvoiceCharge = async ({
  companyId,
  invoiceId,
  whatsappId,
  template
}: SendInvoiceChargeParams) => {
  const invoice = await loadInvoice(companyId, invoiceId);
  if (!invoice) throw new AppError("Fatura não encontrada.", 404);

  if (["paga", "cancelada"].includes(invoice.status)) {
    throw new AppError(`A fatura já está ${invoice.status}; não há cobrança a enviar.`, 400);
  }

  const { contact, client } = await resolveInvoiceContact(invoice);
  if (!contact?.number) {
    throw new AppError(
      "A fatura não tem um contato de WhatsApp vinculado (cliente ou lead sem telefone cadastrado).",
      400
    );
  }

  let whatsapp: Whatsapp;
  try {
    whatsapp = await GetDefaultWhatsApp(whatsappId || undefined, companyId);
  } catch (err: any) {
    throw new AppError("Nenhuma conexão de WhatsApp conectada para enviar a cobrança.", 400);
  }

  const messageTemplate = String(template || "").trim() || DEFAULT_INVOICE_CHARGE_TEMPLATE;
  const variables = buildVariables(
    { title: "Cobrança manual" } as ScheduledDispatcher,
    contact,
    { invoice },
    client
  );

  const log = await ScheduledDispatchLog.create({
    dispatcherId: null,
    invoiceId: invoice.id,
    origin: "manual",
    contactId: contact.id,
    companyId,
    status: "queued"
  } as any);

  try {
    const { ticket } = await executeScheduledDispatchDelivery({
      contact,
      whatsapp,
      companyId,
      template: messageTemplate,
      variables
    });
    await log.update({
      status: "sent",
      ticketId: ticket.id,
      sentAt: new Date(),
      errorMessage: null
    });
  } catch (err: any) {
    const errorMessage = err?.message || "erro desconhecido";
    await log.update({ status: "error", errorMessage });
    logger.error(
      `[FaturaCobranca] falha ao cobrar fatura ${invoice.id} (empresa ${companyId}): ${errorMessage}`
    );
    throw new AppError(`Falha ao enviar a cobrança pelo WhatsApp: ${errorMessage}`, 500);
  }

  return {
    logId: log.id,
    invoiceId: invoice.id,
    sentAt: log.sentAt,
    whatsapp: { id: whatsapp.id, name: whatsapp.name },
    contact: { id: contact.id, name: contact.name, number: contact.number }
  };
};

export interface InvoiceChargeLog {
  id: number;
  invoiceId: number | null;
  origin: string;
  status: string;
  sentAt: Date | null;
  errorMessage: string | null;
  createdAt: Date;
  contactName: string | null;
  dispatcherTitle: string | null;
  ticketId: number | null;
}

const serializeLog = (log: ScheduledDispatchLog): InvoiceChargeLog => ({
  id: log.id,
  invoiceId: log.invoiceId,
  origin: log.origin || "dispatcher",
  status: log.status,
  sentAt: log.sentAt,
  errorMessage: log.errorMessage,
  createdAt: log.createdAt,
  contactName: log.contact?.name || null,
  dispatcherTitle: log.dispatcher?.title || null,
  ticketId: log.ticketId
});

export const listInvoiceCharges = async (
  companyId: number,
  invoiceId: number
): Promise<InvoiceChargeLog[]> => {
  const invoice = await FinanceiroFatura.findOne({
    where: { id: invoiceId, companyId },
    attributes: ["id"]
  });
  if (!invoice) throw new AppError("Fatura não encontrada.", 404);

  const logs = await ScheduledDispatchLog.findAll({
    where: { companyId, invoiceId },
    include: [
      { model: Contact, attributes: ["id", "name"], required: false },
      { model: ScheduledDispatcher, attributes: ["id", "title"], required: false }
    ],
    order: [["id", "DESC"]],
    limit: 100
  });
  return logs.map(serializeLog);
};

export interface InvoiceChargeSummary {
  count: number;
  lastStatus: string | null;
  lastSentAt: Date | null;
  lastOrigin: string | null;
}

// Resumo por fatura para a listagem: quantas cobranças e a última.
export const summarizeInvoiceCharges = async (
  companyId: number,
  invoiceIds: number[]
): Promise<Record<number, InvoiceChargeSummary>> => {
  const ids = invoiceIds.map(Number).filter(id => Number.isFinite(id) && id > 0).slice(0, 500);
  if (!ids.length) return {};

  const logs = await ScheduledDispatchLog.findAll({
    where: { companyId, invoiceId: { [Op.in]: ids } },
    attributes: ["id", "invoiceId", "status", "sentAt", "origin", "createdAt"],
    order: [["id", "DESC"]]
  });

  return logs.reduce((acc, log) => {
    const key = Number(log.invoiceId);
    if (!acc[key]) {
      acc[key] = {
        count: 0,
        lastStatus: log.status,
        lastSentAt: log.sentAt || log.createdAt,
        lastOrigin: log.origin || "dispatcher"
      };
    }
    acc[key].count += 1;
    return acc;
  }, {} as Record<number, InvoiceChargeSummary>);
};

export default sendInvoiceCharge;
