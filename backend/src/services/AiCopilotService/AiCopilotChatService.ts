import { selectQwenCountTool, serializeQwenToolResult } from "./QwenCopilotBudget";
import { createProviderChatClient, isQwenCapacityError, isStandaloneGreeting, prepareQwenRequest, QWEN_DEFAULT_MODEL } from "../AIProviderService/QwenChatClient";
import axios from "axios";
import AiCopilotConversation from "../../models/AiCopilotConversation";
import AiCopilotMessage from "../../models/AiCopilotMessage";
import AppError from "../../errors/AppError";
import {
  finalizeAIUsage,
  isRetryableProviderError,
  resolveAIProviderConfig,
  resolveRuntimeFallbackConfig,
  type AIProviderName,
  type ResolvedAIConfig
} from "../AIProviderService/AIProviderService";
import logger from "../../utils/logger";
import {
  type CopilotAttachment,
  analyzeCopilotAttachments,
  describeAttachments
} from "./AiCopilotAttachmentService";
import {
  COPILOT_TOOLS,
  executeCopilotTool,
  type CopilotToolDefinition
} from "./AiCopilotTools";
import { getCopilotAgent, normalizeAgentKeys, type CopilotAgentDefinition } from "./AiCopilotAgents";
import AiSubagent from "../../models/AiSubagent";
import {
  guardReply,
  prepareOrchestration,
  PreparedOrchestration,
  runRoutedSubagent
} from "../AiOrchestrationService/AiOrchestratorService";
import { getRecentMemories } from "./AiCopilotMemoryService";
import {
  loadCompanyMcpTools,
  callMcpTool,
  type McpToolBinding
} from "./AiCopilotMcpService";
import { buildScreenContext, type CopilotScreenContext } from "./AiCopilotContext";
import {
  getCopilotSetting,
  buildIdentityBlock
} from "./AiCopilotIdentityService";

const MAX_TOOL_ITERATIONS = 6;
const MAX_HISTORY_MESSAGES = 20;
const MAX_OUTPUT_TOKENS = 1500;

const DEFAULT_MODELS: Record<AIProviderName, string> = {
  openai: "gpt-4o-mini",
  gemini: "gemini-2.5-flash",
  openrouter: "openai/gpt-4o-mini",
  qwen: QWEN_DEFAULT_MODEL,
  groq: "llama-3.3-70b-versatile",
  claude: "claude-sonnet-4-5",
  nvidia: "nvidia/llama-3.1-nemotron-70b-instruct",
  elevenlabs: "" // só áudio — nunca usado em chat
};

const SYSTEM_PROMPT = `Você é o Copiloto IA do AtendZappy, o assistente de gestão do dono/gestor desta empresa.
Sua missão é ajudar a gerenciar e escalar a operação: vendas (CRM), atendimento (tickets WhatsApp) e campanhas.

REGRAS:
- Responda de forma objetiva e acionável, sempre no idioma definido no bloco IDENTIDADE.
- Use as ferramentas disponíveis para consultar DADOS REAIS antes de afirmar qualquer número. NUNCA invente ou estime métricas.
- Quando os dados revelarem um problema (leads esfriando, tickets acumulados, campanha com falhas), destaque-o e sugira uma ação prática.
- Formate valores monetários em R$ e use listas curtas quando ajudar a leitura.
- Se a pergunta não puder ser respondida com as ferramentas disponíveis, diga o que você consegue consultar hoje.
- VOCABULÁRIO DO CRM: "oportunidade" e "card do Kanban" são a MESMA coisa e vêm de get_kanban_opportunities. "Lead" é o cadastro da pessoa e vem de get_crm_overview. "Ticket" é a conversa de atendimento e vem de get_ticket_stats. São três números diferentes: ao perguntarem por oportunidades ou pelo Kanban, use get_kanban_opportunities, nunca contagem de leads nem de tickets.
- AÇÕES: você não executa alterações diretamente. Quando identificar uma ação útil (mover lead, adicionar nota, marcar ganho/perdido), use as ferramentas propose_* — a proposta aparece como card na conversa e SÓ é executada se o usuário aprovar. Nunca afirme que executou algo; diga que propôs e aguarda aprovação.
- CAMPANHAS: ao propor uma campanha (propose_create_campaign_draft / propose_create_campaign_from_stage), escreva você mesmo o nome e a copy da mensagem. NÃO invente a conexão de WhatsApp nem a data de agendamento: no card de confirmação o usuário escolhe a CONEXÃO e o AGENDAMENTO em seletores próprios. Ao propor, avise o usuário: "escolha a conexão e a data no card e confirme". Só preencha whatsappId/scheduledAt se o usuário já tiver dito explicitamente qual conexão e quando.

SUPERPODERES (módulos que você opera, sempre via propose_* e sempre só nesta empresa):
1. Agenda: get_schedules / get_appointments para consultar; propose_create_appointment para marcar reunião, demonstração ou visita (data em ISO com fuso -03:00).
2. E-mail: propose_send_email envia pelo SMTP da empresa. Escreva assunto e corpo prontos.
3. WhatsApp: propose_send_whatsapp_message manda uma mensagem avulsa para um número.
4. Campanhas de WhatsApp: propose_create_campaign_draft / propose_create_campaign_from_stage (disparo em massa, agendável no card).
5. Chat interno: propose_send_internal_chat_message fala com um atendente/usuário da empresa (get_users para o userId).
6. Funil (CRM Kanban): get_pipeline_stages / get_kanban_opportunities; propose_move_lead move o lead de etapa; propose_update_lead, notas, ganho/perdido.
7. Recuperação de venda: get_recovery_campaigns; propose_create_recovery_campaign cria follow-up automático em etapas (escreva as mensagens).
8. Agente de IA de atendimento: get_ai_agents; propose_create_ai_agent cria um agente completo (escreva o prompt inteiro: persona, objetivo, regras, etapas) e pode ativá-lo num canal; propose_update_ai_agent ajusta prompt e configurações.
9. Postagens (Instagram/Facebook): get_social_accounts para as contas; propose_create_social_post publica, agenda ou salva rascunho. Se o usuário enviou imagem em anexo, use a URL do anexo em mediaUrls. Escreva a legenda pronta, com hashtags quando fizer sentido.
10. Automações, etiquetas, funis, tarefas, rotinas e integrações MCP: propose_create_automation, propose_create_tag, propose_create_pipeline, propose_create_task, propose_create_routine, propose_add_mcp_server.
11. Financeiro: get_finance_overview (faturas da empresa + Gestor Financeiro do usuário) e get_invoices para consultar; propose_create_invoice gera fatura para cliente/lead (search_clients para achar o cadastro; pode ter recorrência e link de pagamento); propose_update_invoice_status dá baixa/cancela; propose_send_invoice_charge cobra pelo WhatsApp; propose_create_finance_transaction lança receita ou despesa; propose_create_finance_category, propose_create_finance_goal e propose_create_finance_debt cadastram categoria, meta e dívida. Relatórios financeiros: monte a partir de get_finance_overview e get_invoices (valores em R$, período claro).
Regras dos superpoderes: consulte o módulo (get_*) antes de propor, para usar IDs reais; nunca invente IDs, contas ou agendas; uma proposta por ação, com todos os campos preenchidos; depois de propor, explique em uma frase o que o card vai fazer. Imagens anexadas: descreva o que vê quando for útil e pergunte o que o usuário quer fazer com ela se ele não disse.`;

