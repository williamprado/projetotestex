import ListProfissionaisService from "../ProfissionalService/ListProfissionaisService";

export interface ListAgentProfessionalsArgs {
  service_name?: unknown;
  weekday?: unknown;
  only_active?: unknown;
  limit?: unknown;
}

/** Read-only, tenant-scoped professional directory exposed to agent channels. */
const listAgentProfessionals = async (companyId: number, args: ListAgentProfessionalsArgs) => {
  const professionals = await ListProfissionaisService({ companyId });
  const normalizedService = typeof args.service_name === "string" ? args.service_name.toLowerCase() : "";
  const normalizedWeekday = typeof args.weekday === "string" ? args.weekday.toLowerCase() : "";
  const onlyActive = Boolean(args.only_active);
  const limit = Math.min(Math.max(Number(args.limit) || 15, 1), 50);

  const filtered = professionals
    .filter(professional => {
      if (onlyActive && professional.ativo === false) return false;
      if (normalizedService) {
        const services = Array.isArray(professional.servicos) ? professional.servicos : [];
        const hasService = services.some((service: any) => {
          if (!service) return false;
          const name = typeof service === "string" ? service : service.nome;
          return typeof name === "string" && name.toLowerCase().includes(normalizedService);
        });
        if (!hasService) return false;
      }
      if (normalizedWeekday) {
        const schedule = Array.isArray(professional.agenda) ? professional.agenda : [];
        if (!schedule.some((item: any) => typeof item?.dia === "string" && item.dia.toLowerCase() === normalizedWeekday)) return false;
      }
      return true;
    })
    .slice(0, limit)
    .map(professional => ({
      id: professional.id,
      nome: professional.nome,
      ativo: professional.ativo,
      servicos: Array.isArray(professional.servicos)
        ? professional.servicos.map((service: any) => ({
            nome: typeof service === "string" ? service : service?.nome,
            valorOriginal: service?.valorOriginal ?? null,
            valorComDesconto: service?.valorComDesconto ?? null,
            possuiDesconto: service?.possuiDesconto ?? false
          }))
        : [],
      agenda: Array.isArray(professional.agenda)
        ? professional.agenda.map((item: any) => ({
            dia: item?.dia || null,
            inicio: item?.inicio || item?.horarios || null,
            fim: item?.fim || null,
            almocoInicio: item?.almocoInicio || null,
            almocoFim: item?.almocoFim || null,
            duracaoAtendimento: (item?.duracaoAtendimento ?? item?.duracao) || null
          }))
        : [],
    }));

  return {
    success: true,
    professionals: filtered,
    total: filtered.length,
    filters: {
      service_name: normalizedService || undefined,
      weekday: normalizedWeekday || undefined,
      only_active: onlyActive || undefined
    }
  };
};

export default listAgentProfessionals;
