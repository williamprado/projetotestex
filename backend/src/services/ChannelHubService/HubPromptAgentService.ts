import { createProviderChatClient } from "../AIProviderService/QwenChatClient";
import { Op } from "sequelize";
import Contact from "../../models/Contact";
import Message from "../../models/Message";
import Prompt from "../../models/Prompt";
import ListPromptToolSettingsService from "../PromptToolSettingService/ListPromptToolSettingsService";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import {
  buildPromptRuntimeConfig,
  finalizeAIUsage
} from "../AIProviderService/AIProviderService";
import {
  executeAICompletion,
  getProviderBaseURL,
  getProviderDefaultModel
} from "../SocialPostService/GenerateSocialPostContentService";
import ResolvePromptChannelBindingService from "../PromptChannelBindingServices/ResolvePromptChannelBindingService";
import { buildCompanyProfileBlock } from "../CompanyProfileService/CompanyProfileService";
import {
  processKnowledgeBaseItems,
  buildKnowledgeBasePromptSection
} from "../KnowledgeBaseService/KnowledgeBaseProcessor";
import { resolveAgentKnowledgeBase } from "../CompanyKnowledgeService/CompanyKnowledgeService";
import executeAgentAction, { isAgentActionName } from "../AgentActionService/ExecuteAgentActionService";
import buildAgentActionInstructions from "../AgentActionService/BuildAgentActionInstructions";
import { isCrmToolName } from "../IntegrationsServices/AiCrmTools";
import { openAiTools } from "../IntegrationsServices/OpenAiTools";
import {
  splitAgentReply,
  getTypingDelay,
  buildSplitPromptRules
} from "../InternalAgentServices/InternalAgentMessageSplitterService";
import { SendZernioAttachmentService, SendZernioTextMessageService } from "./SendZernioMessageService";
import {
  guardReply,
  prepareOrchestration,
  routeToSubagent,
  runRoutedSubagent
} from "../AiOrchestrationService/AiOrchestratorService";
import {
  enqueueAgentReplyRetry,
  isRetryableAgentError
} from "../AiOrchestrationService/AiAgentRetryQueueService";
import { providerRequestExtras, stripReasoning } from "../../helpers/aiReplySanitizer";
import { checkInternalAiGate } from "../AiActionsServices/CheckInternalAiGateService";
import logger from "../../utils/logger";
import { countSentHubMedia, HUB_EMPTY_REPLY, resolveHubEmptyReply } from "./HubEmptyReply";

// Agente de IA nos canais do hub (Instagram, Facebook, WhatsApp oficial).
//
// O agente do WhatsApp roda dentro do listener da Baileys e depende do socket
// (JID, presença, envio pelo wbot). Aqui não existe socket: a conversa é uma
// thread do hub e a resposta sai pela API dele. Por isso o agente do hub tem
// execução própria, em vez de reaproveitar aquele caminho.
//
// O que ele compartilha com o agente do WhatsApp, e que antes não tinha:
//
// - O perfil da empresa, para falar do negócio do cliente e não genericamente.
// - A base de conhecimento do agente (PDF, imagem, link, dados da empresa).
// - As ferramentas de CRM, para o lead do Instagram andar no funil igual ao do
//   WhatsApp. Um lead que chega pelo Direct valia menos que um do WhatsApp só
//   porque o código de um canal sabia mexer no Kanban e o do outro não.
//
// Ficam de fora as ferramentas que dependem do socket da Baileys (enviar
// produto, arquivo, reação, presença): não existe wbot aqui para executá-las,
// e oferecê-las ao modelo só produziria chamada que falha no meio da conversa.

const CHANNEL_TYPES: Record<string, string> = {
  instagram: "instagram",
  facebook: "facebook",
  tiktok: "tiktok",
  whatsapp: "whatsapp_official"
};

// Teto de idas e voltas com ferramenta. Duas rodadas cobrem o caso real
// (consultar o funil, agir, responder); mais que isso é o modelo em laço, e
// cada rodada é uma cobrança a mais no crédito da empresa.
const MAX_TOOL_ROUNDS = 2;

