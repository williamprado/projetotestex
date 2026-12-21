import fs from "fs";
import Setting from "../../models/Setting";
import gnOptions from "../../config/Gn";

// Gateways de pagamento GLOBAIS do superadmin (Setting companyId=1), usados
// nas cobranças do próprio SaaS: faturas da assinatura (Meu Plano) e loja de
// créditos de IA. Um único lugar decide o que está configurado e o que falta.

export type PaymentProviderKey =
  | "asaas"
  | "mercadopago"
  | "infinitepay"
  | "stripe"
  | "efi";

export const PAYMENT_PROVIDERS: PaymentProviderKey[] = [
  "asaas",
  "mercadopago",
  "infinitepay",
  "stripe",
  "efi"
];

export const PROVIDER_LABELS: Record<PaymentProviderKey, string> = {
  asaas: "Asaas",
  mercadopago: "Mercado Pago",
  infinitepay: "InfinitePay",
  stripe: "Stripe",
  efi: "Efí (Pix)"
};

// Como o cliente paga em cada gateway (texto exibido nas telas).
export const PROVIDER_METHODS: Record<PaymentProviderKey, string> = {
  asaas: "Pix, boleto ou cartão",
  mercadopago: "Pix, boleto ou cartão",
  infinitepay: "Pix ou cartão",
  stripe: "Cartão de crédito",
  efi: "Pix (QR Code)"
};

export interface GatewayAvailability {
  key: PaymentProviderKey;
  label: string;
  methods: string;
  configured: boolean;
  missing: string[];
  webhookUrl?: string;
}

export interface GatewayCredentials {
  asaasToken: string | null;
  mpToken: string | null;
  stripeKey: string | null;
  infinitepayHandle: string | null;
  infinitepayEnabled: boolean;
  infinitepayRedirectUrl: string | null;
  efiClientId: string | null;
  efiClientSecret: string | null;
  efiPixKey: string | null;
  efiCertExists: boolean;
}

const getGlobalSetting = async (key: string): Promise<string | null> => {
  const setting = await Setting.findOne({ where: { companyId: 1, key } });
  const value = setting?.value ? String(setting.value).trim() : "";
  return value || null;
};

export const getBackendUrl = (): string =>
  String(process.env.BACKEND_URL || "").replace(/\/$/, "");

export const getFrontendUrl = (): string =>
  String(process.env.FRONTEND_URL || "").replace(/\/$/, "");

export const loadGatewayCredentials = async (): Promise<GatewayCredentials> => {
  const [
    asaasToken,
    mpToken,
    stripeKey,
    infinitepayHandle,
    infinitepayEnabledRaw,
    infinitepayRedirectUrl,
    efiClientId,
    efiClientSecret,
    efiPixKey
  ] = await Promise.all([
    getGlobalSetting("asaastoken"),
    getGlobalSetting("mpaccesstoken"),
    getGlobalSetting("stripeprivatekey"),
    getGlobalSetting("infinitepayHandle"),
    getGlobalSetting("infinitepayEnabled"),
    getGlobalSetting("infinitepayRedirectUrl"),
    getGlobalSetting("eficlientid"),
    getGlobalSetting("eficlientsecret"),
    getGlobalSetting("efichavepix")
  ]);

  let efiCertExists = false;
  try {
    efiCertExists = Boolean(gnOptions?.pix_cert) && fs.existsSync(gnOptions.pix_cert);
  } catch (_err) {
    efiCertExists = false;
  }

  return {
    asaasToken,
    mpToken,
    stripeKey,
    infinitepayHandle,
    infinitepayEnabled: infinitepayEnabledRaw === "enabled",
    infinitepayRedirectUrl,
    efiClientId,
    efiClientSecret,
    efiPixKey,
    efiCertExists
  };
};

export const buildGatewayAvailability = (creds: GatewayCredentials): GatewayAvailability[] => {
  const backendUrl = getBackendUrl();
  const list: GatewayAvailability[] = [];

  const push = (key: PaymentProviderKey, missing: string[], webhookPath: string) => {
    list.push({
      key,
      label: PROVIDER_LABELS[key],
      methods: PROVIDER_METHODS[key],
      configured: missing.length === 0,
      missing,
      webhookUrl: backendUrl ? `${backendUrl}${webhookPath}` : undefined
    });
  };

  push("asaas", creds.asaasToken ? [] : ["Token Asaas"], "/subscription/asaaswebhook");
  push(
    "mercadopago",
    creds.mpToken ? [] : ["Access Token do Mercado Pago"],
    "/subscription/mercadopagowebhook"
  );
  push(
    "infinitepay",
    [
      ...(creds.infinitepayHandle ? [] : ["Handle (InfiniteTag)"]),
      ...(creds.infinitepayEnabled ? [] : ["InfinitePay habilitada"])
    ],
    "/webhook/payments/infinitepay"
  );
  push("stripe", creds.stripeKey ? [] : ["Chave privada Stripe"], "/subscription/stripewebhook");
  push(
    "efi",
    [
      ...(creds.efiClientId ? [] : ["Client ID Efí"]),
      ...(creds.efiClientSecret ? [] : ["Client Secret Efí"]),
      ...(creds.efiPixKey ? [] : ["Chave Pix Efí"]),
      ...(creds.efiCertExists ? [] : ["Certificado certificadoEfi.p12 no servidor"])
    ],
    "/subscription/webhook/pix"
  );

  return list;
};

export const resolveAutoProvider = (
  availability: GatewayAvailability[]
): PaymentProviderKey | null => {
  const first = availability.find(item => item.configured);
  return first ? first.key : null;
};

export const isValidProviderChoice = (value: any): boolean =>
  value === "auto" || PAYMENT_PROVIDERS.includes(value);

// Gateway efetivo a partir da escolha ("auto" ou chave).
export const resolveProviderChoice = (
  choice: string | null | undefined,
  availability: GatewayAvailability[]
): PaymentProviderKey | null => {
  const chosen = String(choice || "auto");
  if (chosen === "auto") return resolveAutoProvider(availability);
  return PAYMENT_PROVIDERS.includes(chosen as PaymentProviderKey)
    ? (chosen as PaymentProviderKey)
    : null;
};

export const getGatewayAvailability = async (): Promise<{
  gateways: GatewayAvailability[];
  autoProvider: PaymentProviderKey | null;
  credentials: GatewayCredentials;
}> => {
  const credentials = await loadGatewayCredentials();
  const gateways = buildGatewayAvailability(credentials);
  return { gateways, autoProvider: resolveAutoProvider(gateways), credentials };
};
