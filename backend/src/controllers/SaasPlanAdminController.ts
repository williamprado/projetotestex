import { Request, Response } from "express";
import { Op, literal } from "sequelize";
import moment from "moment";
import { createHash, randomUUID } from "crypto";
import sequelize from "../database";
import User from "../models/User";
import Company from "../models/Company";
import Plan from "../models/Plan";
import Invoices from "../models/Invoices";
import Whatsapp from "../models/Whatsapp";
import SaasChargeDispatch from "../models/SaasChargeDispatch";
import AppError from "../errors/AppError";
import { cancellationSupported, asaasCancellationIds, requireReason, requireRequestKey, safePaymentLink, invoiceMessage } from "../services/SaasBillingService/SaasAdminPolicy";
import { cancelAsaasInvoicePayment, cancelAsaasInvoiceLink } from "../services/SaasBillingService/CancelAsaasInvoicePayment";
import { loadGatewayCredentials } from "../services/SaasBillingService/SaasGatewayService";
import { confirmSaasInvoicePaid } from "../services/PaymentGatewayService/confirmSaasInvoicePaid";
import { GetSmtpSettingByCompany } from "../helpers/GetSmtpSettingByCompany";
import { createTransporterFromConfig } from "../services/SmtpServices/smtpService";
import { companyAccessDate } from "../services/SaasBillingService/CompanyBillingState";
import { normalizePhoneNumber } from "../helpers/normalizeContactNumber";
import { notifySubscriptionChanged } from "../services/SaasBillingService/SubscriptionStateEvents";

// Panel authority comes from the database. The existing global COMPANY_TOKEN
// integration has a separate server-verified principal, never a human identity.
// Sender channels remain scoped to the panel operator's company.
type BillingActor = { id: number | null; companyId: number; super: true; source: "user" | "company_api" };
export const requireSaasSuper = async (req: Request): Promise<BillingActor> => {
  if ((req as any).companyApiAuthenticated === true) return { id: null, companyId: 1, super: true, source: "company_api" };
  if (!req.user?.id || !req.user?.companyId) throw new AppError("Acesso restrito ao superadmin.", 403);
  const user = await User.findOne({ where: { id: req.user.id, companyId: req.user.companyId } });
  if (user?.super !== true) throw new AppError("Acesso restrito ao superadmin.", 403);
  return { id: user.id, companyId: user.companyId, super: true, source: "user" };
};
const positiveId = (value: any) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new AppError("Identificador inválido.", 400);
  return id;
};
const pagination = (req: Request) => {
  const page = Math.max(1, Math.min(100000, parseInt(String(req.query.pageNumber || "1"), 10) || 1));
  return { limit: 25, offset: (page - 1) * 25 };
};
const companySearch = (search: any) => {
  const text = String(search || "").trim().slice(0, 100);
  return text ? { [Op.or]: [{ name: { [Op.iLike]: `%${text}%` } }, { email: { [Op.iLike]: `%${text}%` } }] } : {};
};
const serializeInvoice = (invoice: any) => ({
  id: invoice.id, companyId: invoice.companyId, company: invoice.company ? { id: invoice.company.id, name: invoice.company.name, email: invoice.company.email } : undefined,
  dueDate: invoice.dueDate, detail: invoice.detail, status: invoice.status, value: invoice.value,
  paidAt: invoice.paidAt, paymentProvider: invoice.paymentProvider,
  paymentLink: safePaymentLink(invoice.paymentLink || invoice.linkInvoice),
  canCancel: Boolean(cancellationSupported(invoice)),
  cancellationSupported: cancellationSupported(invoice),
  cancellationState: invoice.paymentMeta?.adminCancellationClaim?.state || null,
  adminActions: [...(invoice.paymentMeta?.adminActions || []), ...(invoice.paymentMeta?.payment?.provider === "manual" ? [{ action: "settle", ...invoice.paymentMeta.payment, at: invoice.paidAt }] : [])],
  reminders: (invoice.paymentMeta?.adminReminders || []).map((item: any) => ({ requestKey: item.requestKey, channel: item.channel, state: item.state, at: item.at, actorUserId: item.actorUserId }))
});

