import { Request, Response } from "express";
import moment from "moment";
import { Op, fn, col } from "sequelize";
import AppError from "../errors/AppError";
import Company from "../models/Company";
import Invoices from "../models/Invoices";
import Plan from "../models/Plan";
import User from "../models/User";
import AiCreditPurchase from "../models/AiCreditPurchase";
import SaasChargeDispatch from "../models/SaasChargeDispatch";
import { SendMailWithSettings } from "../helpers/SendMailWithSettings";
import { getAppNameSetting } from "../services/SignupService/SendSignupConfirmationEmail";
import { PROVIDER_LABELS } from "../services/SaasBillingService/SaasGatewayService";
import { createInvoiceCharge } from "../services/SaasBillingService/CreateInvoiceChargeService";
import { planAmountToNumber, recurrencePeriodMonths } from "../services/SaasBillingService/EnsureInvoiceLadderService";
import { getFrontendUrl } from "../services/SaasBillingService/SaasGatewayService";
import logger from "../utils/logger";

// Gestão do ecossistema SaaS (superadmin): visão geral (MRR, recebido, a
// receber, inadimplência), empresas por situação de cobrança, histórico de
// faturas/pagamentos/disparos e disparo de cobrança por e-mail ou WhatsApp.

const ensureSuper = async (req: Request): Promise<User> => {
  const requestUser = await User.findByPk(req.user.id);
  if (!requestUser?.super) {
    throw new AppError("Acesso restrito ao superadmin.", 403);
  }
  return requestUser;
};

export type BillingStatus = "ok" | "due_soon" | "overdue" | "inactive" | "no_plan";

const DUE_SOON_DAYS = 7;

const daysTo = (date: any): number | null => {
  if (!date) return null;
  const m = moment(date).startOf("day");
  if (!m.isValid()) return null;
  return m.diff(moment().startOf("day"), "days");
};

const billingStatusOf = (company: any): BillingStatus => {
  if (company.status === false) return "inactive";
  if (!company.planId || !company.plan) return "no_plan";
  const days = daysTo(company.dueDate);
  if (days === null) return "no_plan";
  if (days < 0) return "overdue";
  if (days <= DUE_SOON_DAYS) return "due_soon";
  return "ok";
};

// Valor mensal normalizado do plano (MRR): trimestral/3, semestral/6, anual/12.
const monthlyValueOf = (plan: any, companyRecurrence?: string): number => {
  if (!plan) return 0;
  const amount = planAmountToNumber(plan.amount);
  const period = recurrencePeriodMonths(plan.recurrence || companyRecurrence);
  if (!period) return 0;
  return Math.round((amount / period) * 100) / 100;
};

const formatBRL = (value: number) =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const overview = async (req: Request, res: Response): Promise<Response> => {
  await ensureSuper(req);
  const monthStart = moment().startOf("month").toDate();
  const since30 = moment().subtract(30, "days").toDate();
  const today = moment().startOf("day").toDate();

  const companies: any[] = await Company.findAll({
    where: { id: { [Op.ne]: 1 } },
    attributes: ["id", "name", "status", "dueDate", "planId", "recurrence", "createdAt", "updatedAt"],
    include: [{ model: Plan, as: "plan", attributes: ["id", "name", "amount", "recurrence"] }]
  });

  const byStatus: Record<BillingStatus, number> = { ok: 0, due_soon: 0, overdue: 0, inactive: 0, no_plan: 0 };
  let mrr = 0;
  let mrrAtRisk = 0;
  companies.forEach(company => {
    const status = billingStatusOf(company);
    byStatus[status] += 1;
    const monthly = monthlyValueOf(company.plan, company.recurrence);
    if (status === "ok" || status === "due_soon" || status === "overdue") mrr += monthly;
    if (status === "overdue") mrrAtRisk += monthly;
  });

  const [paidMonth, paidMonthRows, openRows, overdueRows, creditsMonth, newCompanies30, churned30]: any[] = await Promise.all([
    Invoices.sum("value", { where: { status: "paid", paidAt: { [Op.gte]: monthStart } } }),
    Invoices.count({ where: { status: "paid", paidAt: { [Op.gte]: monthStart } } }),
    Invoices.findAll({
      where: { status: "open", companyId: { [Op.ne]: 1 }, dueDate: { [Op.gte]: today } },
      attributes: [[fn("SUM", col("value")), "total"], [fn("COUNT", col("id")), "count"]],
      raw: true
    }),
    Invoices.findAll({
      where: { status: "open", companyId: { [Op.ne]: 1 }, dueDate: { [Op.lt]: today } },
      attributes: [[fn("SUM", col("value")), "total"], [fn("COUNT", col("id")), "count"]],
      raw: true
    }),
    AiCreditPurchase.sum("value", { where: { status: "paid", paidAt: { [Op.gte]: monthStart } } }),
    Company.count({ where: { id: { [Op.ne]: 1 }, createdAt: { [Op.gte]: since30 } } }),
    Company.count({ where: { id: { [Op.ne]: 1 }, status: false, updatedAt: { [Op.gte]: since30 } } })
  ]);

  // Recebido por mês (últimos 6 meses) para a tendência.
  const sixMonthsAgo = moment().subtract(5, "months").startOf("month").toDate();
  const paidByMonthRows: any[] = await Invoices.findAll({
    where: { status: "paid", paidAt: { [Op.gte]: sixMonthsAgo } },
    attributes: [
      [fn("to_char", col("paidAt"), "YYYY-MM"), "month"],
      [fn("SUM", col("value")), "total"],
      [fn("COUNT", col("id")), "count"]
    ],
    group: [fn("to_char", col("paidAt"), "YYYY-MM")],
    order: [[fn("to_char", col("paidAt"), "YYYY-MM"), "ASC"]],
    raw: true
  });

  const active = byStatus.ok + byStatus.due_soon + byStatus.overdue;
  const total = companies.length;

  return res.json({
    companies: { total, active, ...byStatus },
    mrr: Math.round(mrr * 100) / 100,
    mrrAtRisk: Math.round(mrrAtRisk * 100) / 100,
    arpu: active ? Math.round((mrr / active) * 100) / 100 : 0,
    receivedMonth: Number(paidMonth || 0),
    receivedMonthCount: Number(paidMonthRows || 0),
    creditsRevenueMonth: Number(creditsMonth || 0),
    openTotal: Number(openRows?.[0]?.total || 0),
    openCount: Number(openRows?.[0]?.count || 0),
    overdueTotal: Number(overdueRows?.[0]?.total || 0),
    overdueCount: Number(overdueRows?.[0]?.count || 0),
    newCompanies30d: Number(newCompanies30 || 0),
    churned30d: Number(churned30 || 0),
    paidByMonth: paidByMonthRows.map(row => ({
      month: row.month,
      total: Number(row.total || 0),
      count: Number(row.count || 0)
    }))
  });
};

