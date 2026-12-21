import { getIO } from "../../libs/socket";

// Invalidation only: clients fetch their authorized subscription again. Never
// broadcast a Company instance (credentials/settings may be attached to it).
// Call after the database transaction has committed, not from inside it.
export const notifySubscriptionChanged = (companyId: number, reason: string): void => {
  if (!Number.isSafeInteger(companyId) || companyId <= 0) return;
  try {
    getIO().of(String(companyId)).emit(`company-${companyId}-subscription`, {
      companyId, reason
    });
  } catch (_error) {
    // Socket initialization/outages must not turn a committed change into an
    // apparent failure. Focus/reconnect refresh remains the recovery path.
  }
};
