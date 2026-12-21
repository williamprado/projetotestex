import axios from "axios";

// Current Asaas payment GET/DELETE contracts, documented at:
// https://docs.asaas.com/reference/recuperar-uma-unica-cobranca
// https://docs.asaas.com/reference/excluir-cobranca
// No redirects or caller-controlled hosts: secrets only reach the same origin
// already used by AsaasChargeService. Network calls happen outside DB locks.
const BASE = "https://api.asaas.com/v3/payments";
type Result = { state: "cancelled" | "blocked" | "uncertain"; providerStatus?: string };
const requestOptions = (token: string, deadline: number) => {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new Error("Cancellation reconciliation time budget exhausted");
  return { headers: { access_token: token, "User-Agent": "WAPainel/1.0", accept: "application/json" }, timeout: Math.min(12000, remaining), maxRedirects: 0 };
};
const request = async (method: "get" | "delete", url: string, token: string, deadline: number, params?: any) => {
  const options = requestOptions(token, deadline);
  const cancellation = axios.CancelToken.source();
  const timer = setTimeout(() => cancellation.cancel("Cancellation reconciliation deadline exceeded"), Math.max(1, deadline - Date.now()));
  try { return await axios[method](url, { ...options, params, cancelToken: cancellation.token }); }
  finally { clearTimeout(timer); }
};
export const cancelAsaasInvoicePayment = async (
  token: string, paymentId: string, invoiceId: number, reconcileOnly = false, expectedLinkId?: string, deadline = Date.now() + 25000
): Promise<Result> => {
  if (!/^pay_[a-zA-Z0-9]+$/.test(paymentId)) return { state: "blocked", providerStatus: "INVALID_PAYMENT_ID" };
  const url = `${BASE}/${encodeURIComponent(paymentId)}`;
  const matches = (payment: any) => payment?.id === paymentId && (expectedLinkId ? payment?.paymentLink === expectedLinkId : payment?.externalReference === `saas_invoice_${invoiceId}`);
  const cancellable = (payment: any) => ["PENDING", "OVERDUE"].includes(payment?.status);
  try {
    const current = (await request("get", url, token, deadline)).data;
    if (!matches(current)) return { state: "blocked", providerStatus: "REFERENCE_MISMATCH" };
    if (!cancellable(current)) return { state: "blocked", providerStatus: String(current.status || "UNKNOWN") };
    if (current.deleted === true) return { state: "cancelled", providerStatus: current.status };
    // Retrying an uncertain operation is read-only, even with another UUID.
    // An operator can finish deletion in Asaas and reconcile it here.
    if (reconcileOnly) return { state: "uncertain", providerStatus: current.status };
    await request("delete", url, token, deadline);
    const after = (await request("get", url, token, deadline)).data;
    if (matches(after) && after.deleted === true && cancellable(after)) return { state: "cancelled", providerStatus: after.status };
    return { state: "uncertain", providerStatus: String(after?.status || "UNKNOWN") };
  } catch (_error) {
    // 404 alone is not proof of deletion: credentials/account mismatches and
    // unconfirmed DELETE responses must never cancel a local invoice.
    return { state: "uncertain" };
  }
};

// No paymentLink filter/child-payments endpoint is documented by Asaas. Use
// documented pagination, then compare paymentLink locally. Complete at most
// 20 pages (2,000 rows); a truncated scan can never mark a local invoice paid
// or cancelled. No credentials or unrelated customer data are persisted.
export const cancelAsaasInvoiceLink = async (
  token: string, linkId: string, invoiceId: number, reconcileOnly = false, deadline = Date.now() + 25000
): Promise<Result> => {
  if (!/^[a-zA-Z0-9_-]{6,100}$/.test(linkId)) return { state: "blocked", providerStatus: "INVALID_LINK_ID" };
  const url = `https://api.asaas.com/v3/paymentLinks/${encodeURIComponent(linkId)}`;
  const matches = (link: any) => link?.id === linkId && (link.externalReference === `saas_invoice_${invoiceId}` || (!link.externalReference && String(link.name || "").includes(`(#${invoiceId})`)));
  try {
    let link = (await request("get", url, token, deadline)).data;
    if (!matches(link)) return { state: "blocked", providerStatus: "LINK_REFERENCE_MISMATCH" };
    if (link.deleted !== true) {
      if (reconcileOnly) return { state: "uncertain", providerStatus: "LINK_STILL_ACTIVE" };
      await request("delete", url, token, deadline);
      link = (await request("get", url, token, deadline)).data;
    }
    if (!matches(link) || link.deleted !== true) return { state: "uncertain", providerStatus: "LINK_DELETE_UNCONFIRMED" };
    const linkedPayments: string[] = [];
    let complete = false;
    for (let page = 0; page < 20; page++) {
      const listing = (await request("get", BASE, token, deadline, { limit: 100, offset: page * 100 })).data;
      if (!Array.isArray(listing?.data) || typeof listing.hasMore !== "boolean") return { state: "uncertain", providerStatus: "PAYMENT_LIST_UNCONFIRMED" };
      for (const payment of listing.data) {
        if (payment?.paymentLink !== linkId) continue;
        if (!["PENDING", "OVERDUE"].includes(payment.status)) return { state: "blocked", providerStatus: String(payment.status || "UNKNOWN") };
        if (!/^pay_[a-zA-Z0-9]+$/.test(String(payment.id || ""))) return { state: "uncertain", providerStatus: "PAYMENT_ID_UNCONFIRMED" };
        linkedPayments.push(payment.id);
      }
      if (listing.hasMore === false) { complete = true; break; }
      if (!listing.data.length) break;
    }
    if (!complete) return { state: "uncertain", providerStatus: "PAYMENT_SCAN_LIMIT" };
    for (const paymentId of Array.from(new Set(linkedPayments))) {
      const result = await cancelAsaasInvoicePayment(token, paymentId, invoiceId, reconcileOnly, linkId, deadline);
      if (result.state !== "cancelled") return result;
    }
    return { state: "cancelled", providerStatus: "LINK_AND_PAYMENTS_DELETED" };
  } catch (_error) {
    return { state: "uncertain" };
  }
};
