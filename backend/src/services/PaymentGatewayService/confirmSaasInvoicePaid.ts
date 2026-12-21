import * as Sentry from "@sentry/node";
import moment from "moment";
import Company from "../../models/Company";
import Invoices from "../../models/Invoices";
import Plan from "../../models/Plan";
import { getIO } from "../../libs/socket";
import ListWhatsAppsService from "../WhatsappService/ListWhatsAppsService";
import { StartWhatsAppSession } from "../WbotServices/StartWhatsAppSession";
import logger from "../../utils/logger";
import sequelize from "../../database";
import { companyAccessDate, hasInvoiceCancellationClaim } from "../SaasBillingService/CompanyBillingState";
import AppError from "../../errors/AppError";
import { notifySubscriptionChanged } from "../SaasBillingService/SubscriptionStateEvents";

// Confirma o pagamento de uma fatura SaaS (assinatura do tenant), chamado por
// todos os webhooks (Asaas, Mercado Pago, InfinitePay, Stripe, Efí Pix).
// Idempotente: fatura já paga não gera efeito duplo.
//
// Novo vencimento: um mês após o vencimento da fatura paga, nunca antes do
// vencimento atual da empresa. Assim o cliente pode antecipar as faturas dos
// próximos meses (escada do Meu Plano) e cada uma estende o plano em um mês.
export const confirmSaasInvoicePaid = async (
  invoiceId: number,
  paymentInfo: Record<string, any> = {}
): Promise<boolean> => {
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) return false;

  const candidate = await Invoices.findByPk(invoiceId, { attributes: ["id", "companyId"] });
  if (!candidate) return false;
  // Match charge issuance and administrative updates: Company → Invoice. A
  // concurrent webhook waits, then observes paid instead of extending twice.
  const settled = await sequelize.transaction(async transaction => {
    const company = await Company.findByPk(candidate.companyId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!company) return null;
    const invoice = await Invoices.findOne({ where: { id: invoiceId, companyId: company.id }, transaction, lock: transaction.LOCK.UPDATE });
    if (!invoice || (invoice.status !== "open" && !(invoice.status === "cancelled" && paymentInfo.provider !== "manual"))) return null;
    if (paymentInfo.provider === "manual" && (invoice.paymentMeta?.issuing ||
      (hasInvoiceCancellationClaim(invoice) && invoice.paymentMeta.adminCancellationClaim.state !== "blocked"))) {
      throw new AppError("Concilie a emissão em andamento antes de registrar a baixa manual.", 409);
    }
    const plan = company.planId ? await Plan.findByPk(company.planId, { transaction }) : null;
    const { recurrencePeriodMonths } = await import("../SaasBillingService/EnsureInvoiceLadderService");
    const period = recurrencePeriodMonths(company.recurrence || plan?.recurrence);
    const currentDate = companyAccessDate(company);
    let nextDue = moment(invoice.dueDate).startOf("day").add(period || 1, "month");
    if (!nextDue.isValid()) throw new Error("Fatura sem vencimento válido para renovação.");
    if (currentDate && moment(currentDate).isAfter(nextDue, "day")) nextDue = moment(currentDate).startOf("day");
    const date = period ? nextDue.format("YYYY-MM-DD") : currentDate;
    await invoice.update({
      status: "paid", paidAt: new Date(),
      ...(paymentInfo.txid ? { txid: String(paymentInfo.txid) } : {}),
      paymentMeta: { ...(invoice.paymentMeta || {}), payment: paymentInfo }
    } as any, { transaction });
    await company.update({
      ...(date ? { dueDate: date, expiration_date: date } : {}),
      status: !period || !nextDue.isBefore(moment(), "day")
    }, { transaction });
    return { company, invoice, plan, date };
  });
  if (!settled) return false;
  const { company, invoice, plan, date } = settled;
  notifySubscriptionChanged(Number(company.id), "invoice_paid");

  logger.info(
    `[SaasBilling] fatura #${invoice.id} paga (${paymentInfo.provider || "gateway"}): empresa ${company.id} renovada até ${date}`
  );

  // Gera as próximas faturas da escada imediatamente.
  try {
    const { ensureInvoiceLadder } = await import("../SaasBillingService/EnsureInvoiceLadderService");
    await ensureInvoiceLadder(company, plan);
  } catch (e) {
    Sentry.captureException(e);
  }

  try {
    const whatsapps = await ListWhatsAppsService({ companyId: company.id });
    if (company.status && whatsapps.length > 0) {
      for (const whatsapp of whatsapps) {
        if ((!whatsapp.channel || whatsapp.channel === "whatsapp") && whatsapp.status !== "CONNECTED") {
          try {
            await StartWhatsAppSession(whatsapp, company.id);
          } catch (error) {
            // One unavailable provider/session must not prevent the other
            // channels from recovering after a confirmed payment.
            Sentry.captureException(error);
          }
        }
      }
    }
  } catch (e) {
    Sentry.captureException(e);
  }

  try {
    const io = getIO();
    io.of(String(company.id)).emit(`company-${company.id}-payment`, {
      action: "CONCLUIDA",
      company,
      invoiceId: invoice.id
    });
  } catch (_err) {
    // socket opcional
  }

  return true;
};