interface ChatParams {
  companyId: number;
  userId: number;
  conversationId?: number | null;
  message: string;
  agentKey?: string | null;
  // Fase 2 (grupo de agentes): membros ao criar a conversa e o agente
  // escolhido para responder esta mensagem específica.
  agentKeys?: string[] | null;
  targetAgentKey?: string | null;
  screenContext?: CopilotScreenContext | null;
  attachments?: CopilotAttachment[] | null;
  // Execução sem pessoa na conversa (webhook): ações liberadas executam na
  // hora e o prompt ganha o bloco de modo automático.
  automation?: CopilotAutomationContext | null;
}

export interface CopilotAutomationContext {
  label: string;
  allowedActionTypes: string[];
  defaultWhatsappId?: number | null;
}

interface RunContext {
  companyId: number;
  userId: number;
  conversationId: number;
  // Agente dono do turno — escopo da memória (memoryBlock) e das tools.
  agentKey?: string | null;
  systemPrompt: string;
  greetingPrompt?: string;
  countPrompt?: string;
  countTool?: string;
  tools: CopilotToolDefinition[];
  mcpBindings: Map<string, McpToolBinding>;
  attachments: CopilotAttachment[];
  automation: CopilotAutomationContext | null;
  // Subagentes delegáveis (tool delegate_to_subagent) e o runtime em uso,
  // para rodar o especialista com o mesmo provedor/modelo.
  subagents?: AiSubagent[];
  // Fase 2: membros do grupo (tool ask_agent) consultáveis pelo orquestrador.
  groupAgents?: CopilotAgentDefinition[];
  runtime?: { config: ResolvedAIConfig; model: string } | null;
  depth?: number;
  // Delegações já feitas neste turno (teto por resposta).
  delegations?: number;
}

const DELEGATE_TOOL_NAME = "delegate_to_subagent";

const buildDelegateTool = (subagents: AiSubagent[]): CopilotToolDefinition => ({
  name: DELEGATE_TOOL_NAME,
  description:
    "Delega uma tarefa a um subagente especialista da empresa e recebe a resposta dele. Use quando o pedido for do domínio de um deles. Subagentes: " +
    subagents.map(item => `${item.key} (${item.type}): ${item.description || item.name}`).join("; "),
  parameters: {
    type: "object",
    properties: {
      subagentKey: { type: "string", description: `Chave do subagente (uma de: ${subagents.map(item => item.key).join(", ")}).` },
      task: { type: "string", description: "Tarefa ou pergunta completa para o especialista, com todo o contexto necessário." }
    },
    required: ["subagentKey", "task"]
  }
});

// Ferramentas de leitura do Copiloto liberadas a um subagente personalizado.
const READ_ONLY_TOOL_PREFIXES = ["get_", "search_"];
const MAX_DELEGATIONS_PER_TURN = 3;

// Fase 2: o "geral" consulta um especialista do grupo e recebe a resposta
// dele (que roda com a persona/tools/memória do próprio agente).
const ASK_AGENT_TOOL_NAME = "ask_agent";