const buildHistory = async (
  ticket: Ticket,
  maxMessages: number
): Promise<{ role: "user" | "assistant"; content: string }[]> => {
  const messages = await Message.findAll({
    where: {
      ticketId: ticket.id,
      body: { [Op.ne]: "" },
      mediaType: { [Op.or]: [null, "text", "chat", "conversation", "extendedTextMessage"] }
    },
    order: [["createdAt", "DESC"]],
    limit: Math.max(2, Math.min(40, maxMessages || 10))
  });

  return messages
    .reverse()
    .map(message => ({
      role: (message.fromMe ? "assistant" : "user") as "user" | "assistant",
      content: String(message.body || "").trim()
    }))
    .filter(item => item.content);
};

// Ferramentas que o agente ligou na tela E que funcionam sem o socket do
// WhatsApp. Hoje isso é o conjunto de ações compartilhadas definido pelo
// executor comum, para não abrir ferramentas que dependem de transporte.
// A checagem usa isAgentActionName e não uma lista repetida aqui para que uma
// ação compartilhável nova passe a
// valer nos canais do hub sem ninguém lembrar de mexer neste arquivo.
const resolveHubTools = async (
  promptId: number | null | undefined,
  companyId: number,
  // Lista explícita (agente inline do construtor de fluxo). Sem ela, a lista
  // vem das ferramentas gravadas do agente salvo.
  explicitTools?: string[] | null
): Promise<any[]> => {
  const nomes: string[] = promptId
    ? (await ListPromptToolSettingsService({ companyId, promptId, surface: "hub" })) || []
    : Array.isArray(explicitTools)
    ? explicitTools
    : [];

  const habilitadas = new Set(
    nomes.map(nome => String(nome || "").trim().toLowerCase()).filter(Boolean)
  );

  if (!habilitadas.size) return [];

  return openAiTools.filter(
    tool =>
      isAgentActionName(tool.function.name) && habilitadas.has(tool.function.name)
  );
};

const buildKnowledgeSection = async (
  prompt: { id?: number | null; knowledgeBase?: any[] | null; knowledgeSourceMode?: string | null },
  companyId: number,
  query: string
): Promise<string> => {
  const items = await resolveAgentKnowledgeBase(
    companyId,
    prompt.knowledgeSourceMode,
    prompt.knowledgeBase,
    query,
    { limit: 4, timeoutMs: 2500, surface: "hub" }
  );
  if (!items.length) return "";

  try {
    // Mesmo teto do caminho do WhatsApp: base grande demais estoura o contexto
    // e o modelo passa a ignorar justamente a última mensagem do cliente.
    const processed = await processKnowledgeBaseItems(items.slice(0, 8), {
      companyId
    });
    return buildKnowledgeBasePromptSection(processed);
  } catch (err: any) {
    // Conhecimento indisponível nunca derruba o atendimento: o agente responde
    // com a persona e o perfil, que é o que ele tinha antes desta camada.
    logger.warn(
      `[HubAgent] falha ao montar a base de conhecimento do agente ${prompt.id ?? "inline"}: ${err?.message}`
    );
    return "";
  }
};

// Configuração de quebra/digitação do agente (Configuração IA do prompt), com
// os mesmos padrões usados no WhatsApp. Serve tanto para picar a resposta
// quanto para dizer ao modelo, no prompt, como escrever em blocos.
const buildHubSplitConfig = (config?: Record<string, any> | null) => ({
  splitMessagesEnabled: config?.splitMessagesEnabled !== false,
  maxMessagesPerReply: Number(config?.maxMessagesPerReply) || 3,
  maxCharsPerMessage: Number(config?.maxCharsPerMessage) || 300,
  typingSimulationEnabled: config?.typingSimulationEnabled !== false,
  typingDelayMinMs: Number(config?.typingDelayMinMs) || 800,
  typingDelayMaxMs: Number(config?.typingDelayMaxMs) || 2500,
  breakStrategy: "smart" as const
});

