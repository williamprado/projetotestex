import { randomUUID } from "crypto";
import sequelize from "../../database";
import Company from "../../models/Company";
import Invoices from "../../models/Invoices";
import Plan from "../../models/Plan";
import AppError from "../../errors/AppError";
import { hasInvoiceCancellationClaim } from "./CompanyBillingState";

const lockedContext = async (companyId: number, invoiceId: number, transaction: any) => {
  const company = await Company.findByPk(companyId, { transaction, lock: transaction.LOCK.UPDATE });
  const invoice = company && await Invoices.findOne({ where: { id: invoiceId, companyId }, transaction, lock: transaction.LOCK.UPDATE });
  if (!company || !invoice) throw new AppError("Fatura não encontrada nesta empresa.", 404);
  return { company, invoice };
};

export const claimInvoiceCharge = async (companyId: number, invoiceId: number, regenerate: boolean) =>
  sequelize.transaction(async transaction => {
    const { company, invoice } = await lockedContext(companyId, invoiceId, transaction);
    if (invoice.status !== "open") throw new AppError("Esta fatura não está aberta para cobrança.", 409);
    if (hasInvoiceCancellationClaim(invoice)) throw new AppError("Há um cancelamento pendente de conciliação. Confira o gateway antes de emitir outra cobrança.", 409);
    if (!Number.isFinite(Number(invoice.value)) || Number(invoice.value) <= 0) throw new AppError("Fatura sem valor válido.", 400);
    if (invoice.paymentMeta?.issuing) throw new AppError("Há uma emissão em andamento ou pendente de conciliação. Contate o suporte antes de tentar novamente.", 409);
    const plan = company.planId ? await Plan.findByPk(company.planId, { transaction }) : null;
    if (!regenerate && (invoice.paymentExternalId || invoice.paymentLink || invoice.linkInvoice || invoice.stripe_id || invoice.txid || invoice.paymentMeta?.pix || invoice.paymentMeta?.boleto))
      return { company, invoice, plan, token: null };
    const token = randomUUID();
    await invoice.update({ paymentMeta: { ...(invoice.paymentMeta || {}), issuing: { token, startedAt: new Date().toISOString(), state: "pending" } } }, { transaction });
    return { company, invoice, plan, token };
  });

// Never hold a database lock across a gateway request. Finalization rechecks the
// claim and merges metadata freshly read under the same Company→Invoice order.
export const settleInvoiceChargeClaim = async (companyId: number, invoiceId: number, token: string,
  values: any = {}, metadata: any = {}, uncertain = false) => sequelize.transaction(async transaction => {
  const { invoice } = await lockedContext(companyId, invoiceId, transaction);
  if (invoice.paymentMeta?.issuing?.token !== token) throw new AppError("Emissão alterada; concilie a fatura antes de continuar.", 409);
  await invoice.update({ ...values, paymentMeta: { ...(invoice.paymentMeta || {}), ...metadata,
    issuing: uncertain ? { ...invoice.paymentMeta.issuing, state: "uncertain" } : null } }, { transaction });
  return invoice;
});
