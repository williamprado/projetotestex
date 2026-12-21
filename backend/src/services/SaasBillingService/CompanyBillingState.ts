import moment from "moment";
import AppError from "../../errors/AppError";

const dateOnly = (value: any): string | null => {
  if (value === undefined || value === null || value === "") return null;
  const text = value instanceof Date && Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
  return moment(text, "YYYY-MM-DD", true).isValid() ? text : null;
};

// Legacy screens edited expiration_date while billing edited dueDate. Keep an
// already granted future date until an explicit administrative change replaces it.
export const companyAccessDate = (company: any): string | null =>
  [dateOnly(company?.dueDate), dateOnly(company?.expiration_date)].filter(Boolean).sort().pop() || null;

export const hasInvoiceCancellationClaim = (invoice: any): boolean => Boolean(invoice?.paymentMeta?.adminCancellationClaim);

const cycles: Record<string, string> = {
  monthly: "MENSAL", quarterly: "TRIMESTRAL", semiannual: "SEMESTRAL", annual: "ANUAL", unlimited: "ILIMITADO"
};

export const normalizeCompanyBillingUpdate = (company: any, input: any): any => {
  const patch: any = {};
  const changed: string[] = [];
  for (const field of ["dueDate", "expiration_date"]) {
    if (input[field] === undefined) continue;
    const next = dateOnly(input[field]);
    if (!next && input[field] !== null && input[field] !== "") throw new AppError("Data de vencimento inválida.", 400);
    if (next !== dateOnly(company[field])) {
      if (!next && input.billing_cycle !== "unlimited") throw new AppError("Informe uma data de vencimento válida.", 400);
      if (next) changed.push(next);
    }
  }
  if (new Set(changed).size > 1) throw new AppError("As datas de vencimento informadas são divergentes.", 400);
  const selected = changed[0] || companyAccessDate(company);
  if (selected) { patch.dueDate = selected; patch.expiration_date = selected; }

  const cycleChanged = input.billing_cycle !== undefined && input.billing_cycle !== company.billing_cycle;
  const recurrenceChanged = input.recurrence !== undefined && input.recurrence !== company.recurrence;
  const recurrenceCycle = Object.keys(cycles).find(key => cycles[key] === String(input.recurrence || "").toUpperCase());
  if (cycleChanged && !cycles[input.billing_cycle]) throw new AppError("Recorrência inválida.", 400);
  if (recurrenceChanged && !recurrenceCycle) throw new AppError("Recorrência inválida.", 400);
  if (cycleChanged && recurrenceChanged && recurrenceCycle !== input.billing_cycle) throw new AppError("As recorrências informadas são divergentes.", 400);
  // Ordinary edits must not silently replace a legacy ANUAL recurrence with
  // the model's historical monthly default. Only an explicitly changed alias
  // can change the billing cadence.
  const cycle = cycleChanged ? input.billing_cycle : recurrenceChanged ? recurrenceCycle : undefined;
  if (cycle && cycles[cycle]) { patch.billing_cycle = cycle; patch.recurrence = cycles[cycle]; }
  return patch;
};
