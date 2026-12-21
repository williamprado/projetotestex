import axios from "axios";
import moment from "moment";
import Company from "../../models/Company";
import Setting from "../../models/Setting";
import logger from "../../utils/logger";

// Cobrança direta no Asaas (POST /v3/payments) para o SaaS (faturas do
// Meu Plano e loja de créditos). Diferente do link de pagamento, a cobrança
// direta devolve o QR Code Pix e a linha digitável do boleto, que o cliente
// paga dentro do sistema sem sair para a página do gateway. Exige cliente
// cadastrado no Asaas com CPF/CNPJ: sem documento na empresa, quem chama
// deve cair no link de pagamento.

const ASAAS_BASE_URL = "https://api.asaas.com/v3";
const CUSTOMER_SETTING_KEY = "asaasSaasCustomerId";

export interface AsaasPixInfo {
  qrcode: string;
  imagemQrcode: string;
  txid: string;
  expiresAt: string;
}

export interface AsaasBoletoInfo {
  identificationField: string | null;
  barCode: string | null;
  bankSlipUrl: string | null;
  dueDate: string | null;
}

export interface AsaasDirectCharge {
  paymentId: string;
  invoiceUrl: string | null;
  pix: AsaasPixInfo | null;
  boleto: AsaasBoletoInfo | null;
}

const headersFor = (token: string) => ({
  "Content-Type": "application/json",
  access_token: token
});

const onlyDigits = (value: any): string => String(value || "").replace(/\D/g, "");

export const companyHasDocument = (company: Company): boolean => {
  const digits = onlyDigits(company.document);
  return digits.length === 11 || digits.length === 14;
};

const extractAsaasError = (error: any): string =>
  error?.response?.data?.errors?.[0]?.description ||
  error?.response?.data?.message ||
  error?.message ||
  "Erro desconhecido no Asaas";

// Cliente Asaas da empresa (SaaS). Id guardado em Settings da própria empresa.
export const ensureAsaasCustomer = async (
  company: Company,
  token: string
): Promise<string | null> => {
  if (!companyHasDocument(company)) return null;

  const setting = await Setting.findOne({
    where: { companyId: company.id, key: CUSTOMER_SETTING_KEY }
  });

  const payload: Record<string, any> = {
    name: company.name,
    cpfCnpj: onlyDigits(company.document),
    email: company.email || undefined,
    mobilePhone: onlyDigits(company.phone) || undefined,
    externalReference: `company_${company.id}`,
    notificationDisabled: false
  };
  Object.keys(payload).forEach(key => {
    if (payload[key] === undefined || payload[key] === "") delete payload[key];
  });

  if (setting?.value) {
    try {
      await axios.put(`${ASAAS_BASE_URL}/customers/${setting.value}`, payload, {
        headers: headersFor(token),
        timeout: 20000
      });
      return setting.value;
    } catch (error: any) {
      if (error?.response?.status !== 404) {
        logger.warn(`[AsaasSaaS] atualização do cliente falhou: ${extractAsaasError(error)}`);
        return setting.value;
      }
    }
  }

  // Procura por CPF/CNPJ antes de criar, para não duplicar cliente no Asaas.
  try {
    const search = await axios.get(
      `${ASAAS_BASE_URL}/customers?cpfCnpj=${payload.cpfCnpj}&limit=1`,
      { headers: headersFor(token), timeout: 20000 }
    );
    const found = search.data?.data?.[0]?.id;
    if (found) {
      await Setting.upsert({ companyId: company.id, key: CUSTOMER_SETTING_KEY, value: found } as any);
      return found;
    }
  } catch (error: any) {
    logger.debug(`[AsaasSaaS] busca de cliente falhou: ${extractAsaasError(error)}`);
  }

  const response = await axios.post(`${ASAAS_BASE_URL}/customers`, payload, {
    headers: headersFor(token),
    timeout: 20000
  });
  const customerId = response.data?.id;
  if (!customerId) return null;

  await Setting.upsert({ companyId: company.id, key: CUSTOMER_SETTING_KEY, value: customerId } as any);
  return customerId;
};

