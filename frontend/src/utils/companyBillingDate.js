import moment from "moment";

// Billing deadlines are civil dates. Converting midnight UTC to the browser's
// timezone can subtract a day and silently change the date on the next save.
export const companyBillingDate = (company) => [company?.dueDate, company?.expiration_date]
  .map(value => value instanceof Date && Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : String(value || "").slice(0, 10))
  .filter(value => moment(value, "YYYY-MM-DD", true).isValid()).sort().pop() || "";

export const companyBillingDateLabel = (company) => {
  if (String(company?.billing_cycle || "").toLowerCase() === "unlimited" ||
    ["ILIMITADO", "UNLIMITED"].includes(String(company?.recurrence || "").toUpperCase())) return "Ilimitado";
  const date = companyBillingDate(company);
  return date ? moment(date, "YYYY-MM-DD", true).format("DD/MM/YYYY") : "-";
};

// Submit both aliases after an explicit edit, including when the selected day
// happens to equal the older legacy alias. Otherwise normalization cannot tell
// that this was an intentional reduction of a previously longer grant.
export const companyBillingFormPayload = (values) => values.id
  ? { ...values, dueDate: values.expiration_date }
  : values;
