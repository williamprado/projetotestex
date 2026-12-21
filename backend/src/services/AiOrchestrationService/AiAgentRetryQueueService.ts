import Prompt from "../../models/Prompt";
import Ticket from "../../models/Ticket";
import Contact from "../../models/Contact";
import Message from "../../models/Message";
import Whatsapp from "../../models/Whatsapp";
import { Op } from "sequelize";
import { getWbot } from "../../libs/wbot";
import logger from "../../utils/logger";
import { isRetryableProviderError } from "../AIProviderService/AIProviderService";

// Fila de retentativa das respostas do agente interno (mesma ideia da fila
// do Copiloto): quando o provedor de IA falha por cota, limite, instabilidade
// ou rede, a requisição vai para a fila e é refeita com backoff exponencial
// até responder ou esgotar as tentativas. A tarefa carrega só ids e o texto:
// o processador remonta a mensagem e o agente a partir do banco.

export const AI_AGENT_RETRY_JOB = "RetryReply";
export const AI_AGENT_RETRY_ATTEMPTS = Number(process.env.AI_AGENT_RETRY_ATTEMPTS) || 8;
export const AI_AGENT_RETRY_BACKOFF_MS = Number(process.env.AI_AGENT_RETRY_BACKOFF_MS) || 15000;

export interface AgentRetryPayload {
  kind: "whatsapp" | "hub";
  companyId: number;
  ticketId: number;
  contactId: number;
  whatsappId: number;
  promptId: number | null;
  // Texto da mensagem do cliente (ou transcrição do áudio).
  text: string;
  // Mensagem recebida que originou a resposta: usada para não responder duas
  // vezes se o agente já respondeu depois dela.
  inboundMessageId?: string | null;
  inboundAt?: string | null;
  remoteJid?: string | null;
  platform?: string | null;
  // @usuario do remetente no hub (filtro por @ do vínculo do canal).
  senderUsername?: string | null;
  reason?: string | null;
}

const NETWORK_ERROR_RE = /ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket hang up|timeout|fetch failed|network/i;

export const isRetryableAgentError = (err: any): boolean =>
  isRetryableProviderError(err) || NETWORK_ERROR_RE.test(String(err?.message || err?.code || ""));

let queueRef: any = null;
export const registerAgentRetryQueue = (queue: any) => {
  queueRef = queue;
};

// A fila é resolvida sob demanda: falhas nos primeiros segundos após o
// deploy (antes de startQueueProcess registrar a fila) também enfileiram.
const getQueue = async (): Promise<any> => {
  if (queueRef) return queueRef;
  try {
    const { aiAgentRetryQueue } = await import("../../queues");
    queueRef = aiAgentRetryQueue || null;
  } catch (err: any) {
    logger.warn(`[AiAgentRetry] fila indisponível: ${err?.message}`);
  }
  return queueRef;
};

// Momento da mensagem recebida (e não da falha): tudo o que o agente já
// enviou depois dela (parte 1 da resposta, PDF de uma tool, resposta de outra
// tentativa) conta como "já respondido" e o job é descartado.
//
// Message.id é serial inteiro; engines HTTP gravam o id cru do engine no
// key.id e a row com wid prefixado (ex.: "wacalls:73:3EB0..."). Buscar por
// id com string não numérica estoura 22P02 e mata o fallback no mesmo try —
// por isso o lookup é por wid, cobrindo id cru e as duas famílias de prefixo.
const resolveInboundAt = async (payload: AgentRetryPayload): Promise<string> => {
  if (payload.inboundAt) return payload.inboundAt;
  try {
    if (payload.inboundMessageId) {
      const own = await Message.findOne({
        where: {
          companyId: payload.companyId,
          wid: {
            [Op.in]: [
              String(payload.inboundMessageId),
              `wacalls:${payload.whatsappId}:${payload.inboundMessageId}`,
              `whatsmeow:${payload.whatsappId}:${payload.inboundMessageId}`
            ]
          }
        },
        attributes: ["id", "createdAt"]
      });
      if (own?.createdAt) return new Date(own.createdAt).toISOString();
    }
    const last = await Message.findOne({
      where: { companyId: payload.companyId, ticketId: payload.ticketId, fromMe: false },
      order: [["createdAt", "DESC"]],
      attributes: ["id", "createdAt"]
    });
    if (last?.createdAt) return new Date(last.createdAt).toISOString();
  } catch (err: any) {
    logger.warn(`[AiAgentRetry] inboundAt indisponível ticket=${payload.ticketId}: ${err?.message}`);
  }
  return new Date().toISOString();
};