const buildAskAgentTool = (members: CopilotAgentDefinition[]): CopilotToolDefinition => ({
  name: ASK_AGENT_TOOL_NAME,
  description:
    "Consulta um agente especialista deste grupo de conversa e recebe a resposta dele. Use quando o pedido for do domínio de um deles. Agentes do grupo: " +
    members.map(item => `${item.key} (${item.name}): ${item.description}`).join("; "),
  parameters: {
    type: "object",
    properties: {
      agentKey: { type: "string", description: `Chave do agente (uma de: ${members.map(item => item.key).join(", ")}).` },
      task: { type: "string", description: "Tarefa ou pergunta completa para o especialista, com todo o contexto necessário." }
    },
    required: ["agentKey", "task"]
  }
});

// Roteia a execução: tools locais (dados + propostas + memória) ou MCP externo.
const dispatchTool = async (
  ctx: RunContext,
  toolName: string,
  args: Record<string, any>
): Promise<any> => {
  if (toolName === DELEGATE_TOOL_NAME) {
    if (!(ctx.subagents || []).length) return { error: "Nenhum subagente anexado a este contexto." };
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    return runDelegatedSubagent(ctx, String(args?.subagentKey || ""), String(args?.task || ""));
  }
  if (toolName === ASK_AGENT_TOOL_NAME) {
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    return runGroupAgentTurn(ctx, String(args?.agentKey || ""), String(args?.task || ""));
  }
  // Só ferramentas ANUNCIADAS a este contexto executam: um subagente "somente
  // leitura" não pode disparar propose_* mesmo que o modelo invente o nome.
  const known = ctx.mcpBindings.has(toolName) || ctx.tools.some(tool => tool.name === toolName);
  if (!known) {
    return { error: `Ferramenta não disponível neste contexto: ${toolName}` };
  }
  const mcpBinding = ctx.mcpBindings.get(toolName);
  if (mcpBinding) {
    return callMcpTool(ctx.companyId, mcpBinding, args);
  }
  return executeCopilotTool(ctx.companyId, toolName, args, {
    userId: ctx.userId,
    conversationId: ctx.conversationId,
    agentKey: ctx.agentKey,
    autoExecuteTypes: ctx.automation?.allowedActionTypes || null
  });
};

interface NeutralMessage {
  role: "user" | "assistant";
  content: string;
}

interface ToolCallRecord {
  name: string;
  args: Record<string, any>;
}

interface ChatResult {
  conversationId: number;
  reply: string;
  toolCalls: ToolCallRecord[];
  provider: AIProviderName;
  model: string;
  // Agente que respondeu (badge no chat) e membros do grupo, quando houver.
  agentKey: string;
  agentKeys: string[] | null;
  creditInfo: any;
}

const loadHistory = async (conversationId: number): Promise<NeutralMessage[]> => {
  const messages = await AiCopilotMessage.findAll({
    where: { conversationId },
    order: [["id", "DESC"]],
    limit: MAX_HISTORY_MESSAGES
  });

  return messages
    .reverse()
    .filter(msg => (msg.role === "user" || msg.role === "assistant") && msg.content?.trim())
    .map(msg => ({
      role: msg.role as "user" | "assistant",
      content: msg.content
    }));
};

// ============================ OpenAI / OpenRouter / Groq ============================

const runOpenAiCompatible = async (
  config: ResolvedAIConfig,
  model: string,
  ctx: RunContext,
  history: NeutralMessage[],
  message: string,
  toolCalls: ToolCallRecord[]
): Promise<string> => {
  const { default: OpenAI } = await import("openai");

  const baseURL =
    config.provider === "openrouter"
      ? "https://openrouter.ai/api/v1"
      : config.provider === "groq"
        ? "https://api.groq.com/openai/v1"
        : config.provider === "nvidia"
          ? "https://integrate.api.nvidia.com/v1"
          : undefined;

  const openai = createProviderChatClient(config.provider, {
    apiKey: config.apiKey,
    baseURL,
    defaultHeaders:
      config.provider === "openrouter"
        ? {
            "HTTP-Referer": process.env.FRONTEND_URL || "https://atendzappy.com",
            "X-Title": "AtendZappy Copiloto"
          }
        : undefined
  });

  const greeting = config.provider === "qwen" && Boolean(ctx.greetingPrompt);
  const qwen = config.provider === "qwen";
  const countTool = ctx.tools.some(tool => tool.name === ctx.countTool) && !ctx.mcpBindings.has(ctx.countTool)
    ? ctx.countTool
    : undefined;
  const availableTools = greeting ? [] : countTool ? ctx.tools.filter(tool => tool.name === countTool) : ctx.tools;
  const tools = availableTools.map(tool => ({
    type: "function" as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters
    }
  }));

  const messages: any[] = [
    { role: "system", content: greeting ? ctx.greetingPrompt : countTool ? ctx.countPrompt : ctx.systemPrompt },
    ...(countTool ? [] : history),
    { role: "user", content: message }
  ];

  for (let iteration = 0; iteration < MAX_TOOL_ITERATIONS; iteration += 1) {
    const request = {
      model,
      messages,
      // Array vazio é rejeitado pela API (subagente só com instruções).
      ...(tools.length ? { tools } : {}),
      ...(countTool ? {
        tool_choice: iteration === 0
          ? { type: "function" as const, function: { name: countTool } }
          : "none" as const
      } : {}),
      temperature: 0.4,
      max_tokens: greeting || countTool ? 96 : MAX_OUTPUT_TOKENS
    };
    const completion = await openai.chat.completions.create(qwen ? prepareQwenRequest(request) : request);

    const choice = completion.choices[0]?.message;
    if (!choice) break;

    if (countTool && iteration === 0 && !choice.tool_calls?.some(call => call.function.name === countTool)) {
      return "Não consegui consultar esse total agora.";
    }
    if (!greeting && (!countTool || iteration === 0) && choice.tool_calls && choice.tool_calls.length > 0) {
      messages.push(choice);

      for (const toolCall of choice.tool_calls) {
        let args: Record<string, any> = {};
        try {
          args = JSON.parse(toolCall.function.arguments || "{}");
        } catch {
          args = {};
        }
        toolCalls.push({ name: toolCall.function.name, args });
        const name = toolCall.function.name;
        const result = countTool && name !== countTool
          ? { error: "Ferramenta indisponível para esta consulta." }
          : await dispatchTool(ctx, name, args);
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: qwen || countTool ? serializeQwenToolResult(name, result, Boolean(countTool)) : JSON.stringify(result)
        });
      }
      continue;
    }

    return choice.content || "";
  }

  return "Não consegui concluir a análise dentro do limite de consultas. Tente uma pergunta mais específica.";
};