export const companies = async (req: Request, res: Response) => {
  await requireSaasSuper(req);
  const paging = pagination(req);
  const where: any = { ...companySearch(req.query.searchParam) };
  if (req.query.planId) where.planId = positiveId(req.query.planId);
  const { rows, count } = await Company.findAndCountAll({ where, ...paging, order: [["id", "DESC"]],
    attributes: ["id", "name", "email", "phone", "status", "dueDate", "expiration_date", "billing_cycle", "recurrence", "lastLogin", "planId"],
    include: [{ model: Plan, attributes: ["id", "name", "amount", "recurrence"] }] });
  const ids = rows.map(row => row.id);
  // SQL aggregation bounds application memory to the current 25 companies,
  // rather than loading their entire invoice history into the Node process.
  const today = moment().format("YYYY-MM-DD");
  const summariesRows: any[] = ids.length ? await Invoices.findAll({ where: { companyId: { [Op.in]: ids } }, raw: true, group: ["companyId"], attributes: ["companyId",
    [literal("SUM(CASE WHEN \"status\" = 'open' THEN 1 ELSE 0 END)"), "open"],
    [literal("SUM(CASE WHEN \"status\" = 'paid' THEN 1 ELSE 0 END)"), "paid"],
    [literal(`SUM(CASE WHEN "status" = 'open' AND CAST("dueDate" AS TEXT) < '${today}' THEN 1 ELSE 0 END)`), "overdue"],
    [literal("SUM(CASE WHEN \"status\" = 'open' THEN \"value\" ELSE 0 END)"), "totalOpen"]
  ] }) as any : [];
  const users = ids.length ? await User.findAll({ where: { companyId: { [Op.in]: ids }, profile: "admin" }, attributes: ["id", "companyId", "name", "email", "profile"], order: [["id", "ASC"]], limit: 1000 }) : [];
  const summaries: Record<number, any> = {};
  for (const row of summariesRows) summaries[row.companyId] = { open: Number(row.open) || 0, paid: Number(row.paid) || 0, overdue: Number(row.overdue) || 0, totalOpen: Number(row.totalOpen) || 0 };
  return res.json({ records: rows.map(company => {
    const dueDate = companyAccessDate(company), summary = summaries[company.id] || { open: 0, overdue: 0, paid: 0, totalOpen: 0 };
    const accessActive = company.status === true && (company.billing_cycle === "unlimited" || Boolean(dueDate && dueDate >= today));
    return { ...company.toJSON(), dueDate, accessStatus: accessActive ? "active" : "inactive", billingReason: accessActive && summary.overdue ? "Acesso vigente; há faturas pendentes de conciliação." : null, users: users.filter(user => user.companyId === company.id).slice(0, 5), invoiceSummary: summary };
  }), count, hasMore: paging.offset + rows.length < count });
};

export const invoices = async (req: Request, res: Response) => {
  await requireSaasSuper(req);
  const paging = pagination(req), where: any = {};
  if (req.query.companyId) where.companyId = positiveId(req.query.companyId);
  const status = String(req.query.status || "");
  if (status === "overdue") { where.status = "open"; where.dueDate = { [Op.lt]: moment().format("YYYY-MM-DD") }; }
  else if (["open", "paid", "cancelled"].includes(status)) where.status = status;
  else if (status && status !== "all") throw new AppError("Status inválido.", 400);
  const companyWhere: any = companySearch(req.query.searchParam);
  if (req.query.planId) companyWhere.planId = positiveId(req.query.planId);
  const { rows, count } = await Invoices.findAndCountAll({ where, ...paging, order: [["id", "DESC"]], include: [{ model: Company, attributes: ["id", "name", "email"], where: companyWhere, required: true }] });
  return res.json({ records: rows.map(serializeInvoice), count, hasMore: paging.offset + rows.length < count });
};