export const enqueueAgentReplyRetry = async (payload: AgentRetryPayload): Promise<boolean> => {
  const queue = await getQueue();
  if (!queue) {
    logger.warn(`[AiAgentRetry] fila indisponível; resposta do ticket ${payload.ticketId} não será refeita`);
    return false;
  }
  try {
    const inboundAt = await resolveInboundAt(payload);
    // Com inboundMessageId o jobId é determinístico (dedupe de enfileiramentos
    // duplicados para a mesma mensagem). Sem id, timestamp+random evita perder
    // um retry numa colisão de milissegundo.
    const jobId = `agent-retry-${payload.ticketId}-${
      payload.inboundMessageId || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    }`;
    // Sem PII retida no Redis além do necessário: jobs concluídos saem na
    // hora e só os últimos 50 falhos ficam para diagnóstico.
    await queue.add(AI_AGENT_RETRY_JOB, { ...payload, inboundAt }, {
      jobId,
      attempts: AI_AGENT_RETRY_ATTEMPTS,
      backoff: { type: "exponential", delay: AI_AGENT_RETRY_BACKOFF_MS },
      removeOnComplete: true,
      removeOnFail: 50
    });
    logger.info(
      `[AiAgentRetry] enfileirado ticket=${payload.ticketId} companyId=${payload.companyId} motivo=${payload.reason || "erro do provedor"}`
    );
    return true;
  } catch (err: any) {
    logger.warn(`[AiAgentRetry] falha ao enfileirar ticket=${payload.ticketId}: ${err?.message}`);
    return false;
  }
};

// Já existe resposta da empresa depois da mensagem que falhou? Então outra
// tentativa (ou um atendente) já cuidou: não responde de novo.
const alreadyAnswered = async (payload: AgentRetryPayload): Promise<boolean> => {
  if (!payload.inboundAt) return false;
  const reply = await Message.findOne({
    where: {
      companyId: payload.companyId,
      ticketId: payload.ticketId,
      fromMe: true,
      isPrivate: { [Op.or]: [false, null] } as any,
      createdAt: { [Op.gt]: new Date(payload.inboundAt) }
    },
    attributes: ["id"]
  }).catch(() => null);
  return Boolean(reply);
};

