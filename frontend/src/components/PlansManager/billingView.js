export const money = value => Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const dateLabel = value => {
  const date = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ""));
  return date ? `${date[3]}/${date[2]}/${date[1]}` : "—";
};
export const invoiceStatus = row => {
  const status = String(row.status || "").toLowerCase();
  if (["paid", "pago", "paga"].includes(status)) return "paid";
  if (["cancelled", "canceled", "cancelado", "cancelada"].includes(status)) return "cancelled";
  if (status === "overdue") return "overdue";
  const today = new Date();
  const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  return String(row.dueDate || "").slice(0, 10) < localDate && row.dueDate ? "overdue" : "open";
};
export const statusLabel = { paid: "Paga", cancelled: "Cancelada", overdue: "Vencida", open: "Em aberto" };
export const isCompanyActive = value => value === true || value === "true" || value === "active";
export const cancellationNeedsReconciliation = row => ["pending", "uncertain"].includes(row?.cancellationState);
export const safePaymentLink = value => {
  try { const parsed = new URL(value); return parsed.protocol === "https:" ? parsed.href : null; } catch (_) { return null; }
};
// Same key is reused when a request has an uncertain result; a new dialog starts a new operation.
export const actionKey = () => {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, value => value.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
};
