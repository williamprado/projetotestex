import { Request, Response } from "express";
import moment from "moment";
import { Op, Sequelize } from "sequelize";
import AppError from "../errors/AppError";
import Company from "../models/Company";
import Invoices from "../models/Invoices";
import Plan from "../models/Plan";
import User from "../models/User";
import {
  getGatewayAvailability,
  PROVIDER_LABELS,
  PROVIDER_METHODS
} from "../services/SaasBillingService/SaasGatewayService";
import {
  createInvoiceCharge,
  resolveInvoiceProvider
} from "../services/SaasBillingService/CreateInvoiceChargeService";
import { ensureInvoiceLadder, planAmountToNumber } from "../services/SaasBillingService/EnsureInvoiceLadderService";
import { companyAccessDate, hasInvoiceCancellationClaim } from "../services/SaasBillingService/CompanyBillingState";
import { readSubscriptionState } from "../services/SaasBillingService/ReadSubscriptionState";

// "Meu Plano": visão do cliente sobre a assinatura (plano, vencimento,
// próximas faturas, histórico) e geração/2ª via da cobrança no gateway do plano.

const ensureSuper = async (req: Request): Promise<User> => {
  const requestUser = await User.findByPk(req.user.id);
  if (!requestUser?.super) {
    throw new AppError("Acesso restrito ao superadmin.", 403);
  }
  return requestUser;
};

type InvoiceStatus = "paid" | "open" | "overdue" | "cancelled";

const computeInvoiceStatus = (invoice: Invoices): InvoiceStatus => {
  if (invoice.status === "paid") return "paid";
  if (invoice.status === "cancelled") return "cancelled";
  return moment(invoice.dueDate).isBefore(moment(), "day") ? "overdue" : "open";
};

const serializeInvoice = (invoice: Invoices) => {
  const status = computeInvoiceStatus(invoice);
  const pix = invoice.paymentMeta?.pix || null;
  const pixExpired = pix?.expiresAt ? moment(pix.expiresAt).isBefore(moment()) : false;
  const json: any = invoice.toJSON();
  delete json.paymentMeta;
  return {
    ...json,
    value: Number(invoice.value || 0),
    status,
    rawStatus: invoice.status,
    referenceMonth: moment(invoice.dueDate).format("MM/YYYY"),
    daysToDue: moment(invoice.dueDate).startOf("day").diff(moment().startOf("day"), "days"),
    paymentProviderLabel: invoice.paymentProvider
      ? PROVIDER_LABELS[invoice.paymentProvider as keyof typeof PROVIDER_LABELS] || invoice.paymentProvider
      : null,
    hasPaymentLink: Boolean(invoice.paymentLink),
    pix: pix && !pixExpired ? pix : null,
    pixExpired: Boolean(pix) && pixExpired,
    boleto: invoice.paymentMeta?.boleto || null,
    generatedAt: invoice.paymentMeta?.generatedAt || null,
    paidAt: invoice.paidAt || invoice.paymentMeta?.payment?.paidAt || null
  };
};

export const summary = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const initialCompany = await Company.findByPk(Number(companyId), { include: [{ model: Plan, as: "plan" }] });
  if (!initialCompany) {
    throw new AppError("Empresa não encontrada.", 404);
  }

  // Garante a escada de faturas ao abrir a tela (não depende só do cron).
  try {
    await ensureInvoiceLadder(initialCompany, (initialCompany as any).plan);
  } catch (_err) {
    // a listagem continua mesmo se a geração falhar
  }

  const { company, invoices } = await readSubscriptionState(Number(companyId));
  const plan = (company as any).plan as Plan | null;

  const serialized = invoices.map(serializeInvoice);
  const openInvoices = serialized
    .filter(inv => inv.status === "open" || inv.status === "overdue")
    .sort((a, b) => moment(a.dueDate).valueOf() - moment(b.dueDate).valueOf());
  const paidInvoices = serialized.filter(inv => inv.status === "paid");
  const accessDate = companyAccessDate(company);
  const unlimited = company.billing_cycle === "unlimited" || ["ILIMITADO", "UNLIMITED"].includes(String(company.recurrence || "").toUpperCase());

  const daysToDue = accessDate && !unlimited
    ? moment(accessDate).startOf("day").diff(moment().startOf("day"), "days")
    : null;
  let planStatus: "active" | "due_soon" | "overdue" | "inactive" | "trial" = "active";
  if (company.status === false) planStatus = "inactive";
  else if (daysToDue !== null && daysToDue < 0) planStatus = "overdue";
  else if (daysToDue !== null && daysToDue <= 7) planStatus = "due_soon";

  const { provider, gateway, choice } = await resolveInvoiceProvider(company, plan);

  return res.json({
    company: {
      id: company.id,
      name: company.name,
      dueDate: accessDate,
      status: company.status,
      recurrence: company.recurrence,
      billing_cycle: company.billing_cycle,
      createdAt: company.createdAt,
      // Pix e boleto dentro do sistema (Asaas) exigem CPF/CNPJ cadastrado.
      hasDocument: [11, 14].includes(String(company.document || "").replace(/\D/g, "").length)
    },
    plan: plan
      ? {
          id: plan.id,
          name: plan.name,
          amount: planAmountToNumber(plan.amount),
          users: plan.users,
          connections: plan.connections,
          queues: plan.queues,
          recurrence: company.recurrence || plan.recurrence,
          paymentProvider: plan.paymentProvider || "auto"
        }
      : null,
    gateway: {
      choice,
      provider,
      label: provider ? PROVIDER_LABELS[provider] : null,
      methods: provider ? PROVIDER_METHODS[provider] : null,
      configured: Boolean(gateway?.configured)
    },
    daysToDue,
    planStatus,
    hasHistoricalDebt: openInvoices.some(inv => inv.status === "overdue") && daysToDue !== null && daysToDue >= 0,
    counters: {
      open: openInvoices.length,
      overdue: openInvoices.filter(inv => inv.status === "overdue").length,
      paid: paidInvoices.length,
      openTotal: openInvoices.reduce((sum, inv) => sum + inv.value, 0),
      paidTotal: paidInvoices.reduce((sum, inv) => sum + inv.value, 0)
    },
    openInvoices,
    invoices: serialized
  });
};