const fetchPix = async (token: string, paymentId: string): Promise<AsaasPixInfo | null> => {
  try {
    const { data } = await axios.get(`${ASAAS_BASE_URL}/payments/${paymentId}/pixQrCode`, {
      headers: headersFor(token),
      timeout: 20000
    });
    const payload = data?.payload || data?.copyAndPaste || null;
    if (!payload) return null;
    const image = data?.encodedImage
      ? String(data.encodedImage).startsWith("data:")
        ? String(data.encodedImage)
        : `data:image/png;base64,${data.encodedImage}`
      : "";
    return {
      qrcode: payload,
      imagemQrcode: image,
      txid: paymentId,
      expiresAt: data?.expirationDate
        ? moment(data.expirationDate).toISOString()
        : moment().add(1, "day").toISOString()
    };
  } catch (error: any) {
    // Conta sem Pix habilitado devolve erro: o cliente ainda tem boleto/cartão.
    logger.debug(`[AsaasSaaS] QR Pix indisponível para ${paymentId}: ${extractAsaasError(error)}`);
    return null;
  }
};

const fetchBoleto = async (
  token: string,
  paymentId: string,
  bankSlipUrl: string | null,
  dueDate: string | null
): Promise<AsaasBoletoInfo | null> => {
  try {
    const { data } = await axios.get(`${ASAAS_BASE_URL}/payments/${paymentId}/identificationField`, {
      headers: headersFor(token),
      timeout: 20000
    });
    const identificationField = data?.identificationField || data?.digitableLine || null;
    if (!identificationField && !bankSlipUrl) return null;
    return {
      identificationField,
      barCode: data?.barCode || data?.barcodeNumber || null,
      bankSlipUrl,
      dueDate
    };
  } catch (error: any) {
    logger.debug(`[AsaasSaaS] linha digitável indisponível para ${paymentId}: ${extractAsaasError(error)}`);
    return bankSlipUrl ? { identificationField: null, barCode: null, bankSlipUrl, dueDate } : null;
  }
};

// Cria a cobrança e busca Pix e boleto. dueDate nunca no passado (o Asaas
// recusa), então fatura vencida vira cobrança com vencimento hoje.
export const createAsaasDirectCharge = async ({
  token,
  customerId,
  value,
  dueDate,
  description,
  externalReference
}: {
  token: string;
  customerId: string;
  value: number;
  dueDate: string | Date | null;
  description: string;
  externalReference: string;
}): Promise<AsaasDirectCharge> => {
  const today = moment().startOf("day");
  const due = dueDate && moment(dueDate).isValid() ? moment(dueDate).startOf("day") : today;
  const effectiveDue = (due.isBefore(today) ? today : due).format("YYYY-MM-DD");

  let payment: any;
  try {
    const response = await axios.post(
      `${ASAAS_BASE_URL}/payments`,
      {
        customer: customerId,
        billingType: "UNDEFINED",
        value: Math.round(Number(value) * 100) / 100,
        dueDate: effectiveDue,
        description,
        externalReference
      },
      { headers: headersFor(token), timeout: 30000 }
    );
    payment = response.data;
  } catch (error: any) {
    throw new Error(`[Asaas] ${extractAsaasError(error)}`);
  }

  const paymentId = String(payment?.id || "");
  if (!paymentId) {
    throw new Error("[Asaas] cobrança criada sem id.");
  }

  const [pix, boleto] = await Promise.all([
    fetchPix(token, paymentId),
    fetchBoleto(token, paymentId, payment?.bankSlipUrl || null, effectiveDue)
  ]);

  return {
    paymentId,
    invoiceUrl: payment?.invoiceUrl || payment?.bankSlipUrl || null,
    pix,
    boleto
  };
};

// Cancela a cobrança anterior no Asaas (2ª via). Best-effort.
export const deleteAsaasCharge = async (token: string, paymentId: string): Promise<void> => {
  try {
    await axios.delete(`${ASAAS_BASE_URL}/payments/${paymentId}`, {
      headers: headersFor(token),
      timeout: 15000
    });
  } catch (error: any) {
    logger.debug(`[AsaasSaaS] não foi possível cancelar ${paymentId}: ${extractAsaasError(error)}`);
  }
};
