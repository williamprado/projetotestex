import axios from "axios";
import Stripe from "stripe";
import Gerencianet from "gn-api-sdk-typescript";
import AppError from "../../errors/AppError";
import Company from "../../models/Company";
import AiCreditPackage from "../../models/AiCreditPackage";
import AiCreditPurchase from "../../models/AiCreditPurchase";
import { addPurchasedCredits } from "../AiCreditService/AiCreditService";
import { getIO } from "../../libs/socket";
import logger from "../../utils/logger";
import gnOptions from "../../config/Gn";
import { createInfinitePayLink, toCents } from "../PaymentGatewayService/infinitePay";
import { ensureAsaasCustomer, createAsaasDirectCharge } from "../SaasBillingService/AsaasChargeService";
import {
  PAYMENT_PROVIDERS,
  PROVIDER_LABELS,
  PROVIDER_METHODS,
  PaymentProviderKey,
  GatewayAvailability,
  GatewayCredentials,
  getGatewayAvailability,
  isValidProviderChoice,
  resolveProviderChoice,
  loadGatewayCredentials,
  buildGatewayAvailability,
  getBackendUrl,
  getFrontendUrl
} from "../SaasBillingService/SaasGatewayService";

// Loja de créditos de IA (superadmin vende pacotes aos tenants).
// Gateways: usa as credenciais GLOBAIS do superadmin (Setting companyId=1),
// as mesmas da assinatura SaaS. O superadmin escolhe o gateway por pacote
// (paymentProvider); "auto" usa o primeiro gateway configurado.
// externalReference "aicredits_<purchaseId>" identifica a compra nos webhooks.

export const AI_CREDITS_REF_PREFIX = "aicredits_";

export type AiCreditPaymentProvider = PaymentProviderKey;
export const AI_CREDIT_PROVIDERS = PAYMENT_PROVIDERS;
export const AI_CREDIT_PROVIDER_LABELS = PROVIDER_LABELS;
export const AI_CREDIT_PROVIDER_METHODS = PROVIDER_METHODS;
export type { GatewayAvailability };
export { getGatewayAvailability, isValidProviderChoice };

// Gateway efetivo de um pacote (resolve "auto").
export const resolvePackageProvider = (
  pkg: AiCreditPackage,
  availability: GatewayAvailability[]
): AiCreditPaymentProvider | null => resolveProviderChoice(pkg.paymentProvider, availability);

// ---- Criadores de cobrança por gateway ----

interface ChargeResult {
  paymentLink: string | null;
  paymentExternalId: string | null;
  pix?: {
    qrcode: string;
    imagemQrcode: string;
    txid: string;
    expiresAt: string;
  } | null;
  boleto?: {
    identificationField: string | null;
    barCode: string | null;
    bankSlipUrl: string | null;
    dueDate: string | null;
  } | null;
}

const chargeDescription = (purchase: AiCreditPurchase, pkg: AiCreditPackage) =>
  `Créditos de IA - ${pkg.name} (${pkg.credits} créditos) #${purchase.id}`;

const createAsaasCharge = async (
  creds: GatewayCredentials,
  purchase: AiCreditPurchase,
  pkg: AiCreditPackage
): Promise<ChargeResult> => {
  // Cobrança direta (Pix + boleto no modal) quando a empresa tem CPF/CNPJ.
  const company = await Company.findByPk(purchase.companyId);
  const customerId = company
    ? await ensureAsaasCustomer(company, creds.asaasToken as string).catch(() => null)
    : null;
  if (customerId) {
    const direct = await createAsaasDirectCharge({
      token: creds.asaasToken as string,
      customerId,
      value: Number(pkg.price),
      dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      description: chargeDescription(purchase, pkg),
      externalReference: `${AI_CREDITS_REF_PREFIX}${purchase.id}`
    });
    return {
      paymentLink: direct.invoiceUrl,
      paymentExternalId: direct.paymentId,
      pix: direct.pix,
      boleto: direct.boleto
    };
  }

  const { data } = await axios.post(
    "https://api.asaas.com/v3/paymentLinks",
    {
      name: `Créditos de IA - ${pkg.name}`,
      description: `${pkg.credits} créditos de IA (#${purchase.id})`,
      value: Number(pkg.price),
      billingType: "UNDEFINED",
      chargeType: "DETACHED",
      dueDateLimitDays: 3,
      maxInstallmentCount: 1,
      notificationEnabled: true,
      externalReference: `${AI_CREDITS_REF_PREFIX}${purchase.id}`
    },
    {
      headers: { "Content-Type": "application/json", access_token: creds.asaasToken },
      timeout: 30000
    }
  );
  return { paymentLink: data.url, paymentExternalId: data.id };
};

