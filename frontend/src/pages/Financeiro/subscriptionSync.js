export const subscriptionStatusInfo = (planStatus, daysToDue) => {
  if (planStatus === "inactive") return { label: "Assinatura inativa", color: "#ef4444" };
  if (planStatus === "overdue") return { label: Number.isFinite(daysToDue) ? `Vencido há ${Math.abs(daysToDue)} dia(s)` : "Assinatura vencida", color: "#ef4444" };
  if (planStatus === "due_soon") return { label: daysToDue === 0 ? "Vence hoje" : Number.isFinite(daysToDue) ? `Vence em ${daysToDue} dia(s)` : "Próximo do vencimento", color: "#f59e0b" };
  if (["active", "trial"].includes(planStatus)) return { label: "Ativo", color: "#22c55e" };
  return { label: "Situação indisponível", color: "#64748b" };
};
