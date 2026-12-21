import fs from "fs";
import path from "path";
import mime from "mime-types";
import { createHash } from "crypto";
import { Op } from "sequelize";
import sequelize from "../../database";
import Whatsapp from "../../models/Whatsapp";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import Contact from "../../models/Contact";
import GroupDirectory from "../../models/GroupDirectory";
import { getIO } from "../../libs/socket";
import logger from "../../utils/logger";
import CreateOrUpdateContactService from "../ContactServices/CreateOrUpdateContactService";
import FindOrCreateTicketService from "../TicketServices/FindOrCreateTicketService";
import CreateMessageService from "../MessageServices/CreateMessageService";
import { stripCompanionDeviceSuffix } from "../../helpers/normalizeContactNumber";
import { waDownloadMessageMedia, waGroupRequest } from "./WaCallsClient";
import { groupProtocolMessageKind, groupProtocolMessageLabel, unwrapGroupProtocolMessage } from "../../helpers/groupProtocolMessage";

// Uma trava no banco serializa entregas inclusive entre réplicas do backend.
// O namespace do wid impede colisões entre conexões da mesma empresa.

// Agente de IA por canal (AstraCalls): espelha o fluxo do wbotMessageListener
// usado nas conexões Baileys — resolve o vínculo canal→agente, respeita o
// portão de IA ("Pausar/Desligar IA", etapa do funil, Ações de IA, chatbot
// desabilitado no contato) e responde pelo adapter do provider. Textos
// recebidos em rajada são agrupados na janela do buffer (default 4s,
// ajustável via WACALLS_AGENT_BUFFER_MS; lida na importação — mudar exige
// restart) para não disparar uma resposta por linha, igual ao WhatsApp.
// Janela de coalescência do buffer de rajada: mensagens chegando em sequência
// são agregadas numa única chamada do agente. 8s era lento demais para o
// atendimento (o cliente espera o dobro do tempo total). Default 4s, ajustável
// por ambiente sem novo deploy (WACALLS_AGENT_BUFFER_MS).
const WACALLS_AGENT_BUFFER_MS =
  Math.max(1000, Number(process.env.WACALLS_AGENT_BUFFER_MS) || 4000);
// Dono do disparo por ticket (o timer vive só no processo eleito; o texto
// agregado vive no Redis).
const wacallsAgentOwnerTimers: Record<number, any> = {};

interface WacallsAgentInvocation {
  whatsapp: Whatsapp;
  ticket: Ticket;
  contact: Contact;
  remoteJid: string;
  text: string;
  messageId: string;
  pushName?: string;
  timestamp?: number;
}

// Consome o buffer no disparo: LRANGE + DEL em MULTI é atômico, então um
// texto que chega exatamente no disparo ou vira parte desta resposta ou
// inicia o próximo ciclo — nunca é perdido nem duplicado. Janela rara: se o
// Redis falhar no drain, os textos permanecem na lista até expirar (20s) e a
// rajada daquele ciclo é perdida sem resposta — auto-cura no próximo push.
const drainWacallsAgentBuffer = async (
  listKey: string,
  ownerKey: string
): Promise<Array<{ text: string; remoteJid: string; messageId: string; pushName?: string; timestamp?: number }>> => {
  const cache = (await import("../../libs/cache")).default;
  const redis = cache.getRedisInstance();
  const multi = redis.multi();
  multi.lrange(listKey, 0, -1);
  multi.del(listKey);
  multi.del(ownerKey);
  const results: any[] = await multi.exec();
  const [items] = results.map((entry: any[]) => entry?.[1]);
  return (Array.isArray(items) ? items : [])
    .map(raw => {
      try {
        return JSON.parse(String(raw));
      } catch {
        return { text: String(raw), remoteJid: "", messageId: "" };
      }
    })
    .filter(item => item && String(item.text || "").trim());
};