const invoiceContext = async (id: number) => {
  const invoice = await Invoices.findByPk(id);
  const company = invoice && await Company.findByPk(invoice.companyId);
  if (!invoice || !company) throw new AppError("Fatura não encontrada.", 404);
  return { invoice, company };
};
const lockInvoice = async (id: number, transaction: any) => {
  const context = await invoiceContext(id);
  const company = await Company.findByPk(context.company.id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!company) throw new AppError("Empresa não encontrada.", 404);
  const invoice = await Invoices.findOne({ where: { id, companyId: company.id }, transaction, lock: transaction.LOCK.UPDATE });
  if (!invoice) throw new AppError("Fatura não encontrada.", 404);
  return { company, invoice };
};

export const settle = async (req: Request, res: Response) => {
  const actor = await requireSaasSuper(req), id = positiveId(req.params.id);
  const reason = requireReason(req.body.reason), requestKey = requireRequestKey(req.body.requestKey);
  const { invoice } = await invoiceContext(id);
  if (invoice.status !== "open" && invoice.status !== "paid") throw new AppError("A fatura não está disponível para baixa.", 409);
  if (invoice.paymentMeta?.issuing) throw new AppError("Concilie a emissão em andamento antes de dar baixa.", 409);
  await confirmSaasInvoicePaid(id, { provider: "manual", actorUserId: actor.id, source: actor.source, reason, requestKey });
  const current = await Invoices.findByPk(id);
  if (!current || current.status !== "paid") throw new AppError("Fatura alterada durante a baixa. Atualize a listagem e confira a situação.", 409);
  return res.json({ invoice: serializeInvoice(current), status: current.status });
};

