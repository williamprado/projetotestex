import moment from "moment";

// Access and debt are separate facts. Only the current company DTO is used;
// a future expiry must never reactivate an explicitly disabled company.
export const subscriptionAccessActive = (company, user = {}) => {
  if (user.super === true || user.profile === "super") return true;
  if (company?.status !== true) return false;
  if (String(company.billing_cycle || "").toLowerCase() === "unlimited" ||
    ["ILIMITADO", "UNLIMITED"].includes(String(company.recurrence || "").toUpperCase())) return true;
  const dates = [company.dueDate, company.expiration_date]
    .filter(value => value && moment(value).isValid()).map(value => moment(value));
  return !dates.length || !moment.max(dates).isBefore(moment(), "day");
};
