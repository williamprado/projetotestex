import AppError from "../../errors/AppError";
import moment from "moment";

const externalReferences = (row: any): boolean => Boolean(row?.paymentExternalId || row?.paymentLink || row?.linkInvoice ||
  row?.stripe_id || row?.txid || row?.pix || row?.boleto || row?.paymentMeta?.pix || row?.paymentMeta?.boleto || row?.paymentMeta?.issuing);
export const hasExternalCharge = (invoice: any): boolean => externalReferences(invoice) ||
  Boolean(Array.isArray(invoice.paymentMeta?.history) && invoice.paymentMeta.history.some(externalReferences));
export const requireReason = (value: any): string => {
  const reason = String(value || "").trim();
  if (reason.length < 5 || reason.length > 500) throw new AppError("Informe uma justificativa entre 5 e 500 caracteres.", 400);
  return reason;
};
export const requireRequestKey = (value: any): string => {
  const key = String(value || "");
  if (!/^[a-zA-Z0-9_-]{8,100}$/.test(key)) throw new AppError("Identificador da operação inválido.", 400);
  return key;
};
export const safePaymentLink = (value: any): string | null => {
  try { const url = new URL(String(value || "")); return url.protocol === "https:" ? url.href : null; } catch { return null; }
};
export const asaasCancellationIds = (invoice: any): string[] => {
  const current = String(invoice.paymentExternalId || "");
  if (invoice.paymentProvider !== "asaas" || !/^[a-zA-Z0-9_-]{6,100}$/.test(current) || invoice.stripe_id || invoice.txid) return [];
  const history = Array.isArray(invoice.paymentMeta?.history) ? invoice.paymentMeta.history : [];
  if (history.some((row: any) => externalReferences(row) && (row.provider !== "asaas" || !/^[a-zA-Z0-9_-]{6,100}$/.test(String(row.paymentExternalId || "")) || row.stripe_id || row.txid))) return [];
  return Array.from(new Set([current, ...history.map((row: any) => String(row.paymentExternalId || "")).filter(Boolean)]));
};
export const cancellationSupported = (invoice: any): "local" | "asaas" | null => {
  if (invoice.status !== "open" || invoice.paymentMeta?.issuing) return null;
  if (!hasExternalCharge(invoice)) return "local";
  // Linked checkouts also require a complete bounded payment reconciliation;
  // deleting only the checkout URL is never sufficient to cancel an invoice.
  return asaasCancellationIds(invoice).length ? "asaas" : null;
};
export const invoiceMessage = (company: any, invoice: any, paymentLink: string | null) => {
  const value = Number(invoice.value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const parsedDate = moment(invoice.dueDate);
  const due = parsedDate.isValid() ? parsedDate.format("DD/MM/YYYY") : "consulte o financeiro";
  return `Olá, ${company.name}! Sua fatura #${invoice.id} (${invoice.detail || "Assinatura"}), no valor de ${value}, vence em ${due}.\n\n${paymentLink ? `Pagamento: ${paymentLink}` : "O link de pagamento será gerado ao confirmar o envio."}\n\nCaso já tenha pago, fale com nossa equipe para conciliação. Obrigado!`;
};
