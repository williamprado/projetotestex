import axios from "axios";
import moment from "moment";
import Stripe from "stripe";
import Gerencianet from "gn-api-sdk-typescript";
import AppError from "../../errors/AppError";
import Company from "../../models/Company";
import Invoices from "../../models/Invoices";
import Plan from "../../models/Plan";
import logger from "../../utils/logger";
import gnOptions from "../../config/Gn";
import { claimInvoiceCharge, settleInvoiceChargeClaim } from "./InvoiceChargeClaim";
import { createInfinitePayLink, toCents } from "../PaymentGatewayService/infinitePay";
import {
  ensureAsaasCustomer,
  createAsaasDirectCharge,
  deleteAsaasCharge,
  AsaasBoletoInfo
} from "./AsaasChargeService";
import {
  PaymentProviderKey,
  PROVIDER_LABELS,
  PROVIDER_METHODS,
  GatewayCredentials,
  loadGatewayCredentials,
  buildGatewayAvailability,
  resolveProviderChoice,
  getBackendUrl,
  getFrontendUrl
} from "./SaasGatewayService";

// Cobrança de uma fatura da assinatura (Invoices) no gateway definido no
// plano da empresa. Referências reconhecidas pelos webhooks:
//   Asaas        externalReference  "saas_invoice_<id>"
//   Mercado Pago external_reference "<id>"        (webhook legado)
//   InfinitePay  order_nsu          "invoice-<id>" (webhook legado)
//   Stripe       client_reference_id "saas_invoice_<id>" + Invoices.stripe_id
//   Efí Pix      solicitacaoPagador "#Fatura:<id>" (webhook legado)

export const SAAS_INVOICE_REF_PREFIX = "saas_invoice_";

export const parseSaasInvoiceReference = (reference: any): number | null => {
  const ref = String(reference || "").trim();
  if (!ref.startsWith(SAAS_INVOICE_REF_PREFIX)) return null;
  const id = Number(ref.slice(SAAS_INVOICE_REF_PREFIX.length));
  return Number.isInteger(id) && id > 0 ? id : null;
};

export interface InvoicePix {
  qrcode: string;
  imagemQrcode: string;
  txid: string;
  expiresAt: string;
}

export interface InvoiceChargeResult {
  provider: PaymentProviderKey;
  providerLabel: string;
  providerMethods: string;
  paymentLink: string | null;
  paymentExternalId: string | null;
  pix: InvoicePix | null;
  boleto: AsaasBoletoInfo | null;
}

interface ChargeContext {
  creds: GatewayCredentials;
  invoice: Invoices;
  company: Company;
  plan: Plan | null;
}

const invoiceTitle = (invoice: Invoices, plan: Plan | null) => {
  const ref = moment(invoice.dueDate).format("MM/YYYY");
  const planName = plan?.name || invoice.detail || "Assinatura";
  return `Assinatura ${planName} - ref. ${ref} (#${invoice.id})`;
};

const invoiceValue = (invoice: Invoices) => Math.round(Number(invoice.value || 0) * 100) / 100;

const daysUntilDue = (invoice: Invoices) => {
  const diff = moment(invoice.dueDate).startOf("day").diff(moment().startOf("day"), "days");
  return Math.max(1, Math.min(30, diff + 3));
};

const chargeAsaas = async ({ creds, invoice, plan, company }: ChargeContext) => {
  // Cobrança direta (Pix + boleto dentro do sistema) quando a empresa tem
  // CPF/CNPJ; sem documento, link de pagamento hospedado (comportamento antigo).
  const customerId = await ensureAsaasCustomer(company, creds.asaasToken as string).catch(err => {
    logger.warn(`[SaasBilling] cliente Asaas indisponível para empresa ${company.id}: ${err?.message}`);
    return null;
  });
  if (customerId) {
    const direct = await createAsaasDirectCharge({
      token: creds.asaasToken as string,
      customerId,
      value: invoiceValue(invoice),
      dueDate: invoice.dueDate,
      description: invoiceTitle(invoice, plan),
      externalReference: `${SAAS_INVOICE_REF_PREFIX}${invoice.id}`
    });
    return {
      paymentLink: direct.invoiceUrl,
      paymentExternalId: direct.paymentId,
      pix: direct.pix as InvoicePix | null,
      boleto: direct.boleto,
      kind: "payment" as const
    };
  }

  const { data } = await axios.post(
    "https://api.asaas.com/v3/paymentLinks",
    {
      name: invoiceTitle(invoice, plan),
      description: `Fatura #${invoice.id} - vencimento ${moment(invoice.dueDate).format("DD/MM/YYYY")}`,
      value: invoiceValue(invoice),
      billingType: "UNDEFINED",
      chargeType: "DETACHED",
      dueDateLimitDays: daysUntilDue(invoice),
      maxInstallmentCount: 1,
      notificationEnabled: true,
      externalReference: `${SAAS_INVOICE_REF_PREFIX}${invoice.id}`
    },
    {
      headers: { "Content-Type": "application/json", access_token: creds.asaasToken },
      timeout: 30000
    }
  );
  return { paymentLink: data.url as string, paymentExternalId: data.id as string, pix: null, boleto: null, kind: "link" as const };
};

