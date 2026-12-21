import Company from "../../models/Company";
import Plan from "../../models/Plan";
import moment from "moment";
import AppError from "../../errors/AppError";

// Serialize daily reset and debit on the same company row, including purchased balance.
export async function lockedCredits(companyId: number, amount = 0): Promise<any> {
  if (!Number.isSafeInteger(companyId) || companyId < 1 || !Number.isSafeInteger(amount) || amount < 0)
    throw new AppError("Operação de créditos inválida.", 400);
  return Company.sequelize.transaction(async transaction => {
    const company = await Company.findByPk(companyId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!company) throw new AppError("Empresa não encontrada.", 404);
    const plan = company.planId ? await Plan.findByPk(company.planId, { transaction }) : null;
    const today = moment().format("YYYY-MM-DD");
    const allowed = plan?.aiDailyCredits ?? (plan as any)?.aiCredits ?? 0;
    let used = company.aiCreditsLastReset === today ? (company.aiCreditsUsed || 0) : 0;
    let purchased = company.aiCreditsPurchased || 0;
    const remaining = Math.max(0, allowed - used);
    if (amount && allowed > 0 && remaining + purchased < amount) throw new AppError("NO_CREDITS", 402);
    if (amount) {
      const daily = allowed === 0 ? amount : Math.min(amount, remaining);
      used += daily;
      purchased -= amount - daily;
    }
    if (amount || company.aiCreditsLastReset !== today)
      await company.update({ aiCreditsUsed: used, aiCreditsPurchased: purchased, aiCreditsLastReset: today }, { transaction });
    return { allowed, used, purchased, remaining: allowed === 0 ? 0 : Math.max(0, allowed - used) + purchased,
      hasCredits: allowed === 0 || Math.max(0, allowed - used) + purchased > 0 };
  });
}
