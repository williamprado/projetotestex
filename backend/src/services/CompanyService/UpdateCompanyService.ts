import AppError from "../../errors/AppError";
import Company from "../../models/Company";
import Setting from "../../models/Setting";
import User from "../../models/User";
import Invoices from "../../models/Invoices";
import Plan from "../../models/Plan";
import sequelize from "../../database";
import { ensureInvoiceLadder, planAmountToNumber } from "../SaasBillingService/EnsureInvoiceLadderService";
import { companyAccessDate, hasInvoiceCancellationClaim, normalizeCompanyBillingUpdate } from "../SaasBillingService/CompanyBillingState";
import { notifySubscriptionChanged } from "../SaasBillingService/SubscriptionStateEvents";

interface CompanyData {
  name: string;
  id?: number | string;
  phone?: string;
  email?: string;
  status?: boolean;
  planId?: number;
  campaignsEnabled?: boolean;
  dueDate?: string;
  recurrence?: string;
  document?: string;
  paymentMethod?: string;
  password?: string;
  expiration_date?: string;
  billing_cycle?: string;
  billingChangedBy?: number;
}

const UpdateCompanyService = async (
  companyData: CompanyData
): Promise<Company> => {

  let subscriptionChanged = false;
  const updated = await sequelize.transaction(async transaction => {
    const company = await Company.findByPk(companyData.id, { transaction, lock: transaction.LOCK.UPDATE });
    const {
      name,
      phone,
      email,
      status,
      planId,
      campaignsEnabled,
      dueDate,
      recurrence,
      document,
      paymentMethod,
      password,
      expiration_date,
      billing_cycle
    } = companyData;

    if (!company) {
      throw new AppError("ERR_NO_COMPANY_FOUND", 404);
    }

    const planChanged = planId !== undefined && Number(planId) !== Number(company.planId);
    const statusChanged = typeof status === "boolean" && status !== company.status;
    const billingPatch = normalizeCompanyBillingUpdate(company, companyData);
    const oldAccessDate = companyAccessDate(company);
    const billingChanged = (billingPatch.dueDate || null) !== companyAccessDate({ dueDate: company.dueDate }) ||
      (billingPatch.expiration_date || null) !== companyAccessDate({ expiration_date: company.expiration_date }) ||
      (billingPatch.recurrence !== undefined && billingPatch.recurrence !== company.recurrence) ||
      (billingPatch.billing_cycle !== undefined && billingPatch.billing_cycle !== company.billing_cycle);
    const effectiveEmail = email === undefined ? company.email : email;

    // A billing-only edit must work even on a legacy company without an owner
    // email; do not query/update unrelated credentials with undefined values.
    let user: User | null = null;
    if (email !== undefined || password) {
      const existUser = effectiveEmail ? await User.findOne({ where: { email: effectiveEmail }, transaction }) : null;
      if (existUser && existUser.companyId !== company.id) throw new AppError("Usuário já existe com esse e-mail!", 404);
      user = await User.findOne({ where: { companyId: company.id,
        ...(company.email ? { email: company.email } : { profile: "admin" }) }, transaction });
      if (!user) throw new AppError("ERR_NO_USER_FOUND", 404);
    }
  
    // A repeated plan ID on an ordinary edit is not a commercial plan change.
    if (planChanged) {
      const plan = await Plan.findByPk(planId, { transaction });
      if (!plan) throw new AppError("ERR_NO_PLAN_FOUND", 404);
      const openInvoices = await Invoices.findAll({
        where: { status: "open", companyId: company.id }, order: [["dueDate", "ASC"]], transaction
      });
      if (openInvoices.some(invoice => invoice.paymentExternalId || invoice.paymentLink || invoice.linkInvoice || invoice.stripe_id || invoice.txid || invoice.paymentMeta?.pix || invoice.paymentMeta?.boleto || invoice.paymentMeta?.issuing || hasInvoiceCancellationClaim(invoice)))
        throw new AppError("Cancele a cobran\u00e7a j\u00e1 emitida antes de alterar o plano da empresa.", 409);
      for (const invoice of openInvoices.slice(1)) await invoice.update({ status: "cancelled" }, { transaction });
      const openInvoice = openInvoices[0];
      if (openInvoice) await openInvoice.update({
        value: planAmountToNumber(plan.amount), detail: plan.name, users: plan.users,
        connections: plan.connections, queues: plan.queues,
        ...(billingPatch.dueDate ? { dueDate: billingPatch.dueDate } : {}),
        paymentLink: null, paymentExternalId: null, paymentProvider: null, linkInvoice: null,
        paymentMeta: { previousPlanId: company.planId, planChangedAt: new Date() }
      } as any, { transaction });
    }

    if (user && (email !== undefined || password)) await user.update({
      ...(email === undefined ? {} : { email }), ...(password ? { password } : {})
    }, { transaction });


    await company.update({
      ...(planChanged ? { saasIntroOffer: null } : {}),
      name,
      phone,
      email,
      status,
      planId,
      ...billingPatch,
      document,
      paymentMethod,
    }, { transaction });

    if (billingChanged || planChanged || statusChanged) {
      subscriptionChanged = true;
      const [audit] = await Setting.findOrCreate({
        where: { companyId: company.id, key: "saasBillingAccessAudit" }, transaction,
        defaults: { companyId: company.id, key: "saasBillingAccessAudit", value: "[]" }
      });
      let history: any[] = [];
      try { const previous = JSON.parse(audit.value || "[]"); if (Array.isArray(previous)) history = previous; } catch (_err) { /* legacy malformed audit */ }
      await audit.update({ value: JSON.stringify([...history.slice(-49), {
        at: new Date().toISOString(), actorUserId: companyData.billingChangedBy || null,
        previousAccessDate: oldAccessDate, accessDate: companyAccessDate(company),
        planId: company.planId, status: company.status, reason: "administrative_access_adjustment", paymentConfirmed: false
      }]) }, { transaction });
      if (billingChanged || planChanged || status === true) await ensureInvoiceLadder(company, null, undefined, transaction);
    }

    if (companyData.campaignsEnabled !== undefined) {
      const [setting, created] = await Setting.findOrCreate({
        where: {
          companyId: company.id,
          key: "campaignsEnabled"
        },
        transaction,
        defaults: {
          companyId: company.id,
          key: "campaignsEnabled",
          value: `${campaignsEnabled}`
        }
      });
      if (!created) {
        await setting.update({ value: `${campaignsEnabled}` }, { transaction });
      }
    }

    return company;
  });
  if (subscriptionChanged) notifySubscriptionChanged(Number(updated.id), "company_updated");
  return updated;
};

export default UpdateCompanyService;
