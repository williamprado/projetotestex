import { AI_TOOL_CATALOG } from "./AiToolCatalog";
import { AI_CRM_TOOL_NAMES } from "./AiCrmTools";

export type AiToolingFerramenta = {
  nome: string;
  descricao?: string;
  metodo: string;
  url: string;
  placeholders?: string[];
};

export type AiToolingAuthorizedAgenda = {
  id: number;
  nome: string | null;
  responsavel: string | null;
  googleLinked: boolean;
};

export type BuildAiToolingPromptSectionArgs = {
  availableQueues: { id: number; name: string; color?: string }[];
  availableTags: string[];
  availableUsers: { id: number; name: string; email?: string }[];
  availableProdutos: any[];
  availableFerramentas: AiToolingFerramenta[];
  provider: string;
  allowedTools?: string[] | null;
  /** Agendas configuradas no agente (Prompt.config.agentScheduleIds). */
  authorizedAgendas?: AiToolingAuthorizedAgenda[] | null;
  defaultScheduleId?: number | null;
  getToolInstructions: (availableTags: string[], availableQueues: string[]) => string;
  getGeminiToolInstructions: (availableTags: string[], availableQueues: string[]) => string;
};

const normalizeToolName = (name?: string | null): string | null =>
  name ? name.trim().toLowerCase() : null;

