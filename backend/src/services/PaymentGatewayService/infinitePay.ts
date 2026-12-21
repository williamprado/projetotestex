import axios from "axios";
import AppError from "../../errors/AppError";
import logger from "../../utils/logger";

// InfinitePay (Checkout Integrado) — https://www.infinitepay.io/checkout-documentacao
// PARTICULARIDADE: não usa API token/secret; a conta é identificada só pelo
// HANDLE (InfiniteTag, sem o $). Valores SEMPRE em centavos na borda da API.

const INFINITEPAY_BASE_URL = "https://api.checkout.infinitepay.io";

export interface InfinitePayCustomer {
  name?: string;
  email?: string;
  phone_number?: string;
}

export interface CreateInfinitePayLinkParams {
  handle: string;
  amountCents: number;
  description: string;
  orderNsu?: string;
  redirectUrl?: string;
  webhookUrl?: string;
  customer?: InfinitePayCustomer;
}

export interface InfinitePayLinkResult {
  url: string;
  slug: string | null;
}

const normalizeHandle = (handle: string): string =>
  String(handle || "").trim().replace(/^\$/, "");

// Último segmento do caminho da URL, sem query string nem hash. Devolve null
// se não houver segmento ou se o valor for grande demais para ser um slug.
export const extractSlugFromUrl = (url: string): string | null => {
  if (!url) return null;
  let pathname = "";
  try {
    pathname = new URL(url).pathname;
  } catch (_err) {
    pathname = String(url).split("?")[0].split("#")[0];
  }
  const last = pathname.split("/").filter(Boolean).pop() || "";
  if (!last || last.length > 255) return null;
  return last;
};

const sanitize = (payload: Record<string, any>) => {
  const copy: Record<string, any> = {};
  Object.entries(payload).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      copy[key] = value;
    }
  });
  return copy;
};

export const createInfinitePayLink = async ({
  handle,
  amountCents,
  description,
  orderNsu,
  redirectUrl,
  webhookUrl,
  customer
}: CreateInfinitePayLinkParams): Promise<InfinitePayLinkResult> => {
  const cleanHandle = normalizeHandle(handle);
  if (!cleanHandle) {
    throw new AppError("Handle (InfiniteTag) da InfinitePay não configurado.", 400);
  }
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new AppError("Valor inválido para cobrança InfinitePay.", 400);
  }

  const payload = sanitize({
    handle: cleanHandle,
    order_nsu: orderNsu,
    redirect_url: redirectUrl,
    webhook_url: webhookUrl,
    customer: customer ? sanitize(customer) : undefined,
    items: [
      {
        quantity: 1,
        price: amountCents,
        description: description || "Pagamento"
      }
    ]
  });

  try {
    const { data } = await axios.post(`${INFINITEPAY_BASE_URL}/links`, payload, {
      headers: { "Content-Type": "application/json" },
      timeout: 30000
    });

    const url: string =
      data?.url || data?.link || data?.payment_url || data?.checkout_url || "";
    if (!url) {
      throw new AppError("InfinitePay não retornou o link de pagamento.", 502);
    }

    // slug pode vir no corpo ou embutido no fim da URL do checkout.
    // A URL pode trazer parâmetros (?lenc=...) com centenas de caracteres;
    // só o último segmento do caminho é o slug.
    const slug: string | null =
      data?.slug || data?.invoice_slug || extractSlugFromUrl(url);

    return { url, slug };
  } catch (error: any) {
    if (error instanceof AppError) throw error;
    const status = error?.response?.status || 500;
    const message =
      error?.response?.data?.message ||
      error?.response?.data?.error ||
      error?.message ||
      "Erro desconhecido na InfinitePay";
    logger.error(`[InfinitePay] falha ao criar link: ${message}`);
    throw new AppError(`[InfinitePay] ${message}`, status);
  }
};

export interface InfinitePayCheckParams {
  handle: string;
  orderNsu?: string;
  transactionNsu?: string;
  slug?: string;
}

export interface InfinitePayCheckResult {
  success: boolean;
  paid: boolean;
  amount?: number;
  paidAmount?: number;
  installments?: number;
  captureMethod?: string;
}

// Consulta ativa de status — fallback quando o webhook não chegar.
export const checkInfinitePayPayment = async ({
  handle,
  orderNsu,
  transactionNsu,
  slug
}: InfinitePayCheckParams): Promise<InfinitePayCheckResult> => {
  const cleanHandle = normalizeHandle(handle);
  if (!cleanHandle) {
    throw new AppError("Handle (InfiniteTag) da InfinitePay não configurado.", 400);
  }

  try {
    const { data } = await axios.post(
      `${INFINITEPAY_BASE_URL}/payment_check`,
      sanitize({
        handle: cleanHandle,
        order_nsu: orderNsu,
        transaction_nsu: transactionNsu,
        slug
      }),
      { headers: { "Content-Type": "application/json" }, timeout: 30000 }
    );

    return {
      success: Boolean(data?.success),
      paid: Boolean(data?.paid),
      amount: data?.amount,
      paidAmount: data?.paid_amount,
      installments: data?.installments,
      captureMethod: data?.capture_method
    };
  } catch (error: any) {
    const status = error?.response?.status || 500;
    const message =
      error?.response?.data?.message || error?.message || "Erro na consulta InfinitePay";
    logger.warn(`[InfinitePay] payment_check falhou: ${message}`);
    throw new AppError(`[InfinitePay] ${message}`, status);
  }
};

export const toCents = (value: number | string): number =>
  Math.round(Number(value || 0) * 100);