const chargeMercadoPago = async ({ creds, invoice, plan }: ChargeContext) => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mercadopago = require("mercadopago");
  mercadopago.configure({ access_token: creds.mpToken });
  const backendUrl = getBackendUrl();
  const notificationUrl = process.env.MP_NOTIFICATION_URL
    ? String(process.env.MP_NOTIFICATION_URL)
    : backendUrl
      ? `${backendUrl}/subscription/mercadopagowebhook`
      : undefined;

  const response = await mercadopago.preferences.create({
    external_reference: String(invoice.id),
    notification_url: notificationUrl,
    items: [{ title: invoiceTitle(invoice, plan), unit_price: invoiceValue(invoice), quantity: 1 }]
  });
  return {
    paymentLink: response.body.init_point as string,
    paymentExternalId: String(response.body.id),
    pix: null
  };
};

const chargeInfinitePay = async ({ creds, invoice, plan, company }: ChargeContext) => {
  const backendUrl = getBackendUrl();
  const frontendUrl = getFrontendUrl();
  const result = await createInfinitePayLink({
    handle: creds.infinitepayHandle as string,
    amountCents: toCents(invoiceValue(invoice)),
    description: invoiceTitle(invoice, plan),
    orderNsu: `invoice-${invoice.id}`,
    redirectUrl:
      creds.infinitepayRedirectUrl || (frontendUrl ? `${frontendUrl}/financeiro` : undefined),
    webhookUrl: backendUrl ? `${backendUrl}/webhook/payments/infinitepay` : undefined,
    customer: company?.name ? { name: company.name } : undefined
  });
  return { paymentLink: result.url, paymentExternalId: result.slug, pix: null };
};

const chargeStripe = async ({ creds, invoice, plan }: ChargeContext) => {
  const stripe = new Stripe(creds.stripeKey as string, { apiVersion: "2022-11-15" });
  const frontendUrl = getFrontendUrl();
  const fallbackUrl = frontendUrl ? `${frontendUrl}/financeiro` : undefined;

  // Expira a sessão anterior (2ª via) para o cliente não pagar duas vezes.
  if (invoice.stripe_id) {
    try {
      await stripe.checkout.sessions.expire(invoice.stripe_id);
    } catch (_err) {
      // sessão já expirada ou concluída
    }
  }

  const session = await stripe.checkout.sessions.create({
    payment_method_types: ["card"],
    mode: "payment",
    client_reference_id: `${SAAS_INVOICE_REF_PREFIX}${invoice.id}`,
    metadata: { invoiceId: String(invoice.id), origin: "saas-invoice" },
    line_items: [
      {
        price_data: {
          currency: "brl",
          product_data: { name: invoiceTitle(invoice, plan) },
          unit_amount: toCents(invoiceValue(invoice))
        },
        quantity: 1
      }
    ],
    success_url: process.env.STRIPE_OK_URL || fallbackUrl || "https://stripe.com",
    cancel_url: process.env.STRIPE_CANCEL_URL || fallbackUrl || "https://stripe.com"
  });

  return { paymentLink: session.url as string | null, paymentExternalId: session.id, pix: null };
};

const chargeEfi = async ({ creds, invoice }: ChargeContext) => {
  const gerencianet = new Gerencianet(gnOptions);
  const expiracao = 3600;
  const pix = await gerencianet.pixCreateImmediateCharge(null, {
    calendario: { expiracao },
    valor: { original: invoiceValue(invoice).toFixed(2) },
    chave: creds.efiPixKey,
    solicitacaoPagador: `#Fatura:${invoice.id}`
  });
  const qr = await gerencianet.pixGenerateQRCode({ id: pix.loc.id });
  return {
    paymentLink: null,
    paymentExternalId: pix.txid as string,
    pix: {
      qrcode: qr.qrcode,
      imagemQrcode: qr.imagemQrcode,
      txid: pix.txid,
      expiresAt: new Date(Date.now() + expiracao * 1000).toISOString()
    } as InvoicePix
  };
};

const CHARGERS: Record<PaymentProviderKey, (ctx: ChargeContext) => Promise<{
  paymentLink: string | null;
  paymentExternalId: string | null;
  pix: InvoicePix | null;
  boleto?: AsaasBoletoInfo | null;
  kind?: "payment" | "link";
}>> = {
  asaas: chargeAsaas,
  mercadopago: chargeMercadoPago,
  infinitepay: chargeInfinitePay,
  stripe: chargeStripe,
  efi: chargeEfi
};

