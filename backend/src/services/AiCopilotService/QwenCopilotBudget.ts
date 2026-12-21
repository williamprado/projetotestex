export const selectQwenCountTool = (message: string): string | undefined => {
  const text = message.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
  if (/^quantos (tickets|atendimentos) (estao )?(abertos|pendentes)( agora)?[?.!]*$/.test(text)) {
    return "get_ticket_stats";
  }
  if (/^quantos leads (eu )?tenho[?.!]*$/.test(text)) return "get_crm_overview";
  if (/^quantas oportunidades (eu )?tenho (no kanban|em aberto)[?.!]*$/.test(text)) {
    return "get_kanban_opportunities";
  }
};

export const serializeQwenToolResult = (name: string, result: any, countOnly: boolean): string => {
  if (countOnly && result && !result.error) {
    switch (name) {
      case "get_ticket_stats":
        return JSON.stringify({ abertos: result.ticketsOpenNow, pendentes: result.ticketsPendingNow });
      case "get_crm_overview":
        return JSON.stringify({ totalLeads: result.totalLeads });
      case "get_kanban_opportunities":
        return JSON.stringify({ totalNoQuadro: result.totalNoQuadro, abertas: result.abertas });
    }
  }

  const serialized = JSON.stringify(result ?? null);
  if (!name.startsWith("get_") || Buffer.byteLength(serialized, "utf8") <= 1000) return serialized;

  // Keep top-level aggregates and complete rows. Mark partial data explicitly.
  const entries = Array.isArray(result) ? [["items", result] as const] : Object.entries(result);
  const preview: Record<string, unknown> = { resultadoParcial: true };
  for (const [key, value] of entries) {
    const item = Array.isArray(value) ? { totalItensRetornados: value.length, amostra: value.slice(0, 2) } : value;
    const candidate = { ...preview, [key]: item };
    if (Buffer.byteLength(JSON.stringify(candidate), "utf8") <= 1000) {
      Object.defineProperty(preview, key, { value: item, enumerable: true });
    }
  }
  return JSON.stringify(preview);
};
