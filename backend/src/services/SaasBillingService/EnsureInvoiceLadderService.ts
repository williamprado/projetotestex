import moment from "moment";
import Company from "../../models/Company";
import Invoices from "../../models/Invoices";
import Plan from "../../models/Plan";
import logger from "../../utils/logger";
import sequelize from "../../database";
import { companyAccessDate, hasInvoiceCancellationClaim } from "./CompanyBillingState";

// Faturas da assinatura sempre "à frente": o cliente vê a fatura do mês
// atual e dos próximos meses já em aberto, podendo antecipar. Âncora é o
// vencimento da empresa (Company.dueDate); cada fatura vence um mês depois
// da anterior. Planos anuais geram uma fatura só.

export const MONTHS_AHEAD = 3;

export const planAmountToNumber = (amount: any): number => {
  const text = String(amount ?? "0").trim();
  const normalized = text.includes(",")
    ? text.replace(/\./g, "").replace(",", ".")
    : text;
  const value = Number(normalized);
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
};

// Meses de cada ciclo de cobrança. ILIMITADO (vitalício) não gera faturas.
export const recurrencePeriodMonths = (recurrence: any): number | null => {
  const text = String(recurrence || "MENSAL").toUpperCase();
  if (text.includes("ILIMIT") || text.includes("LIFETIME") || text.includes("VITAL")) return null;
  if (text.includes("TRIM") || text.includes("QUARTER")) return 3;
  if (text.includes("SEMEST") || text.includes("HALF")) return 6;
  if (text.includes("ANU") || text.includes("YEAR")) return 12;
  return 1;
};

export const isMonthlyRecurrence = (recurrence: any): boolean =>
  recurrencePeriodMonths(recurrence) === 1;

const monthKey = (date: any): string => moment(date).format("YYYY-MM");