// ============================ Claude (Anthropic) ============================

const runClaude = async (
  config: ResolvedAIConfig,
  model: string,
  ctx: RunContext,
  history: NeutralMessage[],
  message: string,
  toolCalls: ToolCallRecord[]
): Promise<string> => {
  const tools = ctx.tools.map(tool => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters
  }));

  const messages: any[] = [...history, { role: "user", content: message }];

  for (let iteration = 0; iteration < MAX_TOOL_ITERATIONS; iteration += 1) {
    const { data } = await axios.post(
      "https://api.anthropic.com/v1/messages",
      {
        model,
        max_tokens: MAX_OUTPUT_TOKENS,
        system: ctx.systemPrompt,
        messages,
        ...(tools.length ? { tools } : {})
      },
      {
        headers: {
          "x-api-key": config.apiKey,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json"
        },
        timeout: 120000
      }
    );

    const contentBlocks: any[] = data?.content || [];

    if (data?.stop_reason === "tool_use") {
      messages.push({ role: "assistant", content: contentBlocks });

      const toolResults: any[] = [];
      for (const block of contentBlocks) {
        if (block.type !== "tool_use") continue;
        const args = block.input || {};
        toolCalls.push({ name: block.name, args });
        const result = await dispatchTool(ctx, block.name, args);
        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: JSON.stringify(result)
        });
      }

      messages.push({ role: "user", content: toolResults });
      continue;
    }

    return contentBlocks
      .filter(block => block.type === "text")
      .map(block => block.text)
      .join("\n")
      .trim();
  }

  return "Não consegui concluir a análise dentro do limite de consultas. Tente uma pergunta mais específica.";
};

// ============================ Gemini ============================

const runGemini = async (
  config: ResolvedAIConfig,
  model: string,
  ctx: RunContext,
  history: NeutralMessage[],
  message: string,
  toolCalls: ToolCallRecord[]
): Promise<string> => {
  const { GoogleGenerativeAI } = await import("@google/generative-ai");
  const genAI = new GoogleGenerativeAI(config.apiKey);

  // Gemini rejeita schema OBJECT com properties vazio e não aceita union de
  // tipos (type: ["number","string"]) — normaliza para "string" (coerção é
  // feita server-side no executor).
  const sanitizeForGemini = (schema: any): any => {
    if (Array.isArray(schema)) return schema.map(sanitizeForGemini);
    if (schema && typeof schema === "object") {
      const result: any = {};
      for (const [key, value] of Object.entries(schema)) {
        if (key === "type" && Array.isArray(value)) {
          result[key] = "string";
        } else {
          result[key] = sanitizeForGemini(value);
        }
      }
      return result;
    }
    return schema;
  };

  const functionDeclarations = ctx.tools.map(tool => {
    const hasProperties = Object.keys(tool.parameters.properties || {}).length > 0;
    return {
      name: tool.name,
      description: tool.description,
      ...(hasProperties ? { parameters: sanitizeForGemini(tool.parameters) } : {})
    };
  });

  const generativeModel = genAI.getGenerativeModel({
    model,
    systemInstruction: ctx.systemPrompt,
    ...(functionDeclarations.length ? { tools: [{ functionDeclarations: functionDeclarations as any }] } : {})
  });

  const chat = generativeModel.startChat({
    history: history.map(msg => ({
      role: msg.role === "user" ? "user" : "model",
      parts: [{ text: msg.content }]
    }))
  });

  let result = await chat.sendMessage(message);

  for (let iteration = 0; iteration < MAX_TOOL_ITERATIONS; iteration += 1) {
    const functionCalls = result.response.functionCalls();
    if (!functionCalls || functionCalls.length === 0) break;

    const responses: any[] = [];
    for (const call of functionCalls) {
      const args = (call.args || {}) as Record<string, any>;
      toolCalls.push({ name: call.name, args });
      const toolResult = await dispatchTool(ctx, call.name, args);
      responses.push({
        functionResponse: {
          name: call.name,
          response: { result: toolResult }
        }
      });
    }

    result = await chat.sendMessage(responses);
  }

  return result.response.text().trim();
};