export const buildAiToolingPromptSection = (args: BuildAiToolingPromptSectionArgs): string => {
  const explicitPolicy = args.allowedTools != null;
  const queueNames = args.availableQueues.map(queue => queue.name);
  // Legacy provider prose advertises tools independently of the policy. In
  // explicit mode the filtered catalog is the sole instruction source.
  const providerInstructions = explicitPolicy ? "" :
    args.provider === "gemini"
      ? args.getGeminiToolInstructions(args.availableTags, queueNames)
      : args.getToolInstructions(args.availableTags, queueNames);

  const ferramentasText = (args.availableFerramentas || [])
    .map(f => {
      const placeholders = Array.isArray(f.placeholders) ? f.placeholders : [];
      return `- Nome: ${f.nome} | Método: ${f.metodo} | URL: ${f.url} | Placeholders: ${JSON.stringify(placeholders)} | Descrição: ${f.descricao || "(sem descrição)"}`;
    })
    .join("\n");

  // Gerar instruções das tools dinamicamente a partir do catálogo
  const allowedToolSet =
    args.allowedTools != null
      ? new Set(args.allowedTools.map(tool => normalizeToolName(tool)).filter(Boolean))
      : null;

  const enabledCatalog = AI_TOOL_CATALOG.filter(tool => {
    if (!allowedToolSet) return true;
    return allowedToolSet.has(normalizeToolName(tool.name));
  });

  const toolsInstructions = enabledCatalog
    .map((tool, index) => {
      // O whenToUse do catálogo é a instrução real de quando acionar a tool;
      // a prosa genérica escondia o gatilho (ex.: create_appointment só com
      // data/hora confirmadas) e o agente respondia sem chamar a ferramenta.
      const whenToUse = explicitPolicy
        ? `Quando o pedido do cliente ou o atendimento exigir esta capacidade: ${tool.whenToUse} Confirme os dados obrigatórios e a intenção antes de alterar dados ou enviar conteúdo.`
        : tool.whenToUse;
      return `${index + 1}) ${tool.name}
Quando usar: ${whenToUse}
Como usar: ${tool.howToUse}`;
    })
    .join("\n\n") || "Nenhuma ferramenta opcional habilitada para este prompt.";

  // CRM needs meaningful business evidence even when explicitly enabled.
  const crmEnabled = enabledCatalog.some(tool =>
    (AI_CRM_TOOL_NAMES as readonly string[]).includes(tool.name)
  );

  const crmBlock = crmEnabled
    ? `
📊 O FUNIL DE VENDAS (OBRIGATÓRIO QUANDO AS TOOLS DE CRM ESTÃO LIGADAS)

As ações de CRM listadas em TOOLS HABILITADAS podem orientar o atendimento sem
uma instrução manual adicional. Não chame ações ausentes dessa lista; o servidor
revalida a autorização antes da execução.

Como trabalhar o funil:
- Chame get_crm_context ANTES de qualquer decisão comercial. Você não pode
  propor o próximo passo sem saber em que ponto a pessoa já está.
- Mova o card quando a conversa AVANÇAR DE VERDADE: a pessoa pediu proposta,
  aceitou a reunião, mandou os dados, confirmou o horário. Mensagem simpática,
  "obrigado" e "vou ver" não movem nada.
- Nunca mova mais de um estágio por vez sem que a conversa justifique cada
  salto. Pular etapas esconde do gestor onde o negócio realmente está.
- Registre o que a pessoa quer e por quanto (update_crm_opportunity) assim que
  ela disser. É o que vira previsão de faturamento.
- Só feche (set_crm_outcome) com confirmação clara. "Vou pensar", silêncio e
  "depois te falo" NÃO são venda nem perda.
- Chame request_human_handoff quando a pessoa pedir gente, ficar irritada,
  exigir decisão que não é sua (desconto fora da tabela, exceção de regra) ou
  quando o assunto sair do que você sabe. Depois disso, avise que alguém do
  time assume e PARE.
- O cliente nunca fica sabendo que existe funil, card ou estágio. Isso é
  trabalho interno.
`
    : "";

  // Agendas autorizadas do agente: ids/nomes reais no prompt dispensam o
  // "adivinhe o schedule_id" e impedem agendar em agenda fora do escopo.
  const agendasBlock = args.authorizedAgendas
    ? args.authorizedAgendas.length
      ? `
🗓 AGENDAS AUTORIZADAS DO AGENTE (use SOMENTE estes schedule_id)

${args.authorizedAgendas
  .map(
    agenda =>
      `- ID ${agenda.id} = "${agenda.nome || "(sem nome)"}"` +
    `${agenda.responsavel ? ` | responsável: ${agenda.responsavel}` : ""}` +
    `${agenda.googleLinked ? " | Google Calendar conectado (gera Meet + convite por e-mail)" : " | SEM Google conectado (não gera Meet)"}`
  )
  .join("\n")}
${args.defaultScheduleId ? `Agenda padrão (cliente não citou profissional): ${args.defaultScheduleId}\n` : ""}
Regras: o cliente citou o profissional/responsável → use a agenda dele; não citou → use a agenda padrão (ou pergunte). NUNCA invente agenda e NUNCA use agenda fora desta lista. Ao agendar, capture o E-MAIL do cliente na conversa e informe em client_email/participant_emails — é o que garante o convite do Meet.
`
      : ""
    : "";

  // Gerar lista detalhada de filas com IDs
  const queuesList = (args.availableQueues || [])
    .map((queue: any) => `- ID: ${queue.id} | Nome: "${queue.name}" | Cor: ${queue.color || "(sem cor)"}`)
    .join("\n");

  // Gerar lista detalhada de usuários com IDs
  const usersList = (args.availableUsers || [])
    .map((user: any) => `- ID: ${user.id} | Nome: "${user.name}" | Email: ${user.email || "(sem email)"}`)
    .join("\n");

  return `🔧 FERRAMENTAS DISPONÍVEIS (FUNCTIONS/TOOLS)

REGRAS GERAIS (OBRIGATÓRIO):
1) ${explicitPolicy
    ? "Use somente as ações da lista TOOLS HABILITADAS. Esta configuração já fornece as instruções de uso; não exige repetir o nome da ação no texto manual. Respeite restrições explícitas do prompt e a autorização revalidada pelo servidor."
    : "Você só pode executar UMA tool se a ação estiver permitida/solicitada nas INSTRUÇÕES PERSONALIZADAS do prompt (definidas no frontend). Se não estiver pedido lá, NÃO execute."}
2) Se você executar uma tool, NUNCA informe o cliente que executou (isso é uma ação interna). Apenas continue a conversa normalmente.
3) Execute uma ação necessária somente com dados obrigatórios, intenção e contexto confirmados. Nunca afirme sucesso sem resultado confirmado do executor; em falha ou resultado incerto, informe a limitação sem repetir mutações indiscriminadamente.
4) Nunca escreva "Ação:" ou "Estou executando…".
5) SE UM ID NÃO FOR ENCONTRADO, verifique nas listas abaixo o ID correto antes de tentar novamente.

TOOLS HABILITADAS PARA ESTE PROMPT (quando usar / como usar):

${toolsInstructions}

${crmBlock}${agendasBlock}
📋 RECURSOS DISPONÍVEIS COM IDs:

FILAS (queueId):
${queuesList}

USUÁRIOS (userId):
${usersList}

Tags disponíveis: ${JSON.stringify(args.availableTags)}
Produtos disponíveis: ${JSON.stringify(args.availableProdutos)}
Ferramentas disponíveis (APIs externas):
${ferramentasText}

⚠️ IMPORTANTE: Use os IDs exatos das listas acima. Se não encontrar um ID, verifique se há um ID similar correto nas listas.

Observação: use apenas ações habilitadas. Neste canal, get_contact_schedules, create_contact_schedule e update_contact_schedule consultam/programam mensagens para o contato: NÃO reservam um horário na agenda de um profissional. Não afirme que uma consulta/reunião foi agendada por essas ações. ${enabledCatalog.some(tool => tool.name === "create_appointment")
    ? "Para compromissos reais, use create_appointment (antes, consulte list_agendas/list_appointments); só confirme ao cliente após o sucesso da ferramenta."
    : "Para compromissos reais, use o subagente de agenda somente se estiver configurado e autorizado; se não estiver, encaminhe para atendimento humano."} Reenvio de produto exige pedido explícito do cliente. Integrações externas exigem seleção de uma integração configurada e autorizada; não invente destinos.

${providerInstructions}`;
};