export const companies = async (req: Request, res: Response): Promise<Response> => {
  await ensureSuper(req);
  const { search = "", billing = "all", planId = "" } = req.query as Record<string, string>;
  const term = String(search || "").trim();

  const where: any = { id: { [Op.ne]: 1 } };
  if (term) {
    where[Op.or] = [
      { name: { [Op.iLike]: `%${term}%` } },
      { email: { [Op.iLike]: `%${term}%` } },
      { phone: { [Op.iLike]: `%${term}%` } },
      { document: { [Op.iLike]: `%${term}%` } }
    ];
  }
  if (planId) where.planId = Number(planId);

  const list: any[] = await Company.findAll({
    where,
    attributes: [
      "id", "name", "email", "phone", "document", "status", "dueDate", "planId",
      "recurrence", "createdAt", "lastLogin", "aiCreditsPurchased"
    ],
    include: [{ model: Plan, as: "plan", attributes: ["id", "name", "amount", "recurrence", "paymentProvider"] }],
    order: [["dueDate", "ASC"], ["name", "ASC"]]
  });

  const ids = list.map(c => c.id);
  const [openInvoices, lastPaid, dispatchCounts] = await Promise.all([
    Invoices.findAll({
      where: { companyId: { [Op.in]: ids }, status: "open" },
      attributes: ["id", "companyId", "dueDate", "value", "paymentLink", "paymentProvider"],
      order: [["dueDate", "ASC"]]
    }),
    Invoices.findAll({
      where: { companyId: { [Op.in]: ids }, status: "paid" },
      attributes: ["companyId", [fn("MAX", col("paidAt")), "lastPaidAt"], [fn("SUM", col("value")), "totalPaid"], [fn("COUNT", col("id")), "paidCount"]],
      group: ["companyId"],
      raw: true
    }),
    SaasChargeDispatch.findAll({
      where: { companyId: { [Op.in]: ids } },
      attributes: ["companyId", [fn("COUNT", col("id")), "count"], [fn("MAX", col("createdAt")), "lastAt"]],
      group: ["companyId"],
      raw: true
    })
  ]);

  const openByCompany = new Map<number, any[]>();
  openInvoices.forEach(inv => {
    const arr = openByCompany.get(inv.companyId) || [];
    arr.push(inv);
    openByCompany.set(inv.companyId, arr);
  });
  const paidMap = new Map<number, any>();
  (lastPaid as any[]).forEach(row => paidMap.set(Number(row.companyId), row));
  const dispatchMap = new Map<number, any>();
  (dispatchCounts as any[]).forEach(row => dispatchMap.set(Number(row.companyId), row));

  const payload = list
    .map(company => {
      const status = billingStatusOf(company);
      const open = openByCompany.get(company.id) || [];
      const overdue = open.filter(inv => moment(inv.dueDate).isBefore(moment(), "day"));
      const next = open.find(inv => !moment(inv.dueDate).isBefore(moment(), "day")) || open[0] || null;
      const paid = paidMap.get(company.id) || {};
      const disp = dispatchMap.get(company.id) || {};
      return {
        id: company.id,
        name: company.name,
        email: company.email,
        phone: company.phone,
        document: company.document,
        status: company.status,
        dueDate: company.dueDate,
        daysToDue: daysTo(company.dueDate),
        billingStatus: status,
        createdAt: company.createdAt,
        lastLogin: company.lastLogin,
        plan: company.plan
          ? {
              id: company.plan.id,
              name: company.plan.name,
              amount: planAmountToNumber(company.plan.amount),
              recurrence: company.plan.recurrence,
              paymentProvider: company.plan.paymentProvider || "auto"
            }
          : null,
        monthlyValue: monthlyValueOf(company.plan, company.recurrence),
        openCount: open.length,
        openTotal: open.reduce((sum, inv) => sum + Number(inv.value || 0), 0),
        overdueCount: overdue.length,
        overdueTotal: overdue.reduce((sum, inv) => sum + Number(inv.value || 0), 0),
        nextInvoice: next
          ? { id: next.id, dueDate: next.dueDate, value: Number(next.value || 0), hasPaymentLink: Boolean(next.paymentLink), provider: next.paymentProvider }
          : null,
        lastPaidAt: paid.lastPaidAt || null,
        totalPaid: Number(paid.totalPaid || 0),
        paidCount: Number(paid.paidCount || 0),
        dispatchCount: Number(disp.count || 0),
        lastDispatchAt: disp.lastAt || null,
        aiCreditsPurchased: Number(company.aiCreditsPurchased || 0)
      };
    })
    .filter(item => billing === "all" || item.billingStatus === billing);

  return res.json(payload);
};

