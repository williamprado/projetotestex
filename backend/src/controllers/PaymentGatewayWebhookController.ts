import { Request, Response } from "express";
import * as Sentry from "@sentry/node";
import AppError from "../errors/AppError";
import HandlePaymentGatewayUpdateService from "../services/FinanceiroFaturaService/HandlePaymentGatewayUpdateService";
import { getCompanyPaymentToken } from "../services/PaymentGatewayService";
import FinanceiroFatura from "../models/FinanceiroFatura";

const mercadopago = require("mercadopago");

const safeNumber = (value: any): number | undefined => {
  if (typeof value === "number" && !Number.isNaN(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value))) {
    return Number(value);
  }

  return undefined;
};

const findInvoiceCompany = async (invoiceId?: number | string | null) => {
  if (!invoiceId) {
    return undefined;
  }

  const record = await FinanceiroFatura.findByPk(invoiceId);
  return record?.companyId;
};

export const mercadoPagoWebhook = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const paymentId = req.body?.data?.id || req.body?.id;

  if (!paymentId) {
    return res.status(200).json({ ignored: true });
  }

  try {
    const invoiceIdParam = safeNumber(req.query.invoiceId);
    let companyId = safeNumber(req.query.companyId);

    if (!companyId && invoiceIdParam) {
      companyId = await findInvoiceCompany(invoiceIdParam);
    }

    if (!companyId) {
      throw new AppError("companyId não informado no webhook.", 400);
    }

    const tokenRecord = await getCompanyPaymentToken(companyId, "mercadopago");

    mercadopago.configure({
      access_token: tokenRecord.token
    });

    const payment = await mercadopago.payment.get(paymentId);
    const paymentBody = payment?.body;

    await HandlePaymentGatewayUpdateService({
      provider: "mercadopago",
      invoiceId: invoiceIdParam || paymentBody?.external_reference,
      paymentExternalId: paymentBody?.id,
      status: paymentBody?.status,
      paidAmount: paymentBody?.transaction_amount,
      paymentDate: paymentBody?.date_approved
    });

    return res.status(200).json({ ok: true });
  } catch (error) {
    Sentry.captureException(error);
    console.error("MercadoPago webhook error:", error);
    return res.status(200).json({ ok: false });
  }
};

// ── InfinitePay ─────────────────────────────────────────────────────────────
// Webhook de confirmação de pagamento. order_nsu identifica o pedido:
//   "fatura-<id>"    → fatura CRM da empresa (FinanceiroFatura)
//   "invoice-<id>"   → fatura SaaS da assinatura (Invoices, superadmin)
//   "aicredits_<id>" → compra de créditos de IA (loja do superadmin)
// Respondemos 200 IMEDIATAMENTE (InfinitePay exige < 1s) e processamos depois.
// Idempotência: fatura/invoice já paga não gera efeito duplo.
export const infinitePayWebhook = async (
  req: Request,
  res: Response
): Promise<void> => {
  res.status(200).json({ ok: true });

  const payload = req.body || {};
  const orderNsu = String(payload.order_nsu || "");
  const transactionNsu = payload.transaction_nsu;
  const paidAmountCents = Number(payload.paid_amount ?? payload.amount ?? 0);

  console.log(
    `[InfinitePay webhook] order_nsu=${orderNsu} transaction_nsu=${transactionNsu} ` +
    `slug=${payload.invoice_slug} capture=${payload.capture_method} paid_amount=${paidAmountCents}`
  );

  try {
    if (orderNsu.startsWith("fatura-")) {
      const invoiceId = Number(orderNsu.replace("fatura-", ""));
      if (!Number.isInteger(invoiceId)) return;

      await HandlePaymentGatewayUpdateService({
        provider: "infinitepay",
        invoiceId,
        paymentExternalId: transactionNsu,
        status: "paid",
        // InfinitePay trafega centavos; o financeiro guarda reais
        paidAmount: paidAmountCents ? paidAmountCents / 100 : undefined,
        paymentDate: new Date()
      });
      return;
    }

    if (orderNsu.startsWith("invoice-")) {
      const { confirmSaasInvoicePaid } = await import(
        "../services/PaymentGatewayService/confirmSaasInvoicePaid"
      );
      await confirmSaasInvoicePaid(Number(orderNsu.replace("invoice-", "")));
      return;
    }

    // "aicredits_<id>" → compra de pacote de créditos de IA (loja do superadmin)
    const { parsePurchaseReference, confirmPurchase } = await import(
      "../services/AiCreditStoreService/AiCreditStoreService"
    );
    const aiCreditPurchaseId = parsePurchaseReference(orderNsu);
    if (aiCreditPurchaseId) {
      await confirmPurchase(aiCreditPurchaseId, {
        provider: "infinitepay",
        transactionNsu,
        slug: payload.invoice_slug,
        captureMethod: payload.capture_method,
        paidAmountCents
      });
      return;
    }

    console.log(`[InfinitePay webhook] order_nsu não reconhecido: ${orderNsu}`);
  } catch (error) {
    Sentry.captureException(error);
    console.error("InfinitePay webhook error:", error);
  }
};

// Fallback ao webhook: consulta ativa payment_check e atualiza a fatura CRM.
export const infinitePayCheck = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user as any;
  const invoiceId = Number(req.body?.invoiceId);

  if (!Number.isInteger(invoiceId)) {
    throw new AppError("invoiceId inválido.", 400);
  }

  const invoice = await FinanceiroFatura.findOne({
    where: { id: invoiceId, companyId: Number(companyId) }
  });
  if (!invoice) {
    throw new AppError("Fatura não encontrada.", 404);
  }

  const tokenRecord = await getCompanyPaymentToken(Number(companyId), "infinitepay");
  const { checkInfinitePayPayment } = await import(
    "../services/PaymentGatewayService/infinitePay"
  );

  const result = await checkInfinitePayPayment({
    handle: tokenRecord.token,
    orderNsu: `fatura-${invoice.id}`,
    slug: invoice.paymentExternalId || undefined
  });

  if (result.paid && invoice.status !== "paga") {
    await HandlePaymentGatewayUpdateService({
      provider: "infinitepay",
      invoiceId: invoice.id,
      status: "paid",
      paidAmount: result.paidAmount ? result.paidAmount / 100 : undefined,
      paymentDate: new Date()
    });
  }

  return res.status(200).json(result);
};

export const asaasWebhook = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const payload = req.body;
  const payment = payload?.payment || payload?.data?.payment || payload;

  if (!payment) {
    return res.status(200).json({ ignored: true });
  }

  try {
    await HandlePaymentGatewayUpdateService({
      provider: "asaas",
      invoiceId: payment.externalReference,
      paymentExternalId: payment.id,
      status: payment.status || payload?.event,
      paidAmount: payment.value,
      paymentDate:
        payment.receivedDate ||
        payment.confirmedDate ||
        payment.paymentDate ||
        payment.dateCreated
    });

    return res.status(200).json({ ok: true });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Asaas webhook error:", error);
    return res.status(200).json({ ok: false });
  }
};