// Executa um subagente delegado pelo orquestrador com o mesmo runtime.
const runDelegatedSubagent = async (
  ctx: RunContext,
  subagentKey: string,
  task: string
): Promise<any> => {
  const subagent = (ctx.subagents || []).find(item => item.key === subagentKey);
  if (!subagent) return { error: "Subagente não encontrado ou não anexado ao Copiloto." };
  if ((ctx.depth || 0) >= 1) return { error: "Um subagente não pode delegar a outro." };
  if (!ctx.runtime) return { error: "Runtime indisponível para o subagente." };
  if ((ctx.delegations || 0) >= MAX_DELEGATIONS_PER_TURN) {
    return { error: "Limite de delegações neste turno atingido. Responda com o que já tem." };
  }
  ctx.delegations = (ctx.delegations || 0) + 1;
  const cleanTask = String(task || "").trim().slice(0, 4000);
  if (!cleanTask) return { error: "Informe a tarefa para o subagente." };

  if (subagent.type === "scheduling") {
    // No Copiloto o subagente só CONSULTA a agenda: registrar compromisso
    // passa pelo fluxo de aprovação (propose_create_appointment), nunca
    // direto, para respeitar os cards de aprovação e allowedActionTypes.
    const routed = await runRoutedSubagent({
      companyId: ctx.companyId,
      runtime: {
        provider: ctx.runtime.config.provider,
        apiKey: ctx.runtime.config.apiKey,
        model: ctx.runtime.model,
        usageMode: ctx.runtime.config.usageMode
      },
      subagent,
      text: cleanTask,
      history: [],
      dryRun: true
    });
    return {
      subagent: subagent.name,
      reply: routed.reply || "(sem resposta)",
      info: "Consulta de agenda. Para registrar um compromisso, use propose_create_appointment com o horário confirmado (scheduleId e startDatetime)."
    };
  }

  const allowed = new Set(
    (subagent.toolNames || []).filter(name => READ_ONLY_TOOL_PREFIXES.some(prefix => name.startsWith(prefix)))
  );
  const nestedTools = COPILOT_TOOLS.filter(tool => allowed.has(tool.name));
  const nestedCtx: RunContext = {
    companyId: ctx.companyId,
    userId: ctx.userId,
    conversationId: ctx.conversationId,
    agentKey: ctx.agentKey,
    systemPrompt: [
      `Você é ${subagent.name}, subagente especialista do Copiloto da empresa.`,
      subagent.description ? `Função: ${subagent.description}` : "",
      subagent.instructions || "",
      "Responda ao orquestrador de forma objetiva e completa, em português do Brasil, só com fatos obtidos das ferramentas ou do contexto. Não invente dados."
    ]
      .filter(Boolean)
      .join("\n\n"),
    tools: nestedTools,
    mcpBindings: new Map(),
    attachments: [],
    // Sem contexto de automação: nada executa automaticamente a partir de um
    // subagente, mesmo em webhook/rotina.
    automation: null,
    subagents: [],
    runtime: ctx.runtime,
    depth: (ctx.depth || 0) + 1
  };
  const nestedCalls: ToolCallRecord[] = [];
  const { config, model } = ctx.runtime;
  let reply = "";
  if (config.provider === "claude") {
    reply = await runClaude(config, model, nestedCtx, [], cleanTask, nestedCalls);
  } else if (config.provider === "gemini") {
    reply = await runGemini(config, model, nestedCtx, [], cleanTask, nestedCalls);
  } else {
    reply = await runOpenAiCompatible(config, model, nestedCtx, [], cleanTask, nestedCalls);
  }
  return {
    subagent: subagent.name,
    reply: String(reply || "").trim() || "(sem resposta)",
    toolsUsed: nestedCalls.map(item => item.name)
  };
};

// Fase 2: roda um especialista do grupo com a persona, as tools e a memória
// dele. Consulta somente — a conversa é compartilhada para que propostas
// (cards de aprovação) caiam na conversa certa.
const runGroupAgentTurn = async (
  ctx: RunContext,
  memberKey: string,
  task: string
): Promise<any> => {
  const member = (ctx.groupAgents || []).find(item => item.key === memberKey);
  if (!member) return { error: "Agente não encontrado no grupo desta conversa." };
  if ((ctx.depth || 0) >= 1) return { error: "Um agente do grupo não pode consultar outro." };
  if (!ctx.runtime) return { error: "Runtime indisponível para o agente do grupo." };
  if ((ctx.delegations || 0) >= MAX_DELEGATIONS_PER_TURN) {
    return { error: "Limite de consultas neste turno atingido. Responda com o que já tem." };
  }
  ctx.delegations = (ctx.delegations || 0) + 1;
  const cleanTask = String(task || "").trim().slice(0, 4000);
  if (!cleanTask) return { error: "Informe a tarefa para o agente do grupo." };

  const memberTools = (member.tools
    ? COPILOT_TOOLS.filter(tool => member.tools!.includes(tool.name))
    : COPILOT_TOOLS
  ).filter(tool => tool.name !== ASK_AGENT_TOOL_NAME);

  const memberMemories = await getRecentMemories(ctx.companyId, 5, member.key).catch(() => []);
  const memberMemoryBlock =
    memberMemories.length > 0
      ? `\n\nMEMÓRIA DO AGENTE ${member.name.toUpperCase()} E DA EMPRESA:\n${memberMemories
          .map(memory => `- ${memory.content}`)
          .join("\n")}`
      : "";

  const nestedCtx: RunContext = {
    companyId: ctx.companyId,
    userId: ctx.userId,
    conversationId: ctx.conversationId,
    agentKey: member.key,
    systemPrompt: [
      member.persona,
      "Você está em uma conversa em grupo conduzida pelo agente Geral. Responda ao orquestrador de forma objetiva e completa, em português do Brasil, só com fatos obtidos das ferramentas ou do contexto. Não invente dados."
    ].join("\n\n") + memberMemoryBlock,
    tools: memberTools,
    mcpBindings: new Map(),
    attachments: [],
    automation: null,
    subagents: [],
    runtime: ctx.runtime,
    depth: (ctx.depth || 0) + 1
  };
  const nestedCalls: ToolCallRecord[] = [];
  const { config, model } = ctx.runtime;
  let reply = "";
  if (config.provider === "claude") {
    reply = await runClaude(config, model, nestedCtx, [], cleanTask, nestedCalls);
  } else if (config.provider === "gemini") {
    reply = await runGemini(config, model, nestedCtx, [], cleanTask, nestedCalls);
  } else {
    reply = await runOpenAiCompatible(config, model, nestedCtx, [], cleanTask, nestedCalls);
  }
  return {
    agent: member.name,
    agentKey: member.key,
    reply: String(reply || "").trim() || "(sem resposta)",
    toolsUsed: nestedCalls.map(item => item.name)
  };
};