export const ensureInvoiceLadder = async (
  company: Company,
  plan?: Plan | null,
  monthsAhead: number = MONTHS_AHEAD,
  existingTransaction?: any
): Promise<{ created: number; moved: number; cancelled: number }> => {
  const result = { created: 0, moved: 0, cancelled: 0 };
  if (!company || Number(company.id) === 1 || !companyAccessDate(company)) return result;

  const reconcile = async (transaction: any) => {
    const lockedCompany = await Company.findByPk(company.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!lockedCompany || !companyAccessDate(lockedCompany)) return result;
    company = lockedCompany;
    const resolvedPlan = plan && Number(plan.id) === Number(company.planId) ? plan : (company.planId ? await Plan.findByPk(company.planId, { transaction }) : null);
    if (!resolvedPlan || !resolvedPlan.name || !resolvedPlan.amount) return result;

    const value = planAmountToNumber(resolvedPlan.amount);
    if (!value) return result;

    const period = recurrencePeriodMonths(company.recurrence || resolvedPlan.recurrence);
    if (!period) return result; // plano ilimitado: sem faturas
    // Mensal: fatura do mês e dos próximos (antecipação). Outros ciclos: só a
    // fatura do período atual.
    const horizon = period === 1 ? Math.max(1, monthsAhead) : 1;
    const anchor = moment(companyAccessDate(company)).startOf("day");
    if (!anchor.isValid()) return result;

    const targets = Array.from({ length: horizon }, (_, index) =>
      anchor.clone().add(index * period, "month")
    );

    const allInvoices = await Invoices.findAll({
      where: { companyId: company.id },
      order: [["dueDate", "ASC"]], transaction
    });
    const invoices = allInvoices.filter(inv => inv.status !== "cancelled");
    // A gateway may have accepted a charge before its response reaches us.
    // Do not move its amount/date or retire its references while issuance is pending.
    if (invoices.some(inv => inv.status === "open" && (inv.paymentMeta?.issuing || hasInvoiceCancellationClaim(inv)))) return result;
    const offer = company.saasIntroOffer;
    let introAvailable = Boolean(period === 1 && offer && !offer.invoiceId && Number(offer.planId) === Number(resolvedPlan.id) &&
      String(resolvedPlan.recurrence || "MENSAL").toUpperCase() === "MENSAL" && allInvoices.length === 0 &&
      Number.isFinite(Number(offer.amount)) && Number(offer.amount) > 0 && Number(offer.amount) < value);

    const anchorKey = monthKey(anchor);
    const existingKeys = new Set(allInvoices.filter(inv => inv.status !== "cancelled" || inv.paymentMeta?.adminCancellation)
      .map(inv => monthKey(inv.dueDate)));
    // Abertas com vencimento antes da âncora: a empresa já está paga até a
    // âncora (ex.: vencimento estendido pelo superadmin). Reaproveita nas
    // lacunas da escada; o que sobrar é cancelado.
    const stale = invoices.filter(
      inv => inv.status === "open" && monthKey(inv.dueDate) < anchorKey &&
        !inv.paymentExternalId && !inv.paymentLink && !inv.linkInvoice && !inv.stripe_id && !inv.txid &&
        !inv.paymentMeta?.pix && !inv.paymentMeta?.boleto
    );

    const timestamp = new Date();
    for (const target of targets) {
      const key = monthKey(target);
      if (existingKeys.has(key)) {
        const existing = invoices.find(inv => monthKey(inv.dueDate) === key && inv.status === "open");
        if (existing && moment(existing.dueDate).format("YYYY-MM-DD") !== target.format("YYYY-MM-DD") &&
          !existing.paymentExternalId && !existing.paymentLink && !existing.linkInvoice && !existing.stripe_id && !existing.txid &&
          !existing.paymentMeta?.pix && !existing.paymentMeta?.boleto) {
          await existing.update({ dueDate: target.format("YYYY-MM-DD"), paymentMeta: {
            ...(existing.paymentMeta || {}), movedFrom: existing.dueDate, movedAt: timestamp
          } } as any, { transaction });
          result.moved += 1;
        }
        continue;
      }

      const dueDate = target.format("YYYY-MM-DD");
      const reusable = stale.shift();
      const invoiceValue = introAvailable ? Number(offer.amount) : value;
      if (reusable) {
        await reusable.update({
          dueDate,
          detail: resolvedPlan.name,
          value: reusable.paymentMeta?.saasIntroOffer && Number(offer?.invoiceId) === Number(reusable.id) ? reusable.value : value,
          users: resolvedPlan.users,
          connections: resolvedPlan.connections,
          queues: resolvedPlan.queues,
          paymentLink: null,
          paymentExternalId: null,
          paymentProvider: null,
          linkInvoice: null,
          paymentMeta: { ...(reusable.paymentMeta || {}), movedFrom: reusable.dueDate, movedAt: timestamp }
        } as any, { transaction });
        result.moved += 1;
      } else {
        const createdInvoice = await Invoices.create({
          companyId: company.id,
          dueDate,
          detail: resolvedPlan.name,
          status: "open",
          value: invoiceValue,
          paymentMeta: introAvailable ? { saasIntroOffer: { ...offer } } : null,
          users: resolvedPlan.users,
          connections: resolvedPlan.connections,
          queues: resolvedPlan.queues
        } as any, { transaction });
        if (introAvailable) {
          await company.update({ saasIntroOffer: { ...offer, invoiceId: createdInvoice.id } }, { transaction });
          introAvailable = false;
        }
        result.created += 1;
      }
      existingKeys.add(key);
    }

    for (const leftover of stale) {
      await leftover.update({
        status: "cancelled",
        paymentMeta: { ...(leftover.paymentMeta || {}), cancelledAt: timestamp, reason: "dueDate_extended" }
      } as any, { transaction });
      result.cancelled += 1;
    }

    if (result.created || result.moved || result.cancelled) {
      logger.info(
        `[SaasBilling] escada de faturas empresa ${company.id}: +${result.created} criadas, ${result.moved} movidas, ${result.cancelled} canceladas`
      );
    }
    return result;
  };
  return existingTransaction ? reconcile(existingTransaction) : sequelize.transaction(reconcile);
};

export default ensureInvoiceLadder;