export const cancel = async (req: Request, res: Response) => {
  const actor = await requireSaasSuper(req), id = positiveId(req.params.id);
  const reason = requireReason(req.body.reason), requestKey = requireRequestKey(req.body.requestKey);
  const initial = await invoiceContext(id);
  const credentials = cancellationSupported(initial.invoice) === "asaas" ? await loadGatewayCredentials() : null;
  if (cancellationSupported(initial.invoice) === "asaas" && !credentials?.asaasToken) throw new AppError("Configure as credenciais Asaas antes de conciliar o cancelamento.", 400);
  const claim = await sequelize.transaction(async transaction => {
    const { invoice: locked } = await lockInvoice(id, transaction);
    if (locked.status === "cancelled") return { invoice: locked, remote: false as const };
    if (locked.status !== "open") throw new AppError("Somente faturas abertas podem ser canceladas.", 409);
    if (locked.paymentMeta?.issuing || (locked.paymentMeta?.adminReminders || []).some((row: any) => ["pending", "uncertain"].includes(row.state))) throw new AppError("Há emissão ou envio pendente. Concilie antes de cancelar.", 409);
    const supported = cancellationSupported(locked);
    if (!supported) throw new AppError("Este tipo de cobrança precisa de cancelamento e conciliação no gateway. Cancelamento integrado disponível para cobranças e links Asaas com referências rastreáveis.", 409);
    if (supported === "asaas") {
      if (!credentials?.asaasToken) throw new AppError("A cobrança mudou. Atualize antes de cancelar.", 409);
      const previous = locked.paymentMeta?.adminCancellationClaim;
      const reconcileOnly = Boolean(previous && ["pending", "uncertain"].includes(previous.state));
      const remoteClaim = reconcileOnly ? previous : { state: "pending", token: randomUUID(), requestKey, actorUserId: actor.id, source: actor.source, reason, at: new Date().toISOString(), externalId: locked.paymentExternalId, provider: "asaas" };
      if (remoteClaim.externalId !== locked.paymentExternalId) throw new AppError("Referência alterada; concilie a cobrança antes de continuar.", 409);
      await locked.update({ paymentMeta: { ...(locked.paymentMeta || {}), adminCancellationClaim: remoteClaim } }, { transaction });
      return { invoice: locked, remote: true as const, token: remoteClaim.token, reconcileOnly, remoteClaim, ids: asaasCancellationIds(locked) };
    }
    const actions = [...(locked.paymentMeta?.adminActions || []), { action: "cancel", actorUserId: actor.id, source: actor.source, reason, requestKey, at: new Date().toISOString() }].slice(-100);
    await locked.update({ status: "cancelled", paymentMeta: { ...(locked.paymentMeta || {}), adminActions: actions, adminCancellation: { actorUserId: actor.id, source: actor.source, reason, requestKey, at: new Date().toISOString() } } }, { transaction });
    return { invoice: locked, remote: false as const };
  });
  if (claim.remote === false) {
    if (claim.invoice.status === "cancelled") notifySubscriptionChanged(Number(claim.invoice.companyId), "invoice_cancelled");
    return res.json({ invoice: serializeInvoice(claim.invoice), status: claim.invoice.status });
  }
  const deadline = Date.now() + 25000; // shared across checkout/history/payment scans
  let outcome: { state: string; providerStatus?: string } = { state: "cancelled" };
  for (const externalId of claim.ids) {
    outcome = externalId.startsWith("pay_")
      ? await cancelAsaasInvoicePayment(credentials.asaasToken, externalId, id, claim.reconcileOnly, undefined, deadline)
      : await cancelAsaasInvoiceLink(credentials.asaasToken, externalId, id, claim.reconcileOnly, deadline);
    if (outcome.state !== "cancelled") break;
  }
  const invoice = await sequelize.transaction(async transaction => {
    const { invoice: locked } = await lockInvoice(id, transaction);
    if (locked.status === "paid") return locked; // real payment wins a cancellation race
    if (locked.status === "cancelled" && locked.paymentMeta?.adminCancellation) return locked;
    const activeClaim = locked.paymentMeta?.adminCancellationClaim;
    if (activeClaim?.token !== claim.token) throw new AppError("Cancelamento alterado. Confira a situação atual.", 409);
    if (outcome.state === "cancelled") {
      const audit = { ...claim.remoteClaim, action: "cancel", state: "confirmed", confirmedAt: new Date().toISOString() };
      await locked.update({ status: "cancelled", paymentMeta: { ...(locked.paymentMeta || {}), adminCancellationClaim: null, adminCancellation: audit, adminActions: [...(locked.paymentMeta?.adminActions || []), audit].slice(-100) } }, { transaction });
    } else {
      await locked.update({ paymentMeta: { ...(locked.paymentMeta || {}), adminCancellationClaim: { ...activeClaim, state: outcome.state === "blocked" ? "blocked" : "uncertain", providerStatus: outcome.providerStatus || null, checkedAt: new Date().toISOString() } } }, { transaction });
    }
    return locked;
  });
  if (invoice.status === "cancelled") {
    notifySubscriptionChanged(Number(invoice.companyId), "invoice_cancelled");
    return res.json({ invoice: serializeInvoice(invoice), status: "cancelled", cancellationState: "confirmed" });
  }
  if (invoice.status === "paid") throw new AppError("Pagamento confirmado durante o cancelamento. A fatura permanece paga.", 409);
  if (outcome.state === "blocked") throw new AppError("O Asaas não confirmou uma cobrança pendente e compatível para cancelar. Confira pagamento/referência e concilie no gateway.", 409);
  return res.json({ invoice: serializeInvoice(invoice), status: outcome.state === "uncertain" ? "uncertain" : invoice.status, cancellationState: outcome.state === "uncertain" ? "uncertain" : "confirmed" });
};

export const notificationChannels = async (req: Request, res: Response) => {
  const actor = await requireSaasSuper(req);
  const whatsapps = await Whatsapp.findAll({ where: { companyId: actor.companyId, [Op.or]: [{ channel: "whatsapp" }, { channel: null }, { channel: "" }], status: "CONNECTED" }, attributes: ["id", "name"] });
  return res.json({ whatsapps, emailConfigured: Boolean(await GetSmtpSettingByCompany(actor.companyId)) });
};