export const handleAgentRetryJob = async (job: { data: AgentRetryPayload; attemptsMade?: number }): Promise<void> => {
  const payload = job.data;
  const attempt = Number(job.attemptsMade || 0) + 1;

  const ticket = await Ticket.findOne({ where: { id: payload.ticketId, companyId: payload.companyId } });
  if (!ticket || ticket.status === "closed") {
    logger.info(`[AiAgentRetry] ticket ${payload.ticketId} fechado/inexistente; descartando`);
    return;
  }
  if (await alreadyAnswered(payload)) {
    logger.info(`[AiAgentRetry] ticket ${payload.ticketId} já respondido; descartando`);
    return;
  }
  const contact = await Contact.findOne({ where: { id: payload.contactId, companyId: payload.companyId } });
  if (!contact) return;

  // Mesmo portão do fluxo normal: "Pausar/Desligar IA" na conversa, etapa do
  // funil ou contato com chatbot desabilitado entre a falha e a retentativa
  // descartam o job (o hub refaz essa checagem dentro de handleHubPromptAgent).
  const { checkInternalAiGate } = await import("../AiActionsServices/CheckInternalAiGateService");
  const portao = await checkInternalAiGate({
    ticketId: ticket.id,
    contactId: contact.id,
    companyId: payload.companyId,
    origem: "AiAgentRetry"
  });
  if (portao.blocked) {
    logger.info(`[AiAgentRetry] ticket ${payload.ticketId} bloqueado (${portao.reason}); descartando`);
    return;
  }

  if (payload.kind === "hub") {
    const connection = await Whatsapp.findOne({ where: { id: payload.whatsappId, companyId: payload.companyId } });
    if (!connection) return;
    const { handleHubPromptAgent } = await import("../ChannelHubService/HubPromptAgentService");
    try {
      const ok = await handleHubPromptAgent({
        companyId: payload.companyId,
        connection,
        ticket,
        contact,
        body: payload.text,
        platform: payload.platform || connection.channel || "instagram",
        senderUsername: payload.senderUsername ?? undefined,
        retry: { fromQueue: true, attempt }
      } as any);
      // false = pulo legítimo (portão, vínculo, filtro por @): não é falha.
      if (!ok) logger.info(`[AiAgentRetry] hub pulou ticket=${payload.ticketId}; descartando`);
    } catch (err: any) {
      // Só erro de provedor/rede volta para a fila; o resto é definitivo.
      if (isRetryableAgentError(err)) throw err;
      logger.warn(`[AiAgentRetry] erro definitivo hub ticket=${payload.ticketId}: ${err?.message}; descartando`);
    }
    return;
  }

  const prompt = payload.promptId
    ? await Prompt.findOne({ where: { id: payload.promptId, companyId: payload.companyId } })
    : null;
  if (!prompt) {
    logger.info(`[AiAgentRetry] prompt ${payload.promptId} não encontrado; descartando`);
    return;
  }

  // Sessão precisa estar neste processo; senão a fila tenta de novo (a
  // sessão pode estar subindo após um deploy). Conexões fora da Baileys
  // (whatsmeow/wacalls) resolvem pelo adapter — getWbot não as conhece e
  // toda retentativa falharia com ERR_WAPP_NOT_INITIALIZED.
  let wbot: any;
  try {
    // Row completa: WaCallsProvider lê wacallsSessionId no envio e o adapter
    // lê number — attributes parciais quebrariam a retentativa em silêncio.
    const whatsapp = await Whatsapp.findOne({
      where: { id: payload.whatsappId, companyId: payload.companyId }
    });
    const isAdapterEngine = Boolean(whatsapp && (
      whatsapp.provider === "whatsmeow" ||
      (whatsapp as any).channel === "whatsapp_whatsmeow" ||
      whatsapp.provider === "wacalls" ||
      (whatsapp as any).channel === "whatsapp_wacalls"
    ));
    if (isAdapterEngine && whatsapp) {
      // Desconectada deve REAGENDAR (a sessão pode voltar), não descartar:
      // o wrap "(network)" abaixo sinaliza erro reintentável à fila.
      if (String((whatsapp as any).status || "").toUpperCase() !== "CONNECTED") {
        throw new Error("sessão do canal ainda não está conectada");
      }
      const { getDispatchWbot } = await import("../whatsapp/ProviderWbotAdapter");
      wbot = await getDispatchWbot(whatsapp, payload.companyId);
    } else {
      wbot = getWbot(payload.whatsappId);
    }
  } catch (err: any) {
    throw new Error(`sessão do WhatsApp ${payload.whatsappId} indisponível: ${err?.message || "ERR_WAPP_NOT_INITIALIZED"} (network)`);
  }

  const { buildPromptRuntimeConfig } = await import("../AIProviderService/AIProviderService");
  const { default: ListPromptToolSettingsService } = await import("../PromptToolSettingService/ListPromptToolSettingsService");
  const runtimeConfig = await buildPromptRuntimeConfig(prompt as any, payload.companyId);
  const openAiSettings: any = {
    name: prompt.name,
    prompt: prompt.prompt,
    voice: prompt.voice,
    voiceKey: prompt.voiceKey,
    voiceRegion: prompt.voiceRegion,
    maxTokens: Number(prompt.maxTokens),
    temperature: Number(prompt.temperature),
    apiKey: runtimeConfig.apiKey,
    queueId: Number(prompt.queueId),
    maxMessages: Number(prompt.maxMessages),
    promptId: Number(prompt.id),
    provider: runtimeConfig.provider,
    model: runtimeConfig.model || prompt.model,
    aiUsageMode: runtimeConfig.usageMode,
    knowledgeBase: (prompt as any).knowledgeBase || [],
    config: (prompt as any).config || {}
  };
  try {
    openAiSettings.toolsEnabled = await ListPromptToolSettingsService({
      companyId: payload.companyId,
      promptId: prompt.id
    });
  } catch (err: any) {
    logger.warn(`[AiAgentRetry] toolsEnabled indisponível: ${err?.message}`);
  }

  // Mensagem sintética de texto: o agente só precisa do destino e do texto.
  // JID @lid do contato é o chatId canônico no engine wacalls/whatsmeow;
  // remontar PN a partir dos dígitos do LID faz o envio se perder.
  const contactLidJid = String(contact.remoteJid || "");
  const remoteJid =
    payload.remoteJid ||
    (contactLidJid.endsWith("@lid")
      ? contactLidJid
      : String(contact.number || "").includes("@")
        ? contact.number
        : `${String(contact.number || "").replace(/\D/g, "")}@s.whatsapp.net`);
  const syntheticMsg: any = {
    key: { id: payload.inboundMessageId || `retry-${Date.now()}`, remoteJid, fromMe: false },
    message: { conversation: payload.text }
  };

  const { handleOpenAi } = await import("../IntegrationsServices/OpenAiService");
  try {
    await handleOpenAi(openAiSettings, syntheticMsg, wbot, ticket, contact, undefined, undefined, {
      fromRetryQueue: true,
      attempt
    });
  } catch (err: any) {
    // Só erro de provedor/rede volta para a fila; chave inválida, JSON de
    // tool malformado e afins são definitivos e não merecem 8 tentativas.
    if (isRetryableAgentError(err)) throw err;
    logger.warn(`[AiAgentRetry] erro definitivo ticket=${payload.ticketId}: ${err?.message}; descartando`);
  }
};