export const companyBilling = async (req: Request, res: Response): Promise<Response> => {
  await ensureSuper(req);
  const companyId = Number(req.params.id);
  const company: any = await Company.findByPk(companyId, {
    include: [{ model: Plan, as: "plan", attributes: ["id", "name", "amount", "recurrence", "paymentProvider"] }]
  });
  if (!company) {
    throw new AppError("Empresa não encontrada.", 404);
  }

  const [invoices, dispatches, purchases] = await Promise.all([
    Invoices.findAll({ where: { companyId }, order: [["dueDate", "DESC"], ["id", "DESC"]], limit: 60 }),
    SaasChargeDispatch.findAll({
      where: { companyId },
      include: [{ model: User, as: "user", attributes: ["id", "name"] }],
      order: [["createdAt", "DESC"]],
      limit: 100
    }),
    AiCreditPurchase.findAll({ where: { companyId, status: "paid" }, order: [["paidAt", "DESC"]], limit: 50 })
  ]);

  return res.json({
    company: {
      id: company.id,
      name: company.name,
      email: company.email,
      phone: company.phone,
      document: company.document,
      status: company.status,
      dueDate: company.dueDate,
      daysToDue: daysTo(company.dueDate),
      billingStatus: billingStatusOf(company),
      createdAt: company.createdAt,
      lastLogin: company.lastLogin,
      plan: company.plan
    },
    invoices: invoices.map(inv => {
      const json: any = inv.toJSON();
      const pix = inv.paymentMeta?.pix || null;
      delete json.paymentMeta;
      return {
        ...json,
        value: Number(inv.value || 0),
        computedStatus: inv.status === "paid" ? "paid" : inv.status === "cancelled" ? "cancelled" : moment(inv.dueDate).isBefore(moment(), "day") ? "overdue" : "open",
        referenceMonth: moment(inv.dueDate).format("MM/YYYY"),
        paymentProviderLabel: inv.paymentProvider ? PROVIDER_LABELS[inv.paymentProvider as keyof typeof PROVIDER_LABELS] || inv.paymentProvider : null,
        hasPix: Boolean(pix),
        generatedAt: inv.paymentMeta?.generatedAt || null,
        payment: inv.paymentMeta?.payment || null,
        chargeHistory: inv.paymentMeta?.history || []
      };
    }),
    dispatches,
    creditPurchases: purchases
  });
};

const normalizePhone = (phone: string): string => {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  return digits.startsWith("55") ? digits : `55${digits}`;
};

