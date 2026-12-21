export const TOOL_CATALOG = [
  {
    value: "send_product",
    title: "Enviar produto",
    description: "Envia cards de produtos cadastrados."
  },
  {
    value: "execute_tool",
    title: "Executar integração externa",
    description: "Acessa ferramentas conectadas por APIs externas."
  },
  {
    value: "like_message",
    title: "Curtir mensagem",
    description: "Reage à mensagem do cliente com um emoji."
  },
  {
    value: "send_contact_file",
    title: "Enviar arquivo do contato",
    description: "Compartilha arquivos armazenados no contato."
  },
  {
    value: "send_emoji",
    title: "Enviar emoji",
    description: "Responde rapidamente com emojis pré-definidos."
  },
  {
    value: "get_company_schedule",
    title: "Horário da empresa",
    description: "Consulta o horário de funcionamento cadastrado."
  },
  {
    value: "get_contact_schedules",
    title: "Listar mensagens programadas",
    description: "No chat, consulta mensagens programadas para o contato; não lista compromissos."
  },
  {
    value: "create_contact_schedule",
    title: "Programar mensagem / compromisso por voz",
    description: "No chat, programa uma mensagem; na voz, autoriza criar compromisso na agenda."
  },
  {
    value: "update_contact_schedule",
    title: "Atualizar mensagem programada",
    description: "No chat, altera uma mensagem programada; não altera compromissos."
  },
  {
    value: "get_contact_info",
    title: "Ver dados do contato",
    description: "Retorna informações armazenadas do cliente."
  },
  {
    value: "update_contact_info",
    title: "Atualizar contato",
    description: "Edita campos do cadastro do contato."
  },
  {
    value: "format_message",
    title: "Formatar mensagem",
    description: "Aplica variáveis e formatação avançada."
  },
  {
    value: "execute_command",
    title: "Executar comando (Typebot)",
    description: "Executa transferências, tags e encerramentos via JSON (# { \"queueId\":\"5\" })."
  },
  {
    value: "call_prompt_agent",
    title: "Chamar outro prompt",
    description: "Encadeia prompts diferentes como sub-agentes."
  },
  {
    value: "list_professionals",
    title: "Listar profissionais",
    description: "Consulta os profissionais e horários disponíveis."
  },
  {
    value: "list_agendas",
    title: "Listar agendas",
    description: "Lista as agendas de compromissos (id, nome, responsável) para usar em agendamentos."
  },
  {
    value: "list_appointments",
    title: "Consultar compromissos",
    description: "Lista compromissos reais da agenda em um intervalo; use antes de confirmar horário para evitar conflito."
  },
  {
    value: "create_appointment",
    title: "Criar compromisso na agenda",
    description: "Cria o compromisso real com Google Meet e convite por e-mail; exige data e hora confirmadas pelo cliente."
  },
  {
    value: "get_asaas_second_copy",
    title: "Segunda via Asaas",
    description: "Consulta boleto/PIX direto no Asaas usando apenas o CPF informado."
  },
  // Funil de vendas. É o que separa um atendente automático de um vendedor: o
  // agente passa a ler onde o cliente está, mover o card, registrar a venda e
  // chamar um humano quando chega ao limite.
  {
    value: "get_crm_context",
    title: "Ler o funil",
    description:
      "O agente consulta em que estágio o cliente está, o valor do negócio e o histórico do card antes de decidir o próximo passo."
  },
  {
    value: "move_crm_stage",
    title: "Mover no funil",
    description:
      "O agente move o card de estágio quando a conversa avança, sempre com o motivo registrado no histórico."
  },
  {
    value: "update_crm_opportunity",
    title: "Registrar interesse e valor",
    description:
      "O agente anota o que o cliente quer comprar, por quanto e o quanto ele está quente (frio, morno, quente)."
  },
  {
    value: "set_crm_outcome",
    title: "Fechar ganho ou perdido",
    description:
      "O agente marca a venda fechada ou o negócio perdido, com o motivo. Só age com confirmação clara do cliente."
  },
  {
    value: "request_human_handoff",
    title: "Chamar um humano",
    description:
      "O agente passa o atendimento para uma pessoa e se desliga da conversa, para não responder por cima do atendente."
  }
];

// Sensível = precisa de decisão consciente do gestor para ligar. Fechar
// negócio e desligar a IA do atendimento mudam dado comercial e a rotina do
// time; ler o funil e anotar interesse, não.
export const DEFAULT_SENSITIVE_TOOLS = [
  "create_company",
  "execute_tool",
  "get_asaas_second_copy",
  "move_crm_stage",
  "set_crm_outcome",
  "request_human_handoff"
];