// Envio humanizado, com os mesmos padrões do agente do WhatsApp. Aqui não há
// presença "digitando" na API do hub, então a pausa entre as partes é o que
// sobra da simulação — e ainda assim é ela que evita o bloco de texto único
// que denuncia robô no Direct.
const enviarResposta = async (
  texto: string,
  config: Record<string, any>,
  ticket: Ticket,
  contact: Contact,
  connection: Whatsapp
): Promise<void> => {
  const splitConfig = buildHubSplitConfig(config);

  const partes = splitAgentReply(texto, splitConfig).filter(parte =>
    String(parte || "").trim()
  );

  for (let i = 0; i < partes.length; i += 1) {
    if (i > 0 && splitConfig.typingSimulationEnabled) {
      const base = getTypingDelay(splitConfig);
      const delay = Math.min(4500, Math.max(base, partes[i].length * 25));
      // eslint-disable-next-line no-await-in-loop
      await new Promise(resolve => setTimeout(resolve, delay));
    }
    // eslint-disable-next-line no-await-in-loop
    await SendZernioTextMessageService({
      body: partes[i].trim(),
      ticket,
      contact,
      connection
    });
  }
};

// Execução com ferramentas, pelo protocolo nativo de function calling. Só vale
// para provedores compatíveis com a API da OpenAI: o Gemini tem declaração
// própria e cai no caminho sem ferramentas, que é o que ele já fazia.
const responderComFerramentas = async ({
  apiKey,
  provider,
  model,
  systemPrompt,
  history,
  text,
  tools,
  temperature,
  maxTokens,
  ticket,
  contact,
  promptId,
  companyId
}: {
  apiKey: string;
  provider: string;
  model: string;
  systemPrompt: string;
  history: { role: "user" | "assistant"; content: string }[];
  text: string;
  tools: any[];
  temperature: number;
  maxTokens: number;
  ticket: Ticket;
  contact: Contact;
  promptId: number | null;
  companyId: number;
}): Promise<string> => {
  const { default: OpenAI } = await import("openai");
  const client = createProviderChatClient(provider, {
    apiKey,
    baseURL: getProviderBaseURL(provider),
    timeout: Number(process.env.AI_REQUEST_TIMEOUT_MS) || 45000,
    maxRetries: 1
  });

  const messages: any[] = [
    { role: "system", content: systemPrompt },
    ...history,
    { role: "user", content: text }
  ];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
    // Na última rodada as ferramentas saem da chamada: o modelo precisa
    // FALAR com o cliente. Deixá-las disponíveis aqui é como o agente termina
    // o turno tendo mexido no funil e não tendo respondido nada.
    const podeUsarFerramentas = round < MAX_TOOL_ROUNDS && tools.length > 0;

    // eslint-disable-next-line no-await-in-loop
    const chat = await client.chat.completions.create({
      model,
      messages,
      ...(podeUsarFerramentas ? { tools, tool_choice: "auto" as const } : {}),
      temperature,
      max_tokens: maxTokens,
      ...(providerRequestExtras(provider) as any)
    });

    const message = chat.choices[0]?.message;
    if (!message) return "";

    const calls = message.tool_calls || [];
    if (!calls.length) {
      return stripReasoning(message.content);
    }

    messages.push(message);

    for (const call of calls) {
      if (call.type !== "function") continue;

      let resultado: any;
      if (!podeUsarFerramentas || !isAgentActionName(call.function.name) || !tools.some(tool => tool.function.name === call.function.name)) {
        // Ferramenta fora do que este canal executa. A recusa volta como
        // resultado, e não como exceção, para o turno continuar vivo: o
        // cliente não pode ficar sem resposta por causa disso.
        resultado = {
          success: false,
          reason: "ferramenta_indisponivel_neste_canal"
        };
      } else {
        let args: any = {};
        try {
          args = JSON.parse(call.function.arguments || "{}");
        } catch {
          args = {};
        }
        // eslint-disable-next-line no-await-in-loop
        try {
          resultado = await executeAgentAction({
            companyId,
            promptId,
            surface: "hub",
            toolName: call.function.name,
            allowedTools: tools.map(tool => tool.function.name),
            args,
            ticket,
            contact
          });
        } catch (error: any) {
          resultado = {
            success: false,
            reason: error?.statusCode === 403 ? "tool_not_authorized" : "tool_execution_failed"
          };
        }
      }

      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(resultado)
      });
    }
  }

  return "";
};