const buildChargeMessage = ({
  appName,
  company,
  invoice,
  paymentLink,
  custom
}: {
  appName: string;
  company: any;
  invoice: Invoices;
  paymentLink: string | null;
  custom?: string;
}) => {
  const due = moment(invoice.dueDate).format("DD/MM/YYYY");
  const value = formatBRL(Number(invoice.value || 0));
  const days = daysTo(invoice.dueDate);
  const situation =
    days === null ? "" : days < 0 ? `Esta fatura está vencida há ${Math.abs(days)} dia(s).` : days === 0 ? "Esta fatura vence hoje." : `Vence em ${days} dia(s).`;
  const frontendUrl = getFrontendUrl();
  const lines = [
    `Olá, ${company.name}!`,
    "",
    custom ? custom : `Segue a fatura da sua assinatura do ${appName}.`,
    "",
    `Plano: ${invoice.detail || "Assinatura"}`,
    `Referência: ${moment(invoice.dueDate).format("MM/YYYY")}`,
    `Valor: ${value}`,
    `Vencimento: ${due}`,
    situation,
    "",
    paymentLink ? `Pague pelo link: ${paymentLink}` : `Acesse "Meu Plano" no sistema para pagar${frontendUrl ? `: ${frontendUrl}/financeiro` : "."}`,
    "",
    "Assim que o pagamento for confirmado, o plano é renovado automaticamente.",
    `Equipe ${appName}`
  ];
  return lines.filter(line => line !== undefined).join("\n");
};

// Dispara a cobrança de uma fatura: gera a cobrança no gateway do plano (se
// ainda não houver), envia e-mail pelo SMTP do superadmin e devolve o link
// do WhatsApp (wa.me) com a mensagem pronta. Tudo fica no histórico.
export const dispatchCharge = async (req: Request, res: Response): Promise<Response> => {
  const requestUser = await ensureSuper(req);
  const invoiceId = Number(req.params.id);
  const { channels = ["email"], message: customMessage = "", regenerate = false } = req.body || {};
  const wanted: string[] = Array.isArray(channels) ? channels : [String(channels)];

  const invoice = await Invoices.findByPk(invoiceId);
  if (!invoice) {
    throw new AppError("Fatura não encontrada.", 404);
  }
  if (invoice.status !== "open") {
    throw new AppError("Só é possível cobrar faturas em aberto.", 400);
  }
  const company: any = await Company.findByPk(invoice.companyId);
  if (!company) {
    throw new AppError("Empresa não encontrada.", 404);
  }
  const plan = company.planId ? await Plan.findByPk(company.planId) : null;

  let paymentLink: string | null = invoice.paymentLink || null;
  let chargeError: string | null = null;
  if (!paymentLink || regenerate) {
    try {
      const charge = await createInvoiceCharge({ invoice, company, plan, regenerate: Boolean(regenerate) });
      paymentLink = charge.paymentLink;
    } catch (err: any) {
      chargeError = err?.message || "Falha ao gerar a cobrança.";
      logger.warn(`[SaasAdmin] cobrança da fatura #${invoice.id} sem link: ${chargeError}`);
    }
  }

  const appName = await getAppNameSetting();
  const message = buildChargeMessage({ appName, company, invoice, paymentLink, custom: String(customMessage || "").trim() });
  const results: any[] = [];

  if (wanted.includes("email")) {
    const target = company.email;
    let status = "failed";
    let error: string | null = null;
    if (!target) {
      error = "Empresa sem e-mail cadastrado.";
    } else {
      const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111827;white-space:pre-line">${message
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/(https?:\/\/[^\s]+)/g, '<a href="$1">$1</a>')}</div>`;
      const ok = await SendMailWithSettings({
        to: target,
        subject: `${appName}: fatura ${moment(invoice.dueDate).format("MM/YYYY")} da sua assinatura (${formatBRL(Number(invoice.value || 0))})`,
        text: message,
        html
      });
      status = ok ? "sent" : "failed";
      if (!ok) error = "SMTP do superadmin não configurado ou falha no envio.";
    }
    const record = await SaasChargeDispatch.create({
      companyId: company.id,
      invoiceId: invoice.id,
      userId: requestUser.id,
      channel: "email",
      target,
      status,
      message,
      error
    } as any);
    results.push({ channel: "email", status, target, error, id: record.id });
  }

  let whatsappUrl: string | null = null;
  if (wanted.includes("whatsapp")) {
    const phone = normalizePhone(company.phone);
    const status = phone ? "link" : "failed";
    const error = phone ? null : "Empresa sem telefone cadastrado.";
    if (phone) {
      whatsappUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    }
    const record = await SaasChargeDispatch.create({
      companyId: company.id,
      invoiceId: invoice.id,
      userId: requestUser.id,
      channel: "whatsapp",
      target: phone || company.phone || null,
      status,
      message,
      error
    } as any);
    results.push({ channel: "whatsapp", status, target: phone, error, id: record.id });
  }

  await invoice.reload();
  return res.json({
    ok: results.some(r => r.status === "sent" || r.status === "link"),
    paymentLink,
    chargeError,
    message,
    whatsappUrl,
    results
  });
};