const fireWacallsChannelAgent = async ({
  whatsapp,
  ticket,
  contact,
  listKey,
  ownerKey
}: {
  whatsapp: Whatsapp;
  ticket: Ticket;
  contact: Contact;
  listKey: string;
  ownerKey: string;
}): Promise<void> => {
  const companyId = whatsapp.companyId;
  try {
    const [
      { resolvePromptChannelBindingDecision, selectPromptForChannel },
      { checkInternalAiGate },
      { buildPromptRuntimeConfig },
      { default: ListPromptToolSettingsService },
      { handleOpenAi },
      { getDispatchWbot },
      { default: FindOrCreateATicketTrakingService }
    ] = await Promise.all([
      import("../PromptChannelBindingServices/ResolvePromptChannelBindingService"),
      import("../AiActionsServices/CheckInternalAiGateService"),
      import("../AIProviderService/AIProviderService"),
      import("../PromptToolSettingService/ListPromptToolSettingsService"),
      import("../IntegrationsServices/OpenAiService"),
      import("../whatsapp/ProviderWbotAdapter"),
      import("../TicketServices/FindOrCreateATicketTrakingService")
    ]);

    const buffered = await drainWacallsAgentBuffer(listKey, ownerKey);
    const combinedText = buffered.map(item => item.text).join(". ");
    if (!combinedText) return;
    const last = buffered[buffered.length - 1];
    const baseMsg = {
      key: { id: last.messageId, remoteJid: last.remoteJid, fromMe: false },
      pushName: last.pushName || "",
      message: { conversation: combinedText },
      messageTimestamp: last.timestamp
        ? Math.floor(Number(last.timestamp) / 1000)
        : Math.floor(Date.now() / 1000)
    };

    // Mesma regra da Baileys: falha ao consultar o vínculo NÃO cai no agente
    // legado — fail-closed para não responder sem o filtro de contatos.
    const decision = await resolvePromptChannelBindingDecision({
      companyId,
      channelType: "whatsapp",
      whatsappId: whatsapp.id,
      legacyPromptId: whatsapp.promptId,
      event: "message_received",
      // Filtro de contatos do vínculo: com lista preenchida, só quem está
      // nela recebe resposta do agente.
      contact: { number: contact.number, name: contact.name }
    }).catch((error: any) => {
      logger.error(
        `[WaCalls agent] erro ao resolver agente por canal companyId=${companyId} ticketId=${ticket.id}: ${error?.message}`
      );
      return { prompt: null, blocked: true };
    });
    const prompt = selectPromptForChannel(decision, null, companyId);
    // Agente legado gravado na própria conexão (promptId): o listener da
    // Baileys usa a instância incluída; aqui buscamos só quando o vínculo
    // por canal não resolveu ninguém.
    const effectivePrompt =
      prompt ||
      (whatsapp.promptId && !decision.blocked
        ? await (async () => {
            const Prompt = (await import("../../models/Prompt")).default;
            return Prompt.findOne({
              where: { id: whatsapp.promptId, companyId }
            });
          })()
        : null);
    if (!effectivePrompt) return;

    const portao = await checkInternalAiGate({
      ticketId: ticket.id,
      contactId: contact.id,
      companyId,
      origem: "AgenteWacalls"
    });
    if (portao.blocked) return;

    const runtimeConfig = await buildPromptRuntimeConfig(effectivePrompt as any, companyId);
    const openAiSettings: any = {
      name: (effectivePrompt as any).name,
      prompt: (effectivePrompt as any).prompt,
      voice: (effectivePrompt as any).voice,
      voiceKey: (effectivePrompt as any).voiceKey,
      voiceRegion: (effectivePrompt as any).voiceRegion,
      maxTokens: Number((effectivePrompt as any).maxTokens),
      temperature: Number((effectivePrompt as any).temperature),
      apiKey: runtimeConfig.apiKey,
      queueId: Number((effectivePrompt as any).queueId),
      maxMessages: Number((effectivePrompt as any).maxMessages),
      promptId: Number((effectivePrompt as any).id),
      provider: runtimeConfig.provider,
      model: runtimeConfig.model || (effectivePrompt as any).model,
      aiUsageMode: runtimeConfig.usageMode,
      knowledgeBase: (effectivePrompt as any).knowledgeBase || [],
      knowledgeSourceMode: (effectivePrompt as any).knowledgeSourceMode || "private",
      config: (effectivePrompt as any).config || {}
    };
    try {
      openAiSettings.toolsEnabled = await ListPromptToolSettingsService({
        companyId,
        promptId: (effectivePrompt as any)?.id ?? null
      });
    } catch (error) {
      console.error(`Erro ao carregar toolsEnabled (AstraCalls): ${error instanceof Error ? error.message : String(error)}`);
    }

    const ticketTraking = await FindOrCreateATicketTrakingService({
      ticketId: ticket.id,
      companyId,
      whatsappId: whatsapp.id
    });
    // O adapter cobre a superfície do wbot usada pelo handleOpenAi
    // (sendMessage/sendPresenceUpdate) para engines fora da Baileys.
    const dispatchWbot = await getDispatchWbot(whatsapp, companyId);
    await handleOpenAi(
      openAiSettings,
      baseMsg as any,
      dispatchWbot as any,
      ticket as any,
      contact as any,
      undefined,
      ticketTraking as any
    );
  } catch (error) {
    logger.error(
      `[WaCalls agent] falha ao responder com o agente companyId=${companyId} ticketId=${ticket.id}: ${error?.message}`
    );
  }
};

