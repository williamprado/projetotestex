import AppError from "../../errors/AppError";

const profileFields = ["name", "phone", "email", "password", "document", "paymentMethod"];
const commercialFields = ["status", "planId", "campaignsEnabled", "dueDate", "recurrence", "expiration_date", "billing_cycle"];
const comparable = (key: string, value: any): string => {
  if (["dueDate", "expiration_date"].includes(key)) {
    if (!value) return "";
    return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
  }
  return String(value ?? "");
};

// Only the database-backed Super Admin may change subscription/access fields.
// Ordinary admins can still save their own company profile; echoed commercial
// values from old forms are ignored, while attempted commercial changes fail.
export const companyUpdatePayload = (actor: any, target: any, body: any): any => {
  if (!actor || (actor.super !== true && (actor.profile !== "admin" || Number(actor.companyId) !== Number(target.id)))) {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }
  if (actor.super !== true) {
    for (const key of commercialFields) {
      if (Object.prototype.hasOwnProperty.call(body, key) && comparable(key, body[key]) !== comparable(key, target[key])) {
        throw new AppError("Somente o superadmin pode alterar o plano, acesso ou vencimento.", 403);
      }
    }
  }
  const allowed = actor.super === true ? [...profileFields, ...commercialFields] : profileFields;
  return Object.fromEntries(allowed.filter(key => Object.prototype.hasOwnProperty.call(body, key) && !(key === "password" && body[key] === "")).map(key => [key, body[key]]));
};