// O que o executor precisa saber de um agente. Um Prompt salvo satisfaz isto
// direto; o construtor de fluxo monta o mesmo objeto a partir da configuração
// do nó, com ou sem agente salvo por trás.
export interface HubAgentDefinition {
  id?: number | null;
  prompt: string;
  provider?: string | null;
  model?: string | null;
  aiUsageMode?: string | null;
  temperature?: number | string | null;
  maxTokens?: number | string | null;
  maxMessages?: number | string | null;
  knowledgeBase?: any[] | null;
  knowledgeSourceMode?: string | null;
  config?: Record<string, any> | null;
  // Ferramentas explícitas (agente inline). Ausente = ler do agente salvo.
  toolsEnabled?: string[] | null;
  // Chave própria informada no nó: pula a resolução de créditos.
  apiKey?: string | null;
}

export interface RunHubAgentParams {
  companyId: number;
  connection: Whatsapp;
  ticket: Ticket;
  contact: Contact;
  text: string;
  platform: string;
  agent: HubAgentDefinition;
  origem?: string;
  // Vindo da fila de retentativa: erro de provedor estoura para a fila.
  retry?: { fromQueue?: boolean; attempt?: number } | null;
  // @usuario do remetente: vai no payload da fila para o vínculo por @
  // continuar valendo na retentativa.
  senderUsername?: string | null;
}