const createMercadoPagoCharge = async (
  creds: GatewayCredentials,
  purchase: AiCreditPurchase,
  pkg: AiCreditPackage
): Promise<ChargeResult> => {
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
    external_reference: `${AI_CREDITS_REF_PREFIX}${purchase.id}`,
    notification_url: notificationUrl,
    items: [
      {
        title: `Créditos de IA - ${pkg.name}`,
        unit_price: Number(pkg.price),
        quantity: 1
      }
    ]
  });
  return {
    paymentLink: response.body.init_point,
    paymentExternalId: String(response.body.id)
  };
};

const createInfinitePayCharge = async (
  creds: GatewayCredentials,
  purchase: AiCreditPurchase,
  pkg: AiCreditPackage
): Promise<ChargeResult> => {
  const backendUrl = getBackendUrl();
  const frontendUrl = getFrontendUrl();
  const result = await createInfinitePayLink({
    handle: creds.infinitepayHandle as string,
    amountCents: toCents(pkg.price),
    description: chargeDescription(purchase, pkg),
    orderNsu: `${AI_CREDITS_REF_PREFIX}${purchase.id}`,
    redirectUrl:
      creds.infinitepayRedirectUrl ||
      (frontendUrl ? `${frontendUrl}/comprar-creditos` : undefined),
    webhookUrl: backendUrl ? `${backendUrl}/webhook/payments/infinitepay` : undefined
  });
  return { paymentLink: result.url, paymentExternalId: result.slug };
};

const createStripeCharge = async (
  creds: GatewayCredentials,
  purchase: AiCreditPurchase,
  pkg: AiCreditPackage
): Promise<ChargeResult> => {
  const stripe = new Stripe(creds.stripeKey as string, { apiVersion: "2022-11-15" });
  const frontendUrl = getFrontendUrl();
  const fallbackUrl = frontendUrl ? `${frontendUrl}/comprar-creditos` : undefined;

  const session = await stripe.checkout.sessions.create({
    payment_method_types: ["card"],
    mode: "payment",
    client_reference_id: `${AI_CREDITS_REF_PREFIX}${purchase.id}`,
    metadata: { purchaseId: String(purchase.id), origin: "ai-credits" },
    line_items: [
      {
        price_data: {
          currency: "brl",
          product_data: { name: `Créditos de IA - ${pkg.name} (${pkg.credits} créditos)` },
          unit_amount: toCents(pkg.price)
        },
        quantity: 1
      }
    ],
    success_url: process.env.STRIPE_OK_URL || fallbackUrl || "https://stripe.com",
    cancel_url: process.env.STRIPE_CANCEL_URL || fallbackUrl || "https://stripe.com"
  });

  return { paymentLink: session.url, paymentExternalId: session.id };
};

const createEfiPixCharge = async (
  creds: GatewayCredentials,
  purchase: AiCreditPurchase,
  pkg: AiCreditPackage
): Promise<ChargeResult> => {
  const gerencianet = new Gerencianet(gnOptions);
  const expiracao = 3600;
  const body = {
    calendario: { expiracao },
    valor: { original: Number(pkg.price).toFixed(2) },
    chave: creds.efiPixKey,
    // O webhook Pix identifica a compra por este campo.
    solicitacaoPagador: `${AI_CREDITS_REF_PREFIX}${purchase.id}`
  };

  const pix = await gerencianet.pixCreateImmediateCharge(null, body);
  const qr = await gerencianet.pixGenerateQRCode({ id: pix.loc.id });
  const expiresAt = new Date(Date.now() + expiracao * 1000).toISOString();

  return {
    paymentLink: null,
    paymentExternalId: pix.txid,
    pix: {
      qrcode: qr.qrcode,
      imagemQrcode: qr.imagemQrcode,
      txid: pix.txid,
      expiresAt
    }
  };
};

const CHARGE_CREATORS: Record<
  AiCreditPaymentProvider,
  (
    creds: GatewayCredentials,
    purchase: AiCreditPurchase,
    pkg: AiCreditPackage
  ) => Promise<ChargeResult>