const scheduleWacallsChannelAgent = async ({
  whatsapp,
  ticket,
  contact,
  remoteJid,
  text,
  messageId,
  pushName,
  timestamp
}: WacallsAgentInvocation): Promise<void> => {
  const companyId = whatsapp.companyId;
  try {
    const cache = (await import("../../libs/cache")).default;
    const redis = cache.getRedisInstance();
    const listKey = `wacallsAgentBuffer:${companyId}:${ticket.id}`;
    const ownerKey = `${listKey}:owner`;
    // O texto agregado vive no Redis: o webhook HTTP do wacalls pode cair em
    // réplicas diferentes, e o processo eleito dono lê a lista COMPLETA no
    // disparo — um buffer só em memória geraria uma resposta por réplica.
    await redis.rpush(
      listKey,
      JSON.stringify({ text, remoteJid, messageId, pushName, timestamp })
    );
    await redis.expire(listKey, 20);
    // Uma única réplica agenda o disparo por ticket; as demais apenas
    // alimentam a lista. Janela configurável (default 4s) desde a primeira
    // mensagem.
    const elected = await redis.set(ownerKey, "1", "EX", 15, "NX");
    if (!elected) return;
    if (wacallsAgentOwnerTimers[ticket.id]) {
      clearTimeout(wacallsAgentOwnerTimers[ticket.id]);
    }
    wacallsAgentOwnerTimers[ticket.id] = setTimeout(() => {
      // Libera a entrada morta do mapa: o drain apagou o dono no Redis, e um
      // ciclo novo reelege.
      delete wacallsAgentOwnerTimers[ticket.id];
      fireWacallsChannelAgent({ whatsapp, ticket, contact, listKey, ownerKey }).catch(
        error => {
          logger.error(
            `[WaCalls agent] falha no disparo do agente companyId=${companyId} ticketId=${ticket.id}: ${error?.message}`
          );
        }
      );
    }, WACALLS_AGENT_BUFFER_MS);
  } catch (error) {
    logger.error(
      `[WaCalls agent] falha ao agendar agente companyId=${companyId} ticketId=${ticket?.id}: ${error?.message}`
    );
  }
};

