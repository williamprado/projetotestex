/** A structured action result is the only evidence used in these responses. */
export const voiceActionResponse = (turn: any, result: any, safeMode: boolean): string => {
  if (safeMode) return "Esta é uma simulação. A ação solicitada não foi executada.";
  if (result?.success !== true) return "Não consegui confirmar essa ação. Consulte nossa equipe antes de solicitar novamente.";

  if (turn?.appointment) {
    const id = Number(result.appointmentId);
    return Number.isSafeInteger(id) && id > 0
      ? "O compromisso foi registrado na agenda."
      : "Não consegui confirmar essa ação. Consulte nossa equipe antes de solicitar novamente.";
  }

  if (turn?.handoff && !turn?.crm?.toolName) return "Registrei o pedido de atendimento humano. A transferência da chamada não foi confirmada.";

  switch (turn?.crm?.toolName) {
    case "list_professionals": {
      if (!Array.isArray(result.professionals)) return "Consultei a equipe, mas não consegui confirmar os profissionais disponíveis.";
      const names = result.professionals.slice(0, 5).map((p: any) => typeof p?.nome === "string" ? p.nome.replace(/[\x00-\x1f\x7f]/g, " ").trim().slice(0, 100) : "").filter(Boolean);
      return names.length ? `Encontrei os seguintes profissionais: ${names.join(", ")}.` : "Não encontrei profissionais para os critérios informados.";
    }
    case "list_agendas": {
      const names = Array.isArray(result.agendas)
        ? result.agendas.slice(0, 5).map((a: any) => typeof a?.nome === "string" ? a.nome.replace(/[\x00-\x1f\x7f]/g, " ").trim().slice(0, 60) : "").filter(Boolean)
        : [];
      return names.length ? `Encontrei estas agendas: ${names.join(", ")}.` : "Não encontrei agendas disponíveis.";
    }
    case "list_appointments": return Array.isArray(result.compromissos) && result.compromissos.length
      ? `Há ${result.compromissos.length} compromisso(s) nesse período.`
      : "Está livre nesse período.";
    case "create_appointment": return result?.compromisso?.meetLink || result?.message
      ? "O compromisso foi registrado na agenda e o convite foi enviado."
      : "Não consegui confirmar essa ação. Consulte nossa equipe antes de solicitar novamente.";
    case "get_crm_context": return "Consultei as informações, mas não consigo apresentá-las nesta chamada. Nossa equipe pode ajudar.";
    case "move_crm_stage":
    case "set_crm_outcome":
    case "update_crm_opportunity": return "A atualização solicitada foi registrada.";
    // A CRM handoff does not prove a live audio transfer.
    case "request_human_handoff": return "Registrei o pedido de atendimento humano. A transferência da chamada não foi confirmada.";
    default: return "Não consegui confirmar essa ação. Consulte nossa equipe antes de solicitar novamente.";
  }
};