// Tenta invalidar o link anterior no gateway (2ª via). Best-effort.
const voidPreviousCharge = async (creds: GatewayCredentials, invoice: Invoices) => {
  try {
    if (invoice.paymentProvider === "asaas" && invoice.paymentExternalId && creds.asaasToken) {
      if (invoice.paymentMeta?.asaasKind === "payment" || String(invoice.paymentExternalId).startsWith("pay_")) {
        await deleteAsaasCharge(creds.asaasToken, invoice.paymentExternalId);
      } else {
        await axios.delete(`https://api.asaas.com/v3/paymentLinks/${invoice.paymentExternalId}`, {
          headers: { access_token: creds.asaasToken },
          timeout: 15000
        });
      }
    }
  } catch (err: any) {
    logger.warn(`[SaasBilling] não foi possível invalidar cobrança anterior da fatura #${invoice.id}: ${err?.message}`);
  }
};

export const resolveInvoiceProvider = async (company: Company, plan: Plan | null) => {
  const creds = await loadGatewayCredentials();
  const availability = buildGatewayAvailability(creds);
  const choice = plan?.paymentProvider || "auto";
  const provider = resolveProviderChoice(choice, availability);
  const gateway = provider ? availability.find(item => item.key === provider) : undefined;
  return { creds, availability, provider, gateway, choice };
};

export const createInvoiceCharge = async ({
  invoice,
  company,
  plan,
  regenerate = false
}: {
  invoice: Invoices;
  company: Company;
  plan: Plan | null;
  regenerate?: boolean;
}): Promise<InvoiceChargeResult> => {
  const claimed = await claimInvoiceCharge(Number(company.id), Number(invoice.id), regenerate);
  invoice = claimed.invoice;
  company = claimed.company;
  plan = claimed.plan;
  if (!claimed.token) {
    const existingProvider = invoice.paymentProvider as PaymentProviderKey;
    if (!PROVIDER_LABELS[existingProvider]) throw new AppError("A cobrança existente precisa de conciliação pelo suporte.", 409);
    return { provider: existingProvider, providerLabel: PROVIDER_LABELS[existingProvider],
      providerMethods: PROVIDER_METHODS[existingProvider], paymentLink: invoice.paymentLink || invoice.linkInvoice,
      paymentExternalId: invoice.paymentExternalId, pix: invoice.paymentMeta?.pix || null,
      boleto: invoice.paymentMeta?.boleto || null };
  }
  let networkStarted = false;
  let provider: PaymentProviderKey | null = null;

  try {
    const resolved = await resolveInvoiceProvider(company, plan);
    provider = resolved.provider;
    if (!provider || !resolved.gateway?.configured) throw new AppError("Gateway indisponível para este plano. Contate o suporte.", 400);
    const creds = resolved.creds;
    networkStarted = true;
    if (regenerate) await voidPreviousCharge(creds, invoice);
    const result = await CHARGERS[provider]({ creds, invoice, company, plan });
    const history = Array.isArray(invoice.paymentMeta?.history) ? invoice.paymentMeta.history : [];
    if (invoice.paymentLink || invoice.paymentMeta?.pix) {
      history.push({
        provider: invoice.paymentProvider,
        paymentLink: invoice.paymentLink,
        paymentExternalId: invoice.paymentExternalId,
        generatedAt: invoice.paymentMeta?.generatedAt || null,
        replacedAt: new Date().toISOString()
      });
    }
    await settleInvoiceChargeClaim(Number(company.id), Number(invoice.id), claimed.token, {
      ...(provider === "stripe" ? { stripe_id: result.paymentExternalId } : {}),
      paymentProvider: provider,
      paymentLink: result.paymentLink,
      linkInvoice: result.paymentLink,
      paymentExternalId: result.paymentExternalId
      }, {
        pix: result.pix,
        boleto: result.boleto || null,
        asaasKind: result.kind || null,
        generatedAt: new Date().toISOString(),
        regenerated: regenerate,
        history: history.slice(-10)
    });

    return {
      provider,
      providerLabel: PROVIDER_LABELS[provider],
      providerMethods: PROVIDER_METHODS[provider],
      paymentLink: result.paymentLink,
      paymentExternalId: result.paymentExternalId,
      pix: result.pix,
      boleto: result.boleto || null
    };
  } catch (err: any) {
    try {
      await settleInvoiceChargeClaim(Number(company.id), Number(invoice.id), claimed.token, {}, {}, networkStarted);
    } catch (_) { /* A persisted claim remains a safe reconciliation gate. */ }
    if (!networkStarted && err instanceof AppError) throw err;
    logger.error(`[SaasBilling] charge result requires reconciliation for invoice #${invoice.id}`);
    throw new AppError("Não foi possível confirmar o resultado da emissão. Contate o suporte antes de tentar novamente para evitar cobrança duplicada.", 409);

  }
};

export default createInvoiceCharge;
