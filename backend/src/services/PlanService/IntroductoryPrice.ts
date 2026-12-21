import AppError from "../../errors/AppError";

export const moneyAmount = (raw: any): number => {
  if (!["number", "string"].includes(typeof raw)) return NaN;
  let value = String(raw).trim();
  if (/^[0-9]{1,3}(?:\.[0-9]{3})+,[0-9]{1,2}$/.test(value)) value = value.replace(/\./g, "");
  if (!value || !/^[0-9]+(?:[.,][0-9]{1,2})?$/.test(value)) return NaN;
  return Math.round(Number(value.replace(",", ".")) * 100) / 100;
};

export const normalizeIntroPrice = (raw: any, regular: any, recurrence: any): string | null => {
  if (raw === undefined || raw === null || raw === "") return null;
  const intro = moneyAmount(raw), full = moneyAmount(regular);
  if (String(recurrence || "MENSAL").toUpperCase() !== "MENSAL" || !Number.isFinite(intro) ||
      !Number.isFinite(full) || intro <= 0 || intro >= full || intro > 9999999999.99)
    throw new AppError("Preço do primeiro mês exige plano mensal e valor positivo menor que o preço normal.", 400);
  return intro.toFixed(2);
};

// Enrollment is server-side and immutable for existing companies. Future plan edits
// cannot retroactively enroll a customer or alter the amount already offered.
export const introductorySnapshot = (plan: any): any => {
  if (!plan || plan.firstMonthAmount == null || plan.firstMonthAmount === "") return null;
  const amount = normalizeIntroPrice(plan.firstMonthAmount, plan.amount, plan.recurrence);
  return amount ? { planId: Number(plan.id), amount: Number(amount), regularAmount: moneyAmount(plan.amount) } : null;
};
