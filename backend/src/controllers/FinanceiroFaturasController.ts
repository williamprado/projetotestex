import { Request, Response } from "express";
import { getCompanyTimezone } from "../helpers/GetCompanyTimezone";
import CreateFinanceiroFaturaService from "../services/FinanceiroFaturaService/CreateFinanceiroFaturaService";
import ListFinanceiroFaturasService from "../services/FinanceiroFaturaService/ListFinanceiroFaturasService";
import ShowFinanceiroFaturaService from "../services/FinanceiroFaturaService/ShowFinanceiroFaturaService";
import UpdateFinanceiroFaturaService from "../services/FinanceiroFaturaService/UpdateFinanceiroFaturaService";
import DeleteFinanceiroFaturaService from "../services/FinanceiroFaturaService/DeleteFinanceiroFaturaService";
import {
  DEFAULT_INVOICE_CHARGE_TEMPLATE,
  INVOICE_TEMPLATE_VARIABLES,
  listInvoiceCharges,
  sendInvoiceCharge,
  summarizeInvoiceCharges
} from "../services/FinanceiroFaturaService/FinanceiroFaturaCobrancaService";

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const {
    searchParam,
    status,
    tipoRecorrencia,
    ativa,
    clientId,
    leadId,
    projectId,
    pageNumber
  } = req.query as Record<string, string>;

  const result = await ListFinanceiroFaturasService({
    companyId: Number(companyId),
    searchParam,
    status,
    tipoRecorrencia,
    ativa,
    clientId,
    leadId,
    projectId,
    pageNumber
  });

  return res.json(result);
};

// Métricas de faturas (dashboard geral + WA Gestor): totais, valores por
// status, recorrentes e soma geral — escopado pelo companyId do token.
export const metrics = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { getCrmFinanceSummary } = await import(
    "../services/GestorFinancasIaService/CrmFinanceSummaryService"
  );
  // Fuso horário: configuração geral da empresa (Sistema > Configurações)
  const timezone = await getCompanyTimezone(Number(companyId));
  const summary = await getCrmFinanceSummary(Number(companyId), timezone);
  return res.json({ data: summary.faturas });
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { id } = req.params;

  const record = await ShowFinanceiroFaturaService(id, Number(companyId));

  return res.json(record);
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;

  const record = await CreateFinanceiroFaturaService({
    ...req.body,
    companyId: Number(companyId)
  });

  return res.status(201).json(record);
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { id } = req.params;

  const record = await UpdateFinanceiroFaturaService({
    id,
    companyId: Number(companyId),
    ...req.body
  });

  return res.json(record);
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { id } = req.params;

  await DeleteFinanceiroFaturaService(id, Number(companyId));

  return res.status(204).send();
};

// ── Cobrança pelo WhatsApp ────────────────────────────────────────────────

export const listCharges = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { id } = req.params;
  const charges = await listInvoiceCharges(Number(companyId), Number(id));
  return res.json({
    charges,
    defaultTemplate: DEFAULT_INVOICE_CHARGE_TEMPLATE,
    variables: INVOICE_TEMPLATE_VARIABLES
  });
};

export const sendCharge = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId } = req.user;
  const { id } = req.params;
  const { whatsappId, template } = req.body || {};
  const result = await sendInvoiceCharge({
    companyId: Number(companyId),
    invoiceId: Number(id),
    whatsappId: whatsappId ? Number(whatsappId) : null,
    template: typeof template === "string" ? template : null,
    userId: Number(userId)
  });
  return res.status(201).json(result);
};

export const chargesSummary = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const ids = String(req.query.ids || "")
    .split(",")
    .map(value => Number(value.trim()))
    .filter(value => Number.isFinite(value) && value > 0);
  const summary = await summarizeInvoiceCharges(Number(companyId), ids);
  return res.json({ summary });
};