export const checkout = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { id } = req.params;
  const regenerate = Boolean(req.body?.regenerate);

  const invoice = await Invoices.findByPk(Number(id));
  if (!invoice) {
    throw new AppError("Fatura não encontrada.", 404);
  }
  const requestUser = await User.findByPk(req.user.id);
  if (Number(invoice.companyId) !== Number(companyId) && !requestUser?.super) {
    throw new AppError("Fatura não pertence à sua empresa.", 403);
  }
  if (hasInvoiceCancellationClaim(invoice)) {
    throw new AppError("Há um cancelamento pendente de conciliação. Confira a situação com o suporte antes de abrir ou emitir outra cobrança.", 409);
  }

  const company = await Company.findByPk(invoice.companyId);
  if (!company) {
    throw new AppError("Empresa não encontrada.", 404);
  }
  const plan = company.planId ? await Plan.findByPk(company.planId) : null;

  // Reaproveita a cobrança atual quando ainda vale e o gateway não mudou.
  const { provider: currentProvider } = await resolveInvoiceProvider(company, plan);
  const pix = invoice.paymentMeta?.pix || null;
  const pixValid = pix?.expiresAt ? moment(pix.expiresAt).isAfter(moment()) : false;
  const sameProvider = invoice.paymentProvider && invoice.paymentProvider === currentProvider;
  const boleto = invoice.paymentMeta?.boleto || null;
  const reusable =
    !regenerate &&
    sameProvider &&
    invoice.status === "open" &&
    (invoice.paymentProvider === "efi" ? pixValid : Boolean(invoice.paymentLink) || pixValid || Boolean(boleto));

  if (reusable) {
    return res.json({
      reused: true,
      provider: invoice.paymentProvider,
      providerLabel: PROVIDER_LABELS[invoice.paymentProvider as keyof typeof PROVIDER_LABELS],
      providerMethods: PROVIDER_METHODS[invoice.paymentProvider as keyof typeof PROVIDER_METHODS],
      paymentLink: invoice.paymentLink,
      pix: pixValid ? pix : null,
      boleto,
      invoice: serializeInvoice(invoice)
    });
  }

  const charge = await createInvoiceCharge({ invoice, company, plan, regenerate });
  await invoice.reload();

  return res.status(201).json({
    reused: false,
    ...charge,
    invoice: serializeInvoice(invoice)
  });
};

// Superadmin: gateways do sistema (para o cadastro de planos)
export const gateways = async (req: Request, res: Response): Promise<Response> => {
  await ensureSuper(req);
  const { gateways: list, autoProvider } = await getGatewayAvailability();
  return res.json({ gateways: list, autoProvider });
};

// Superadmin: faturas de todas as empresas (com busca e filtro de status)
export const adminInvoices = async (req: Request, res: Response): Promise<Response> => {
  await ensureSuper(req);
  const { search = "", status = "all", limit = "300" } = req.query as Record<string, string>;

  const where: any = { companyId: { [Op.ne]: 1 } };
  if (status === "paid") where.status = "paid";
  if (status === "cancelled") where.status = "cancelled";
  if (status === "open") {
    where.status = "open";
    where.dueDate = { [Op.gte]: moment().startOf("day").toDate() };
  }
  if (status === "overdue") {
    where.status = "open";
    where.dueDate = { [Op.lt]: moment().startOf("day").toDate() };
  }

  const companyWhere: any = {};
  const term = String(search || "").trim().toLowerCase();
  if (term) {
    companyWhere[Op.or] = [
      Sequelize.where(Sequelize.fn("LOWER", Sequelize.col("company.name")), { [Op.like]: `%${term}%` }),
      Sequelize.where(Sequelize.fn("LOWER", Sequelize.col("company.email")), { [Op.like]: `%${term}%` })
    ];
  }

  const invoices = await Invoices.findAll({
    where,
    include: [
      {
        model: Company,
        as: "company",
        attributes: ["id", "name", "email", "dueDate", "status"],
        required: Boolean(term),
        where: term ? companyWhere : undefined
      }
    ],
    order: [["dueDate", "DESC"], ["id", "DESC"]],
    limit: Math.min(1000, Number(limit) || 300)
  });

  return res.json(
    invoices.map(inv => ({
      ...serializeInvoice(inv),
      company: (inv as any).company
        ? {
            id: (inv as any).company.id,
            name: (inv as any).company.name,
            email: (inv as any).company.email,
            dueDate: (inv as any).company.dueDate,
            status: (inv as any).company.status
          }
        : null
    }))
  );
};