// Gera e envia a resposta de UM agente num ticket do hub. É o miolo comum do
// agente vinculado ao canal e do nó "Agente IA Direto" do construtor de fluxo:
// os dois montam o mesmo prompt (perfil da empresa, persona, conhecimento,
// regras do canal), usam as mesmas ferramentas de CRM e respondem dividido em
// partes. Devolve true quando respondeu.
export const runHubAgentReply = async ({
  companyId,
  connection,
  ticket,
  contact,
  text,
  platform,
  agent,
  origem = "HubAgent",
  retry = null,
  senderUsername = null
}: RunHubAgentParams): Promise<boolean> => {
  let runtimeConfig: Awaited<ReturnType<typeof buildPromptRuntimeConfig>> | null =
    null;

  try {
    // Chave própria gravada no nó do fluxo: usa como veio. Sem ela, a
    // resolução normal (créditos do sistema ou chave da empresa).
    if (agent.apiKey && String(agent.aiUsageMode || "own") === "own") {
      runtimeConfig = {
        provider: String(agent.provider || "openai") as any,
        model: String(agent.model || ""),
        apiKey: String(agent.apiKey),
        usageMode: "own" as any,
        shouldConsumeCredits: false,
        creditInfo: null as any
      } as any;
    } else {
      runtimeConfig = await buildPromptRuntimeConfig(
        {
          id: agent.id ?? null,
          provider: agent.provider || "openai",
          model: agent.model || null,
          aiUsageMode: agent.aiUsageMode || "system"
        } as any,
        companyId
      );
    }

    const [perfilBloco, conhecimento, ferramentas, history] = await Promise.all([
      buildCompanyProfileBlock(companyId),
      buildKnowledgeSection(agent, companyId, text),
      resolveHubTools(agent.id ?? null, companyId, agent.toolsEnabled ?? undefined),
      buildHistory(ticket, Number(agent.maxMessages))
    ]);

    const systemPrompt = [
      perfilBloco,
      String(agent.prompt || "").trim(),
      conhecimento,
      [
        "Regras do canal:",
        "- Responda em português do Brasil.",
        "- Entregue somente a resposta ao cliente, sem comentários sobre si mesmo.",
        "- Seja objetivo: a conversa acontece em rede social, não em e-mail.",
        "- Nunca invente preços, prazos, estoque ou condições que não estejam no seu contexto.",
        buildSplitPromptRules(buildHubSplitConfig(agent.config))
      ].join("\n"),
      buildAgentActionInstructions(
        ferramentas.map(tool => tool.function.name),
        "hub"
      ),
      ferramentas.some(tool => isCrmToolName(tool.function.name))
        ? [
            "Funil de vendas (trabalho interno, o cliente nunca fica sabendo):",
            "- Chame get_crm_context antes de qualquer decisão comercial.",
            "- Mova o card quando a conversa avançar de verdade (pediu proposta,",
            "  aceitou a reunião, mandou os dados). Mensagem simpática não move card.",
            "- Registre o que a pessoa quer e por quanto assim que ela disser.",
            "- Só feche como ganho ou perda com confirmação clara.",
            "- Chame request_human_handoff quando a pessoa pedir gente, ficar",
            "  irritada ou exigir decisão que não é sua. Depois disso, avise que",
            "  alguém do time assume e pare."
          ].join("\n")
        : ""
    ]
      .filter(bloco => String(bloco || "").trim())
      .join("\n\n");

    const temperature = Number(agent.temperature) || 0.7;
    const maxTokens = Number(agent.maxTokens) || 700;
    const model = runtimeConfig.model || agent.model || undefined;

    // Habilidades e subagentes anexados ao agente (mesma orquestração do
    // WhatsApp): bloco de habilidades no prompt, roteamento e guardas.
    const orchestration = await prepareOrchestration(
      companyId,
      (agent.config as any)?.orchestration,
      "agent"
    ).catch(() => null);
    const systemPromptWithSkills = orchestration?.skillsBlock
      ? `${systemPrompt}${orchestration.skillsBlock}`
      : systemPrompt;
    const agentRuntime = {
      provider: runtimeConfig.provider,
      apiKey: runtimeConfig.apiKey,
      model: runtimeConfig.model,
      usageMode: runtimeConfig.usageMode === "own" ? ("own" as const) : ("system" as const)
    };
    const factContext = [perfilBloco, String(agent.prompt || "").trim(), conhecimento].filter(Boolean).join("\n\n");

    const routedTo = orchestration?.routing?.length
      ? await routeToSubagent({ companyId, runtime: agentRuntime, prepared: orchestration, text, history })
      : null;
    const routed = routedTo
      ? await runRoutedSubagent({
          companyId,
          runtime: agentRuntime,
          subagent: routedTo,
          text,
          history,
          contact,
          context: factContext
        })
      : null;

    let reply = "";
    let sentMediaCount = 0;

    if (routed?.handled) {
      reply = routed.reply;
      sentMediaCount = await countSentHubMedia(
        routed.media,
        item => SendZernioAttachmentService({ ticket, contact, connection, url: item.publicUrl, name: item.name }),
        (err: any) => logger.warn(`[${origem}] mídia do subagente falhou: ${err?.message}`)
      );
    } else if (runtimeConfig.provider !== "gemini" && ferramentas.length) {
      reply = await responderComFerramentas({
        apiKey: runtimeConfig.apiKey,
        provider: runtimeConfig.provider,
        model: getProviderDefaultModel(runtimeConfig.provider, model),
        systemPrompt: systemPromptWithSkills,
        history,
        text,
        tools: ferramentas,
        temperature,
        maxTokens,
        ticket,
        contact,
        promptId: Number(agent.id) || null,
        companyId
      });
    } else {
      const conversation = history
        .map(item => `${item.role === "assistant" ? "Atendente" : "Cliente"}: ${item.content}`)
        .join("\n");

      const userPrompt = [
        conversation ? `Conversa até aqui:\n${conversation}` : "",
        `Última mensagem do cliente: ${text}`,
        "Responda a essa última mensagem."
      ]
        .filter(Boolean)
        .join("\n\n");

      reply = await executeAICompletion(
        runtimeConfig.provider,
        runtimeConfig.apiKey,
        model,
        systemPromptWithSkills,
        userPrompt,
        { temperature, maxTokens }
      );
    }

    const guarded = await guardReply({
      companyId,
      runtime: agentRuntime,
      prepared: orchestration,
      reply: stripReasoning(reply),
      customerText: text,
      factContext: routed?.handled
        ? undefined
        : `${factContext}\n\nCONVERSA:\n${history
            .slice(-8)
            .map(item => `${item.role === "assistant" ? "Atendente" : "Cliente"}: ${item.content}`)
            .join("\n")}`
    });
    const cleaned = resolveHubEmptyReply(guarded.reply, sentMediaCount);
    if (cleaned === HUB_EMPTY_REPLY) {
      logger.warn(`[${origem}] resposta vazia companyId=${companyId} ticketId=${ticket.id}`);
    }

    if (cleaned) await enviarResposta(cleaned, agent.config || {}, ticket, contact, connection);

    await finalizeAIUsage({
      companyId,
      provider: runtimeConfig.provider,
      usageMode: runtimeConfig.usageMode,
      requestType: "agent",
      status: "success"
    }).catch(() => undefined);

    logger.info(
      `[${origem}] respondido companyId=${companyId} ticketId=${ticket.id} ` +
        `canal=${platform} promptId=${agent.id ?? "inline"} ` +
        `ferramentas=${ferramentas.length}`
    );
    return true;
  } catch (err: any) {
    if (runtimeConfig) {
      await finalizeAIUsage({
        companyId,
        provider: runtimeConfig.provider,
        usageMode: runtimeConfig.usageMode,
        requestType: "agent",
        status: "error",
        errorCode: err?.message || "unknown"
      }).catch(() => undefined);
    }
    logger.error(
      `[${origem}] falha ao responder companyId=${companyId} ticketId=${ticket.id}: ${err?.message}`
    );
    // Fila de retentativa: erro de provedor/rede volta para a fila e é
    // refeito com backoff até responder.
    if (retry?.fromQueue) throw err;
    if (isRetryableAgentError(err)) {
      await enqueueAgentReplyRetry({
        kind: "hub",
        companyId,
        ticketId: ticket.id,
        contactId: contact.id,
        whatsappId: connection.id,
        promptId: Number(agent.id) || null,
        text,
        inboundAt: null,
        platform,
        senderUsername: senderUsername || null,
        reason: String(err?.message || "").slice(0, 200)
      });
    }
    return false;
  }
};

