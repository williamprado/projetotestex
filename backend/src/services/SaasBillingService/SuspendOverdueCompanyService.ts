import moment from "moment";
import { Op } from "sequelize";
import sequelize from "../../database";
import Company from "../../models/Company";
import Invoices from "../../models/Invoices";
import Setting from "../../models/Setting";
import { companyAccessDate, hasInvoiceCancellationClaim } from "./CompanyBillingState";
import { notifySubscriptionChanged } from "./SubscriptionStateEvents";

// The three-day grace period applies to an actual unpaid invoice as well as
// the access date. Future invoices, paid/cancelled debt and uncertain remote
// cancellations must never be treated as evidence of non-payment.
export const isSuspensionDebt = (company: any, invoice: any, today: string): boolean => {
  const cutoff = moment(today, "YYYY-MM-DD", true).subtract(3, "days");
  if (!cutoff.isValid() || company?.status !== true || Number(company.id) === 1) return false;
  if (String(company.billing_cycle || "").toLowerCase() === "unlimited" ||
    ["ILIMITADO", "UNLIMITED"].includes(String(company.recurrence || "").toUpperCase())) return false;
  const accessDate = companyAccessDate(company);
  if (!accessDate || moment(accessDate).isAfter(cutoff, "day")) return false;
  const dueDate = moment(String(invoice?.dueDate || "").slice(0, 10), "YYYY-MM-DD", true);
  return Number(invoice?.companyId) === Number(company.id) && invoice?.status === "open" &&
    Number.isFinite(Number(invoice.value)) && Number(invoice.value) > 0 &&
    !hasInvoiceCancellationClaim(invoice) && dueDate.isValid() && !dueDate.isAfter(cutoff, "day");
};

export const suspendOverdueCompany = async (companyId: number) => {
  const today = moment().format("YYYY-MM-DD");
  const cutoff = moment(today).subtract(3, "days").format("YYYY-MM-DD");
  const suspended = await sequelize.transaction(async transaction => {
    // Same lock order as administrative changes, cancellations and payments.
    // Re-read under this lock: the cron's company batch may already be stale.
    const company = await Company.findByPk(companyId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!company || company.status !== true || !companyAccessDate(company) || companyAccessDate(company) > cutoff) return null;
    const invoices = await Invoices.findAll({
      where: { companyId, status: "open", dueDate: { [Op.lte]: cutoff }, value: { [Op.gt]: 0 } },
      attributes: ["id", "companyId", "status", "dueDate", "value", "paymentMeta"],
      order: [["dueDate", "ASC"]], transaction, lock: transaction.LOCK.UPDATE
    });
    const debt = invoices.find(invoice => isSuspensionDebt(company, invoice, today));
    if (!debt) return null;
    const accessDate = companyAccessDate(company);
    await company.update({ status: false }, { transaction });
    const [audit] = await Setting.findOrCreate({
      where: { companyId, key: "saasBillingAccessAudit" }, transaction,
      defaults: { companyId, key: "saasBillingAccessAudit", value: "[]" }
    });
    let history: any[] = [];
    try { const rows = JSON.parse(audit.value || "[]"); if (Array.isArray(rows)) history = rows; } catch (_err) { /* preserve bounded valid entries */ }
    await audit.update({ value: JSON.stringify([...history.slice(-49), {
      at: new Date().toISOString(), actorUserId: null, reason: "automatic_overdue_invoice",
      invoiceId: debt.id, invoiceDueDate: debt.dueDate, accessDate,
      previousStatus: true, status: false, paymentConfirmed: false
    }]) }, { transaction });
    return { companyId, accessDate, invoiceId: debt.id, billing_cycle: company.billing_cycle, recurrence: company.recurrence };
  });
  if (suspended) notifySubscriptionChanged(companyId, "company_suspended");
  return suspended;
};