export const handleWaCallsGroupEvent = async (
  session: string,
  event: string,
  data: any
): Promise<void> => {
  const whatsapp = await Whatsapp.findOne({
    where: { wacallsSessionId: session, channel: "whatsapp_wacalls" }
  });
  const chat = stripCompanionDeviceSuffix(String(data?.chat || ""));
  const isGroup = /^\d+(?:-\d+)?@g\.us$/.test(chat);
  const isPrivate = /^\d+@(s\.whatsapp\.net|lid)$/.test(chat);
  if (!whatsapp || (!isGroup && !isPrivate) || (isGroup && whatsapp.allowGroup === false)) return;
  if (event === "group_participants") {
    // Optional signed protocol event from engines that expose live joins.
    // A roster response is deliberately not interpreted as an arrival.
    if (!isGroup || data.action !== "add" || !data.id || !Array.isArray(data.participants)) return;
    const { handleGroupParticipantJoin } = await import("../GroupManagementServices/GroupBotParticipantService");
    for (const participant of data.participants.slice(0, 1000)) {
      const participantJid = typeof participant === "string" ? participant : participant?.phoneNumber || participant?.id;
      await handleGroupParticipantJoin({ companyId: whatsapp.companyId, whatsappId: whatsapp.id,
        groupJid: chat, participantJid: String(participantJid || ""), eventId: String(data.id) });
    }
    return;
  }
  if (!["message", "receipt"].includes(event)) return;
  let agentInvocation: WacallsAgentInvocation | null = null;
  await sequelize.transaction(async transaction => {
    const [locks]: any = await sequelize.query(
      "SELECT pg_try_advisory_xact_lock(:companyId, :connectionId) AS locked",
      {
        replacements: {
          companyId: whatsapp.companyId,
          connectionId: whatsapp.id
        },
        transaction
      }
    );
    // Não ocupar o pool esperando outra entrega: os serviços compartilhados
    // precisam de conexões adicionais enquanto esta transação segura a trava.
    if (!locks?.[0]?.locked) throw new Error("Group event is being processed");
    const { companyId } = whatsapp;
    if (event === "receipt") {
      const acknowledgements: Record<string, number> = {
        read: 3,
        "read-self": 3,
        played: 4,
        delivered: 2
      };
      const ack = acknowledgements[data.type] || 0;
      if (!ack || !Array.isArray(data.ids) || !data.ids.length) return;
      const messages = await Message.findAll({
        where: {
          companyId,
          fromMe: true,
          wid: {
            [Op.in]: data.ids.flatMap(id => [
              String(id),
              `wacalls:${whatsapp.id}:${String(id)}`
            ])
          }
        },
        include: [
          {
            model: Ticket,
            as: "ticket",
            required: true,
            where: { companyId, whatsappId: whatsapp.id }
          }
        ]
      });
      await Promise.all(
        messages
          .filter(message => Number(message.ack || 0) < ack)
          .map(async message => {
            await message.update({ ack });
            getIO()
              .of(String(companyId))
              .emit(`company-${companyId}-appMessage`, {
                action: "update",
                message
              });
          })
      );
      return;
    }
    if (!data.id) return;
    const fromMe = data.fromMe === true;
    const wid = `wacalls:${whatsapp.id}:${String(data.id)}`;
    if (await Message.findOne({ where: { companyId, wid } })) return;
    // Compatibilidade com envios do painel persistidos antes do namespace.
    if (
      fromMe &&
      (await Message.findOne({
        where: { companyId, wid: String(data.id) },
        include: [
          {
            model: Ticket,
            as: "ticket",
            required: true,
            where: { companyId, whatsappId: whatsapp.id }
          }
        ]
      }))
    )
      return;
    const raw = unwrapGroupProtocolMessage(data.raw);
    const protocolKind = groupProtocolMessageKind(raw);
    const media =
      raw.imageMessage ||
      raw.videoMessage ||
      raw.audioMessage ||
      raw.documentMessage ||
      raw.stickerMessage;
    const protocolText = String(data.text || media?.caption || "");
    let body = protocolText || (protocolKind ? groupProtocolMessageLabel(protocolKind) : "");
    let mediaType = "conversation";
    let mediaUrl: string | undefined;
    if (media) {
      const downloaded = await waDownloadMessageMedia(session, String(data.id));
      [mediaType] = downloaded.mimetype.split("/");
      const extension = mime.extension(downloaded.mimetype) || "bin";
      const folder = path.resolve(
        __dirname,
        "..",
        "..",
        "..",
        "public",
        `company${companyId}`
      );
      await fs.promises.mkdir(folder, { recursive: true });
      mediaUrl = `wacalls-${createHash("sha256")
        .update(wid)
        .digest("hex")}.${extension}`;
      await fs.promises.writeFile(
        path.join(folder, mediaUrl),
        downloaded.buffer
      );
      body =
        body || String(media.caption || media.fileName || "Mídia recebida");
    }
    if (!body) return;
    const sender = stripCompanionDeviceSuffix(String(data.sender || ""));
    let groupContact: Contact | undefined;
    let contact: Contact;
    if (isGroup) {
      const directory = await GroupDirectory.findOne({ where: { companyId, groupJid: chat } });
      const cachedContact = await Contact.findOne({ where: { companyId, isGroup: true, remoteJid: chat } });
      const metadata = directory || cachedContact
        ? { name: directory?.subject || cachedContact?.name }
        : await waGroupRequest(session, "get", `/${encodeURIComponent(chat)}`);
      groupContact = await CreateOrUpdateContactService({
        name: metadata?.name || metadata?.subject || chat,
        number: chat.split("@")[0], isGroup: true, companyId,
        whatsappId: whatsapp.id, remoteJid: chat, channel: "whatsapp"
      });
      const senderPhone = /^\d{8,15}$/.test(String(data.senderPhone || ""))
        ? `${data.senderPhone}@s.whatsapp.net` : sender;
      contact = !fromMe && /^\d+@s\.whatsapp\.net$/.test(senderPhone)
        ? await CreateOrUpdateContactService({
            name: data.pushName || senderPhone.split("@")[0], number: senderPhone.split("@")[0],
            companyId, whatsappId: whatsapp.id, remoteJid: senderPhone,
            ...(sender.endsWith("@lid") ? { lid: sender } : {}), channel: "whatsapp", isGroup: false
          }) : groupContact;
      if (!fromMe && contact === groupContact && data.pushName) body = `${data.pushName}: ${body}`;
    } else {
      // A private echo's senderPhone belongs to ourselves, never to its recipient.
      // LIDs remain opaque; only a real inbound senderPhone or a known mapping may resolve one.
      const phone = chat.endsWith("@s.whatsapp.net") ? chat.split("@")[0]
        : !fromMe && /^\d{8,15}$/.test(String(data.senderPhone || "")) ? String(data.senderPhone) : "";
      if (phone) {
        contact = await CreateOrUpdateContactService({
          name: !fromMe && data.pushName ? data.pushName : phone, number: phone,
          companyId, whatsappId: whatsapp.id, remoteJid: `${phone}@s.whatsapp.net`,
          ...(chat.endsWith("@lid") ? { lid: chat } : {}), channel: "whatsapp", isGroup: false
        });
      } else {
        // The shared contact service already represents unresolved LIDs as
        // lid-<opaque-id>, with remoteJid/lid preserved (never a fake phone).
        // This allows first-contact messages and replies over the same session.
        contact = await CreateOrUpdateContactService({
          name: !fromMe && data.pushName ? data.pushName : "Contato WhatsApp",
          number: "", remoteJid: chat, lid: chat, addressingMode: "lid",
          companyId, whatsappId: whatsapp.id, channel: "whatsapp", isGroup: false
        });
      }
    }
    const ticket = await FindOrCreateTicketService(
      contact,
      whatsapp,
      fromMe ? 0 : 1,
      companyId,
      null,
      null,
      groupContact,
      "whatsapp"
    );
    await CreateMessageService({
      companyId,
      messageData: {
        wid,
        ticketId: ticket.id,
        contactId: fromMe ? undefined : contact.id,
        body,
        fromMe,
        read: fromMe,
        ack: fromMe ? 2 : 0,
        mediaType,
        mediaUrl,
        remoteJid: chat,
        participant: sender,
        dataJson: JSON.stringify({ key: { id: String(data.id), remoteJid: chat, fromMe, ...(isGroup ? { participant: sender } : {}) }, message: Object.keys(raw).length ? raw : { conversation: body }, astraCallsId: String(data.id), groupBotText: protocolText, ...(protocolKind ? { groupBotType: protocolKind } : {}) }),
        timestamp: data.timestamp
          ? Math.floor(Number(data.timestamp) / 1000)
          : undefined
      } as any
    });
    await ticket.update({ lastMessage: body });
    logger.info(
      `[WaCalls messages] Message persisted companyId=${companyId} whatsappId=${whatsapp.id} ticketId=${ticket.id} mediaType=${mediaType}`
    );
    // Agente por canal: só texto privado recebido, fora de protocolos e
    // mídia (a leitura de mídia do wacalls ainda não entra na IA).
    if (!fromMe && isPrivate && !media && !protocolKind && body) {
      agentInvocation = {
        whatsapp,
        ticket,
        contact,
        remoteJid: chat,
        text: body,
        messageId: String(data.id),
        pushName: data.pushName,
        timestamp: data.timestamp ? Number(data.timestamp) : undefined
      };
    }
  });
  if (agentInvocation) await scheduleWacallsChannelAgent(agentInvocation);
};