const deliveryContext = async (req: Request, invoice: Invoices, company: Company, senderCompanyId: number) => {
  if (invoice.status !== "open") throw new AppError("Somente faturas abertas podem ser cobradas.", 409);
  if (["pending", "uncertain", "blocked"].includes(invoice.paymentMeta?.adminCancellationClaim?.state)) throw new AppError("Concilie o cancelamento antes de enviar cobrança.", 409);
  const channel = String(req.body.channel || "");
  if (channel === "email") {
    const recipient = String(company.email || "").trim();
    if (!/^[^\s@<>,;:"()\\]+@[^\s@<>,;:"()\\]+\.[^\s@<>,;:"()\\]+$/.test(recipient)) throw new AppError("Empresa sem e-mail válido.", 400);
    const smtp = await GetSmtpSettingByCompany(senderCompanyId);
    if (!smtp) throw new AppError("Configure o SMTP da empresa remetente.", 400);
    return { channel, recipient, smtp, whatsapp: null };
  }
  if (channel !== "whatsapp") throw new AppError("Escolha WhatsApp ou e-mail.", 400);
  const whatsapp = await Whatsapp.findOne({ where: { id: positiveId(req.body.whatsappId), companyId: senderCompanyId, [Op.or]: [{ channel: "whatsapp" }, { channel: null }, { channel: "" }], status: "CONNECTED" } });
  if (!whatsapp) throw new AppError("Conexão indisponível nesta empresa.", 400);
  const digits = String(company.phone || "").replace(/\D/g, "");
  const recipient = normalizePhoneNumber([10, 11].includes(digits.length) ? `55${digits}` : digits);
  if (!recipient) throw new AppError("Empresa sem telefone brasileiro válido com DDD.", 400);
  return { channel, recipient, smtp: null, whatsapp };
};
export const preview = async (req: Request, res: Response) => {
  const actor = await requireSaasSuper(req);
  const { invoice, company } = await invoiceContext(positiveId(req.params.id));
  const delivery = await deliveryContext(req, invoice, company, actor.companyId);
  const paymentLink = safePaymentLink(invoice.paymentLink || invoice.linkInvoice);
  return res.json({ message: invoiceMessage(company, invoice, paymentLink), recipient: delivery.recipient, subject: `Fatura #${invoice.id} — Assinatura`, paymentLink });
};

export const send = async (req: Request, res: Response) => {
  const actor = await requireSaasSuper(req), id = positiveId(req.params.id), requestKey = requireRequestKey(req.body.requestKey);
  const context = await invoiceContext(id);
  const delivery = await deliveryContext(req, context.invoice, context.company, actor.companyId);
  const digest = createHash("sha256").update(JSON.stringify([delivery.channel, delivery.recipient, delivery.whatsapp?.id || null])).digest("hex");
  const claimed = await sequelize.transaction(async transaction => {
    const { invoice } = await lockInvoice(id, transaction);
    let reminders = invoice.paymentMeta?.adminReminders || [];
    const previous = reminders.find((row: any) => row.requestKey === requestKey);
    if (previous) {
      if (previous.digest !== digest) throw new AppError("Operação já utilizada com outro destino.", 409);
      if (previous.state !== "failed") return previous.state;
      reminders = reminders.filter((row: any) => row.requestKey !== requestKey);
    }
    if (invoice.status !== "open") throw new AppError("Fatura não está aberta.", 409);
    if (["pending", "uncertain", "blocked"].includes(invoice.paymentMeta?.adminCancellationClaim?.state)) throw new AppError("Há cancelamento em conciliação.", 409);
    // Independent keys cannot concurrently bypass the send gate. No automatic
    // retry after uncertain delivery: operator must reconcile outside this UI.
    if (reminders.some((row: any) => ["pending", "uncertain"].includes(row.state))) throw new AppError("Há envio pendente de conciliação. Confira a entrega antes de nova cobrança.", 409);
    if (reminders.some((row: any) => Date.now() - new Date(row.at).getTime() < 60000)) throw new AppError("Aguarde um minuto antes de enviar outra cobrança.", 429);
    await invoice.update({ paymentMeta: { ...(invoice.paymentMeta || {}), adminReminders: [...reminders, { requestKey, digest, state: "pending", channel: delivery.channel, actorUserId: actor.id, source: actor.source, at: new Date().toISOString() }].slice(-100) } }, { transaction });
    return null;
  });
  if (claimed) return res.json({ status: claimed === "pending" ? "uncertain" : claimed, requestKey });
  let state = "uncertain", deliveryStarted = false, failure: any, dispatch: SaasChargeDispatch;
  try {
    dispatch = await SaasChargeDispatch.create({ companyId: context.company.id, invoiceId: id, userId: actor.id, channel: delivery.channel, target: delivery.recipient, status: "queued", message: invoiceMessage(context.company, context.invoice, safePaymentLink(context.invoice.paymentLink || context.invoice.linkInvoice)) });
    const { createInvoiceCharge } = await import("../services/SaasBillingService/CreateInvoiceChargeService");
    const plan = context.company.planId ? await Plan.findByPk(context.company.planId) : null;
    const charge = await createInvoiceCharge({ ...context, plan });
    const paymentLink = safePaymentLink(charge.paymentLink);
    if (!paymentLink) throw new AppError("Cobrança sem link HTTPS; gere ou concilie uma cobrança com link antes do envio.", 409);
    await context.invoice.reload();
    if (context.invoice.status !== "open") throw new AppError("A fatura foi alterada antes do envio. Confira a situação atual.", 409);
    const message = invoiceMessage(context.company, context.invoice, paymentLink);
    await dispatch.update({ message });
    if (delivery.channel === "email") {
      const transporter = createTransporterFromConfig(delivery.smtp);
      deliveryStarted = true;
      const result = await transporter.sendMail({ from: { name: delivery.smtp.senderName, address: delivery.smtp.senderEmail || delivery.smtp.user }, to: delivery.recipient, subject: `Fatura #${id} — Assinatura`, text: message });
      if (!result.accepted?.length || result.rejected?.length) throw new AppError("Entrega de e-mail pendente de confirmação.", 502);
    } else {
      const CreateOrUpdateContactService = (await import("../services/ContactServices/CreateOrUpdateContactService")).default;
      const { executeScheduledDispatchDelivery } = await import("../services/ScheduledDispatcherService/DispatchProcessorService");
      const contact = await CreateOrUpdateContactService({ name: context.company.name, number: delivery.recipient, isGroup: false, companyId: actor.companyId, whatsappId: delivery.whatsapp.id });
      deliveryStarted = true;
      await executeScheduledDispatchDelivery({ contact, whatsapp: delivery.whatsapp, companyId: actor.companyId, template: "{{{billingMessage}}}", variables: { billingMessage: message } });
    }
    state = "sent";
  } catch (error) {
    failure = error;
    state = deliveryStarted ? "uncertain" : "failed";
  } finally {
    if (dispatch) await dispatch.update({ status: state === "failed" ? "error" : state, error: failure ? (deliveryStarted ? "Entrega incerta; confira o provedor antes de reenviar." : "Falha antes da entrega; verifique a configuração e a cobrança.") : null });
    await sequelize.transaction(async transaction => {
      const { invoice } = await lockInvoice(id, transaction);
      const reminders = (invoice.paymentMeta?.adminReminders || []).map((row: any) => row.requestKey === requestKey ? { ...row, state, finishedAt: new Date().toISOString() } : row);
      await invoice.update({ paymentMeta: { ...(invoice.paymentMeta || {}), adminReminders: reminders } }, { transaction });
    });
  }
  if (failure && state === "failed") throw failure;
  return res.json({ status: state, requestKey });
};
