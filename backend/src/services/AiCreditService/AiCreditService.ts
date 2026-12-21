import Company from "../../models/Company";
import { lockedCredits } from "./LockedCreditService";

export interface CreditInfo {
  allowed: number;
  used: number;
  remaining: number;
  purchased: number;
  hasCredits: boolean;
}

export const getCreditInfo = (companyId: number): Promise<CreditInfo> => lockedCredits(companyId);

export const consumeCredit = async (companyId: number, amount = 1): Promise<void> => {
  await lockedCredits(companyId, amount);
};

// Credita saldo comprado (webhook de pagamento da loja de créditos).
export const addPurchasedCredits = async (
  companyId: number,
  credits: number
): Promise<void> => {
  const qty = Math.max(0, Math.floor(credits));
  if (!qty) return;
  await Company.increment("aiCreditsPurchased", {
    by: qty,
    where: { id: companyId },
  });
};