export interface HubAgentParams {
  companyId: number;
  connection: Whatsapp;
  ticket: Ticket;
  contact: Contact;
  body: string;
  platform: string;
  // @usuario de quem mandou, quando a plataforma informa. É o que permite ao
  // filtro do vínculo aceitar "@joao.silva" além do id numérico da conta.
  senderUsername?: string | null;
  retry?: { fromQueue?: boolean; attempt?: number } | null;
}

// Responde quando existe agente vinculado ao canal. Devolve true só nesse
// caso — qualquer outra mensagem segue o caminho normal de atendimento.
export const handleHubPromptAgent = async ({
  companyId,
  connection,
  ticket,
  contact,
  body,
  platform,
  senderUsername,
  retry = null
}: HubAgentParams): Promise<boolean> => {
  const text = String(body || "").trim();
  if (!text) return false;

  // Cada motivo de pulo vai para o log. Antes o agente saía em silêncio, e a
  // investigação de "por que a IA não respondeu no Instagram" precisava abrir
  // o banco para descobrir que o ticket tinha atendente.
  const pular = (motivo: string): false => {
    logger.info(
      `[HubAgent] pulado companyId=${companyId} ticketId=${ticket.id} ` +
        `canal=${platform} motivo=${motivo}`
    );
    return false;
  };

  // Mesma regra do WhatsApp: atendente no ticket não impede a IA. Quem segura
  // é o portão: Pausar/Desligar IA na conversa, etapa do funil, Ações de IA
  // e "Desabilitar chatbot" do contato.
  const portao = await checkInternalAiGate({
    ticketId: ticket.id,
    contactId: contact.id,
    companyId,
    origem: "HubAgent"
  });
  if (portao.blocked) return pular(portao.reason || "bloqueado");

  const channelType = CHANNEL_TYPES[String(platform || "").toLowerCase()];
  if (!channelType) return pular(`plataforma_sem_suporte(${platform})`);

  const prompt: Prompt | null = await ResolvePromptChannelBindingService({
    companyId,
    channelType: channelType as any,
    whatsappId: connection.id,
    event: "message_received",
    contact: {
      number: contact.number,
      username: senderUsername,
      name: contact.name
    }
  }).catch(err => {
    logger.error(`[HubAgent] falha ao resolver agente do canal: ${err?.message}`);
    return null;
  });

  if (!prompt) return pular("sem_agente_ativo_ou_contato_fora_do_filtro");

  return runHubAgentReply({
    companyId,
    connection,
    ticket,
    contact,
    text,
    platform,
    retry,
    senderUsername: senderUsername || null,
    agent: {
      id: prompt.id,
      prompt: (prompt as any).prompt,
      provider: (prompt as any).provider,
      model: (prompt as any).model,
      aiUsageMode: (prompt as any).aiUsageMode,
      temperature: (prompt as any).temperature,
      maxTokens: (prompt as any).maxTokens,
      maxMessages: (prompt as any).maxMessages,
      knowledgeBase: (prompt as any).knowledgeBase,
      knowledgeSourceMode: (prompt as any).knowledgeSourceMode,
      config: (prompt as any).config
    }
  });
};

export default handleHubPromptAgent;
