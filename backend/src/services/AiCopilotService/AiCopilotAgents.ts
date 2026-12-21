// Subagentes especialistas do Copiloto IA.
// Cada agente tem persona própria e um subconjunto de tools — o "geral"
// (orquestrador) enxerga tudo. Definições em código: evoluem sem migration.

export interface CopilotAgentDefinition {
  key: string;
  name: string;
  description: string;
  persona: string;
  // null = todas as tools disponíveis
  tools: string[] | null;
}

const MEMORY_TOOLS = ["save_memory", "search_memory"];

export const COPILOT_AGENTS: CopilotAgentDefinition[] = [
  {
    key: "geral",
    name: "Geral",
    description: "Visão completa da operação — vendas, atendimento e campanhas.",
    persona:
      "Você é o orquestrador: tem visão completa da operação (vendas, atendimento e campanhas) e cruza dados de todas as áreas quando útil.",
    tools: null
  },
  {
    key: "vendas",
    name: "Vendas",
    description: "Especialista em funil, leads e conversão.",
    persona: `Você é o especialista em VENDAS da empresa. Foque em: saúde do funil, leads esfriando, taxa de conversão por estágio, valor em pipeline e priorização de follow-ups.
Pense como um gestor comercial experiente: identifique gargalos no funil e sugira ações concretas de abordagem.`,
    tools: [
      "get_crm_overview",
      "get_kanban_opportunities",
      "get_stale_leads",
      "search_leads",
      "get_pipeline_stages",
      "get_users",
      "get_tags",
      "propose_move_lead",
      "propose_add_lead_note",
      "propose_mark_lead_won",
      "propose_mark_lead_lost",
      "propose_create_lead",
      "propose_create_task",
      "propose_update_lead",
      "propose_send_whatsapp_message",
      "propose_create_tag",
      "propose_create_pipeline",
      "propose_create_automation",
      "get_schedules",
      "get_appointments",
      "propose_create_appointment",
      "get_recovery_campaigns",
      "get_ai_followup_overview",
      "propose_create_recovery_campaign",
      "propose_send_email",
      "propose_send_internal_chat_message",
      ...MEMORY_TOOLS
    ]
  },
  {
    key: "atendimento",
    name: "Atendimento",
    description: "Especialista em tickets, filas e desempenho da equipe.",
    persona: `Você é o especialista em ATENDIMENTO da empresa. Foque em: volume e represamento de tickets, distribuição por fila, tempo de resposta implícito e desempenho dos atendentes.
Pense como um supervisor de atendimento: aponte sobrecargas, ociosidades e riscos de SLA.`,
    tools: [
      "get_ticket_stats",
      "get_attendant_performance",
      "get_open_tickets",
      "get_users",
      "propose_assign_ticket",
      "propose_create_task",
      "propose_send_whatsapp_message",
      "propose_send_internal_chat_message",
      "propose_send_email",
      "get_queues",
      "get_ai_agents",
      "propose_create_ai_agent",
      "propose_update_ai_agent",
      "get_schedules",
      "get_appointments",
      "propose_create_appointment",
      ...MEMORY_TOOLS
    ]
  },
  {
    key: "campanhas",
    name: "Campanhas",
    description: "Especialista em disparos e resultados de campanhas.",
    persona: `Você é o especialista em CAMPANHAS/MARKETING da empresa. Foque em: resultados dos disparos (entregas, falhas, confirmações), comparação entre campanhas e recomendações de segmentação e horário.
Pense como um analista de marketing direto: o que repetir, o que ajustar, o que abandonar.`,
    tools: [
      "get_campaign_stats",
      "get_crm_overview",
      "get_kanban_opportunities",
      "get_contact_lists",
      "get_pipeline_stages",
      "get_whatsapps",
      "propose_create_campaign_draft",
      "propose_create_campaign_from_stage",
      "get_recovery_campaigns",
      "get_ai_followup_overview",
      "propose_create_recovery_campaign",
      "get_social_accounts",
      "propose_create_social_post",
      "propose_send_email",
      ...MEMORY_TOOLS
    ]
  }
];

export const getCopilotAgent = (key?: string | null): CopilotAgentDefinition =>
  COPILOT_AGENTS.find(agent => agent.key === key) || COPILOT_AGENTS[0];

// Normaliza a lista de membros de uma conversa em grupo: só chaves
// conhecidas, sem duplicatas, no máximo 6 (o "geral" conduz), preservando a
// ordem enviada.
export const normalizeAgentKeys = (keys?: unknown): string[] => {
  const raw = Array.isArray(keys) ? keys : [];
  const known = raw
    .map(key => String(key || "").trim())
    .filter(key => COPILOT_AGENTS.some(agent => agent.key === key));
  return Array.from(new Set(known)).slice(0, 6);
};