> = {
  asaas: createAsaasCharge,
  mercadopago: createMercadoPagoCharge,
  infinitepay: createInfinitePayCharge,
  stripe: createStripeCharge,
  efi: createEfiPixCharge
};

export const createPurchase = async ({
  companyId,
  userId,
  packageId
}: {
  companyId: number;
  userId: number;
  packageId: number;
}): Promise<AiCreditPurchase> => {
  const pkg = await AiCreditPackage.findOne({
    where: { id: packageId, active: true }
  });
  if (!pkg) {
    throw new AppError("Pacote de créditos não encontrado ou inativo.", 404);
  }

  const creds = await loadGatewayCredentials();
  const availability = buildGatewayAvailability(creds);
  const provider = resolvePackageProvider(pkg, availability);

  if (!provider) {
    throw new AppError(
      "Nenhum gateway de pagamento configurado para este pacote. Contate o suporte.",
      400
    );
  }

  const gateway = availability.find(item => item.key === provider);
  if (!gateway?.configured) {
    logger.warn(
      `[AiCreditStore] pacote #${pkg.id} usa ${provider}, mas faltam: ${gateway?.missing.join(", ")}`
    );
    throw new AppError(
      `O gateway ${AI_CREDIT_PROVIDER_LABELS[provider]} definido para este pacote não está configurado. Contate o suporte.`,
      400
    );
  }

  const purchase = await AiCreditPurchase.create({
    companyId,
    userId,
    packageId: pkg.id,
    credits: pkg.credits,
    value: pkg.price,
    status: "pending",
    provider
  } as any);

  await purchase.update({
    externalReference: `${AI_CREDITS_REF_PREFIX}${purchase.id}`
  });

  try {
    const result = await CHARGE_CREATORS[provider](creds, purchase, pkg);
    await purchase.update({
      provider,
      paymentLink: result.paymentLink,
      paymentExternalId: result.paymentExternalId,
      metadata: {
        ...(purchase.metadata || {}),
        ...(result.pix ? { pix: result.pix } : {}),
        ...(result.boleto ? { boleto: result.boleto } : {})
      }
    });
  } catch (err: any) {
    await purchase.update({ status: "cancelled", metadata: { error: err?.message, provider } });
    if (err instanceof AppError) throw err;
    logger.error(`[AiCreditStore] falha ao criar cobrança (${provider}): ${err?.message}`);
    throw new AppError(
      `Falha ao gerar a cobrança no ${AI_CREDIT_PROVIDER_LABELS[provider]}. Tente novamente.`,
      500
    );
  }

  return purchase;
};

// Confirma pagamento (chamado pelos webhooks). Idempotente: só credita se
// a compra ainda estiver pending.
export const confirmPurchase = async (
  purchaseId: number,
  paymentInfo: Record<string, any> = {}
): Promise<boolean> => {
  const purchase = await AiCreditPurchase.findByPk(purchaseId);
  if (!purchase) {
    logger.warn(`[AiCreditStore] webhook para compra inexistente #${purchaseId}`);
    return false;
  }
  if (purchase.status === "paid") {
    return false; // já processada (webhooks reenviados)
  }

  // Transição atômica pending -> paid evita crédito duplo em corrida de webhooks.
  const [affected] = await AiCreditPurchase.update(
    {
      status: "paid",
      paidAt: new Date(),
      metadata: { ...(purchase.metadata || {}), payment: paymentInfo }
    },
    { where: { id: purchaseId, status: "pending" } }
  );
  if (!affected) return false;

  await addPurchasedCredits(purchase.companyId, purchase.credits);

  logger.info(
    `[AiCreditStore] compra #${purchase.id} paga: +${purchase.credits} créditos para companyId=${purchase.companyId}`
  );

  try {
    const company = await Company.findByPk(purchase.companyId);
    const io = getIO();
    io.emit(`company-${purchase.companyId}-ai-credits`, {
      action: "purchase-paid",
      purchaseId: purchase.id,
      credits: purchase.credits,
      balance: company?.get("aiCreditsPurchased")
    });
  } catch (_err) {
    // socket é opcional
  }

  return true;
};

// Resolve o purchaseId a partir do externalReference "aicredits_<id>".
export const parsePurchaseReference = (reference: any): number | null => {
  const ref = String(reference || "").trim();
  if (!ref.startsWith(AI_CREDITS_REF_PREFIX)) return null;
  const id = Number(ref.slice(AI_CREDITS_REF_PREFIX.length));
  return Number.isInteger(id) && id > 0 ? id : null;
};