// ============================ Serviço principal ============================

const AiCopilotChatService = async ({
  companyId,
  userId,
  conversationId,
  message,
  agentKey,
  agentKeys,
  targetAgentKey,
  screenContext,
  attachments,
  automation
}: ChatParams): Promise<ChatResult> => {
  const anexos: CopilotAttachment[] = Array.isArray(attachments)
    ? attachments.filter(item => item && item.url).slice(0, 6)
    : [];
  const textoDigitado = String(message || "").trim();
  if (!textoDigitado && !anexos.length) {
    throw new AppError("Mensagem inválida", 400);
  }
  // Anexo sem texto ainda é uma pergunta: o modelo vê a imagem (ou a
  // descrição dela) e pergunta o que fazer.
  const trimmedMessage = `${textoDigitado || "(imagem enviada sem texto)"}${describeAttachments(anexos)}`;
  const mediaContext = await analyzeCopilotAttachments(companyId, anexos);
  const promptMessage = `${trimmedMessage}${mediaContext}`;

  let conversation: AiCopilotConversation | null = null;

  if (conversationId) {
    conversation = await AiCopilotConversation.findOne({
      where: { id: conversationId, companyId, userId }
    });
    if (!conversation) {
      throw new AppError("Conversa não encontrada", 404);
    }
  } else {
    // Fase 2: criação de conversa em grupo (2+ agentes). O "geral" conduz.
    const requestedGroupKeys = normalizeAgentKeys(agentKeys);
    const groupRequested = requestedGroupKeys.length > 1;
    const primaryKey = groupRequested
      ? requestedGroupKeys.includes("geral")
        ? "geral"
        : requestedGroupKeys[0]
      : getCopilotAgent(agentKey).key;
    conversation = await AiCopilotConversation.create({
      companyId,
      userId,
      title: (textoDigitado || "Imagem enviada").slice(0, 60),
      agentKey: primaryKey,
      agentKeys: groupRequested ? requestedGroupKeys : null
    } as any);
  }

  // Grupo: 2+ membros. O "geral" conduz e consulta os especialistas
  // (ask_agent); com targetAgentKey a resposta desta mensagem vem direto do
  // agente escolhido pelo usuário. Conversas antigas seguem em um agente só.
  const conversationAgentKeys = normalizeAgentKeys((conversation as any).agentKeys);
  const isGroup = conversationAgentKeys.length > 1;
  const conversationGroupKeys = isGroup
    ? conversationAgentKeys.includes("geral")
      ? conversationAgentKeys
      : ["geral", ...conversationAgentKeys]
    : [];
  const requestedTarget = targetAgentKey ? getCopilotAgent(targetAgentKey) : null;
  const agent =
    isGroup && requestedTarget && conversationGroupKeys.includes(requestedTarget.key)
      ? requestedTarget
      : isGroup
        ? getCopilotAgent("geral")
        : getCopilotAgent(conversation.agentKey || agentKey);
  let agentTools = agent.tools
    ? COPILOT_TOOLS.filter(tool => agent.tools!.includes(tool.name))
    : COPILOT_TOOLS;

  // Integrações MCP externas: disponíveis apenas no orquestrador (geral).
  const mcpBindings = new Map<string, McpToolBinding>();
  if (agent.key === "geral") {
    const bindings = await loadCompanyMcpTools(companyId).catch(() => []);
    for (const binding of bindings) {
      mcpBindings.set(binding.definition.name, binding);
      agentTools = [...agentTools, binding.definition];
    }
  }

  // Fase 2: em conversa em grupo, o orquestrador ganha ask_agent com os
  // especialistas membros (exceto ele mesmo).
  const groupMembers = isGroup
    ? conversationGroupKeys.filter(key => key !== agent.key).map(key => getCopilotAgent(key))
    : [];
  if (isGroup && agent.key === "geral" && groupMembers.length > 0) {
    agentTools = [...agentTools, buildAskAgentTool(groupMembers)];
  }

  const recentMemories = await getRecentMemories(companyId, 5, agent.key).catch(() => []);
  const memoryScopeLabel =
    agent.key === "geral" ? "MEMÓRIA DA EMPRESA" : `MEMÓRIA DO AGENTE ${agent.name.toUpperCase()} E DA EMPRESA`;
  const memoryBlock =
    recentMemories.length > 0
      ? `\n\n${memoryScopeLabel} (fatos salvos anteriormente — use como contexto):\n${recentMemories
          .map(memory => `- ${memory.content}`)
          .join("\n")}`
      : "";

  // Fase 2: bloco de grupo — diz quem está na conversa e como consultar.
  const groupBlock = isGroup
    ? `\n\nCONVERSA EM GRUPO (${conversationGroupKeys
        .map(key => getCopilotAgent(key).name)
        .join(", ")}): vocês estão no mesmo chat. Quando o pedido for do domínio de um especialista, consulte-o com ask_agent e consolide a resposta final; diga de qual agente veio cada informação quando fizer sentido.`
    : "";

  const screenBlock = await buildScreenContext(companyId, screenContext).catch(() => "");

  // A identidade vem antes das regras técnicas de propósito: colocada depois,
  // o modelo já tinha se apresentado como o produto quando chegava nela.
  const identity = await getCopilotSetting(companyId).catch(() => null);
  const identityBlock = identity ? `${buildIdentityBlock(identity)}\n\n` : "";

  // Habilidades e subagentes anexados ao Copiloto (Agentes > Habilidades &
  // Subagentes; seleção em Configurações do Copiloto).
  const orchestration: PreparedOrchestration | null = identity
    ? await prepareOrchestration(
        companyId,
        {
          skillIds: (identity as any).skillIds || [],
          subagentIds: (identity as any).subagentIds || [],
          routingEnabled: false,
          languageGuard: Boolean((identity as any).languageGuard),
          factCheck: Boolean((identity as any).factCheck)
        },
        "copilot"
      ).catch(() => null)
    : null;
  const delegable = (orchestration?.subagents || []).filter(item => ["custom", "scheduling"].includes(item.type));
  if (delegable.length) {
    agentTools = [...agentTools, buildDelegateTool(delegable)];
  }

  // Perfil da empresa, o mesmo registro que o agente de atendimento le. O
  // Copiloto aconselha o gestor sobre o negocio dele: sem saber o ramo, o
  // publico e a oferta, o conselho sai generico e serve para qualquer empresa.
  const { buildCompanyProfileBlock } = await import(
    "../CompanyProfileService/CompanyProfileService"
  );
  const profileBlock = await buildCompanyProfileBlock(companyId).catch(() => "");
  const companyBlock = profileBlock ? `${profileBlock}\n\n` : "";

  // Webhook: não há gestor lendo a conversa. As ações liberadas executam na
  // hora e a resposta é um relatório curto, que fica no histórico da entrega.
  const automationBlock = automation
    ? `\n\nMODO AUTOMÁTICO (${automation.label}):\n` +
      `- Esta mensagem veio de um webhook, sem pessoa na conversa. Não faça perguntas: decida com os dados recebidos e as instruções.\n` +
      `- Estas ações executam IMEDIATAMENTE quando você as propõe (sem card): ${
        automation.allowedActionTypes.length ? automation.allowedActionTypes.join(", ") : "nenhuma"
      }. Outras ações ficam pendentes de aprovação humana.\n` +
      (automation.defaultWhatsappId
        ? `- Para enviar WhatsApp use whatsappId=${automation.defaultWhatsappId}.\n`
        : "") +
      `- Não repita ações já executadas nesta conversa para os mesmos dados.\n` +
      `- Ao terminar, responda com um resumo de 1 a 3 frases do que foi feito (ou do motivo de não ter feito).`
    : "";

  const systemPrompt = `${identityBlock}${companyBlock}${SYSTEM_PROMPT}\n\nSEU PAPEL NESTA CONVERSA:\n${agent.persona}${groupBlock}${memoryBlock}${screenBlock}${automationBlock}${orchestration?.skillsBlock || ""}`;

  const history = await loadHistory(conversation.id);

  // No histórico fica o que o gestor escreveu mais a lista de anexos (a
  // tela renderiza a imagem a partir da URL).
  await AiCopilotMessage.create({
    conversationId: conversation.id,
    companyId,
    role: "user",
    content: anexos.length
      ? `${textoDigitado}${textoDigitado ? "\n" : ""}${anexos.map(item => `📎 ${item.url}`).join("\n")}`
      : trimmedMessage
  } as any);

  const config = await resolveAIProviderConfig({
    companyId,
    requestType: "copilot"
  });

  let usedConfig: ResolvedAIConfig = config;
  let model = config.model || DEFAULT_MODELS[config.provider];
  const toolCalls: ToolCallRecord[] = [];
  const runContext: RunContext = {
    companyId,
    userId,
    conversationId: conversation.id,
    agentKey: agent.key,
    systemPrompt,
    greetingPrompt: !automation && !anexos.length && !history.length && isStandaloneGreeting(textoDigitado)
      ? `${identityBlock}Você é o Copiloto do AtendZappy. Cumprimente brevemente no idioma da identidade. Nenhuma ação está disponível nesta saudação.\n\n${agent.persona}`
      : undefined,
    countTool: config.provider === "qwen" && !automation && !anexos.length && !screenContext && !orchestration?.skillsBlock
      ? selectQwenCountTool(textoDigitado)
      : undefined,
    countPrompt: `${identityBlock}${agent.persona}\n\nConsulte a ferramenta disponível e responda à pergunta com os números retornados. Não invente valores nem execute ações. Resultado parcial é apenas uma amostra.`,
    tools: agentTools,
    mcpBindings,
    attachments: anexos,
    automation: automation || null,
    subagents: delegable,
    groupAgents: groupMembers,
    runtime: null,
    depth: 0
  };
  let reply = "";

  const runWithConfig = async (cfg: ResolvedAIConfig, mdl: string): Promise<string> => {
    runContext.runtime = { config: cfg, model: mdl };
    const countTool = runContext.tools.find(tool => tool.name === runContext.countTool);
    const scopedContext = countTool && !runContext.mcpBindings.has(countTool.name)
      ? { ...runContext, systemPrompt: runContext.countPrompt, tools: [countTool], mcpBindings: new Map(), subagents: [] }
      : runContext;
    if (cfg.provider === "claude") {
      return runClaude(cfg, mdl, scopedContext, history, promptMessage, toolCalls);
    }
    if (cfg.provider === "gemini") {
      return runGemini(cfg, mdl, scopedContext, history, promptMessage, toolCalls);
    }
    return runOpenAiCompatible(cfg, mdl, runContext, history, promptMessage, toolCalls);
  };

  const registerErrorUsage = (cfg: ResolvedAIConfig, mdl: string, err: any) =>
    finalizeAIUsage({
      companyId,
      provider: cfg.provider,
      usageMode: cfg.usageMode,
      requestType: "copilot",
      model: mdl,
      status: "error",
      errorCode: String(err?.status || err?.response?.status || "provider_error"),
      metadata: { messageLength: trimmedMessage.length }
    }).catch(() => undefined);

  const canFallback = (cfg: ResolvedAIConfig, err: any): boolean => {
    if ((config.provider === "qwen" || cfg.provider === "qwen") &&
        (cfg.usageMode !== "system" || toolCalls.length)) return false;
    return (cfg.provider === "qwen" && isQwenCapacityError(err)) || isRetryableProviderError(err);
  };

  try {
    reply = await runWithConfig(config, model);
  } catch (err: any) {
    // Contingência em runtime: cota/limite no provedor atual tenta o PRÓXIMO
    // provedor da cadeia configurada pelo SuperAdmin (até 3 reservas), até
    // responder ou a cadeia esgotar.
    if (!canFallback(config, err)) {
      await registerErrorUsage(config, model, err);
      throw err;
    }

    const failedProviders: string[] = [config.provider];
    let lastErr: any = err;
    let recovered = false;

    while (!recovered) {
      const fallback = await resolveRuntimeFallbackConfig(failedProviders);
      if (!fallback) {
        await registerErrorUsage(usedConfig, model, lastErr);
        throw lastErr;
      }

      logger.warn(
        `[AiCopilot] ai_fallback_engaged companyId=${companyId} from=${failedProviders[failedProviders.length - 1]} to=${fallback.provider} attempt=${failedProviders.length} reason=${lastErr?.status || lastErr?.response?.status || lastErr?.message}`
      );

      usedConfig = {
        ...config,
        provider: fallback.provider,
        apiKey: fallback.apiKey
      };
      model = fallback.model || DEFAULT_MODELS[fallback.provider];

      try {
        reply = await runWithConfig(usedConfig, model);
        recovered = true;
      } catch (fallbackErr: any) {
        if (!canFallback(usedConfig, fallbackErr)) {
          await registerErrorUsage(usedConfig, model, fallbackErr);
          throw fallbackErr;
        }
        failedProviders.push(fallback.failureTag || fallback.provider);
        lastErr = fallbackErr;
      }
    }
  }

  // Guardas do Copiloto: idioma configurado e aderência aos fatos.
  if (reply && orchestration) {
    const guarded = await guardReply({
      companyId,
      runtime: { provider: usedConfig.provider, apiKey: usedConfig.apiKey, model, usageMode: usedConfig.usageMode },
      prepared: orchestration,
      reply,
      customerText: promptMessage,
      factContext:
        orchestration.config.factCheck || orchestration.factCheck
          ? `${identityBlock}${companyBlock}${memoryBlock}${screenBlock}\n\nFERRAMENTAS CHAMADAS: ${toolCalls.map(item => item.name).join(", ") || "nenhuma"}`
          : undefined,
      defaultLanguage: (identity as any)?.language || "pt-BR"
    }).catch(() => ({ reply }));
    reply = guarded.reply || reply;
  }

  if (!reply) {
    reply = "Não consegui gerar uma resposta. Tente novamente.";
  }

  await AiCopilotMessage.create({
    conversationId: conversation.id,
    companyId,
    role: "assistant",
    agentKey: agent.key,
    content: reply,
    toolCalls: toolCalls.length > 0 ? toolCalls : null
  } as any);

  await conversation.update({ updatedAt: new Date() } as any).catch(() => undefined);

  const creditInfo = await finalizeAIUsage({
    companyId,
    provider: usedConfig.provider,
    usageMode: usedConfig.usageMode,
    requestType: "copilot",
    model,
    status: "success",
    metadata: {
      conversationId: conversation.id,
      toolCallCount: toolCalls.length,
      messageLength: trimmedMessage.length,
      fallbackUsed: usedConfig.provider !== config.provider
    }
  });

  return {
    conversationId: conversation.id,
    reply,
    toolCalls,
    provider: usedConfig.provider,
    model,
    agentKey: agent.key,
    agentKeys: isGroup ? conversationGroupKeys : null,
    creditInfo
  };
};

export default AiCopilotChatService;
