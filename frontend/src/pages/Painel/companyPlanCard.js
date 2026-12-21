import moment from "moment";

// The subscription expiry is persisted by billing, never inferred from account
// creation + one recurrence (which becomes stale after the first renewal).
export const companyPlanCard = (data, fallback = {}) => {
  const recurrence = data.recurrence || data.plan?.recurrence || fallback.recurrence || "MENSAL";
  const rawStart = data.createdAt || fallback.createdAt;
  let start = rawStart && moment(rawStart).isValid() ? moment(rawStart) : null;
  const trial = Boolean(data.plan?.trial);
  const trialDays = Number(data.plan?.trialDays) || 0;
  const trialEnd = trial && start ? start.clone().add(trialDays, "day") : null;
  if (trialEnd) start = trialEnd.clone();
  const dates = source => [source.dueDate, source.expiration_date]
    .filter(value => value && moment(value).isValid()).map(value => moment(value));
  const candidates = dates(data);
  const effectiveDates = candidates.length ? candidates : dates(fallback);
  const due = effectiveDates.length ? moment.max(effectiveDates) : null;
  return {
    planName: data.plan?.name || "Plano não definido",
    startDate: start ? start.toISOString() : null,
    dueDate: due ? due.toISOString() : null,
    recurrence, trial, trialDays,
    trialEndDate: trialEnd ? trialEnd.toISOString() : null
  };
};
