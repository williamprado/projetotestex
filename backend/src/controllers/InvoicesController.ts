import { Request, Response } from "express";
import AppError from "../errors/AppError";
import Invoices from "../models/Invoices";
import User from "../models/User";
import { requireSaasSuper, settle, cancel } from "./SaasPlanAdminController";

import FindAllInvoiceService from "../services/InvoicesService/FindAllInvoiceService";
import ListInvoicesServices from "../services/InvoicesService/ListInvoicesServices";
import CreateInvoiceService from "../services/InvoicesService/CreateInvoiceService";

type IndexQuery = {
  searchParam: string;
  pageNumber: string;
};

type StoreInvoiceData = {
  companyId: number;
  dueDate: string;
  detail: string;
  status: string;
  value: number;
  users: number;
  connections: number;
  queues: number;
  useWhatsapp: boolean;
  useFacebook: boolean;
  useInstagram: boolean;
  useCampaigns: boolean;
  useSchedules: boolean;
  useInternalChat: boolean;
  useExternalApi: boolean;
  linkInvoice: string;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  await requireSaasSuper(req);
  const { searchParam, pageNumber } = req.query as IndexQuery;

  const { invoices, count, hasMore } = await ListInvoicesServices({
    searchParam,
    pageNumber
  });

  return res.json({ invoices, count, hasMore });
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const id = req.params.id || req.params.Invoiceid;
  if (!Number.isSafeInteger(Number(id)) || Number(id) <= 0) throw new AppError("Fatura inválida.", 400);
  const integration = (req as any).companyApiAuthenticated === true;
  if (!integration && !req.user) throw new AppError("ERR_NO_PERMISSION", 403);
  const user = integration ? null : await User.findOne({ where: { id: req.user.id, companyId: req.user.companyId } });
  if (!integration && !user) throw new AppError("ERR_NO_PERMISSION", 403);
  const invoice = await Invoices.findOne({ where: { id, ...(integration || user?.super === true ? {} : { companyId: req.user.companyId }) } });
  if (!invoice) throw new AppError("Fatura não encontrada.", 404);

  return res.status(200).json(invoice);
};


export const store = async (req: Request, res: Response): Promise<Response> => {
  await requireSaasSuper(req);
  const newPlan: StoreInvoiceData = req.body;
  if (newPlan.status && newPlan.status !== "open") {
    throw new AppError("Crie a fatura aberta e use a baixa ou o cancelamento auditado com justificativa e chave da operação.", 400);
  }

  const plan = await CreateInvoiceService({ ...newPlan, status: "open" });

  return res.status(200).json(plan);
};

export const list = async (req: Request, res: Response): Promise<Response> => {
  const integration = (req as any).companyApiAuthenticated === true;
  if (!integration && !req.user) throw new AppError("ERR_NO_PERMISSION", 403);
  const companyId = integration ? Number(req.params.companyId) : Number(req.user.companyId);
  if (!Number.isSafeInteger(companyId) || companyId <= 0) throw new AppError("Empresa inválida.", 400);
  const invoice: Invoices[] = await FindAllInvoiceService(+companyId);

  return res.status(200).json(invoice);
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {
  await requireSaasSuper(req);
  // Legacy mutation must use the same audited lifecycle as the new admin UI.
  // A status write alone would skip entitlement/payment reconciliation.
  if (req.body.status === "paid") return settle(req, res);
  if (req.body.status === "cancelled") return cancel(req, res);
  throw new AppError("Use baixa ou cancelamento com justificativa e identificador da operação.", 400);

};
// Legado (CheckoutPage antigo): gera a cobrança real no gateway do plano.
// Antes marcava a fatura como paga sem pagamento. Nunca altera o status aqui.
export const pay = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { invoiceId } = req.body;
  const { companyId } = req.user;

  const invoice = await Invoices.findByPk(Number(invoiceId));
  if (!invoice || Number(invoice.companyId) !== Number(companyId)) {
    throw new AppError("Fatura não encontrada.", 404);
  }

  const { createInvoiceCharge } = await import(
    "../services/SaasBillingService/CreateInvoiceChargeService"
  );
  const Company = (await import("../models/Company")).default;
  const Plan = (await import("../models/Plan")).default;
  const company = await Company.findByPk(invoice.companyId);
  const plan = company?.planId ? await Plan.findByPk(company.planId) : null;
  if (!company) {
    throw new AppError("Empresa não encontrada.", 404);
  }

  const charge = await createInvoiceCharge({ invoice, company, plan });

  return res.status(200).json({
    success: true,
    invoiceId: invoice.id,
    status: invoice.status,
    ...charge,
    message: "Cobrança gerada. Conclua o pagamento no gateway."
  });
};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  return cancel(req, res);
}; 
