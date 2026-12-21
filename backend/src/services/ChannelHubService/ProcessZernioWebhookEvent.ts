import axios from "axios";
import { remoteContactPicture } from "../../helpers/contactPictureUrl";
import { getAccountHubSetting } from "./ZernioService";
import { Op } from "sequelize";
import Contact from "../../models/Contact";
import CompanyChannelHubSetting from "../../models/CompanyChannelHubSetting";
import Message from "../../models/Message";
import Whatsapp from "../../models/Whatsapp";
import ZernioWebhookEvent from "../../models/ZernioWebhookEvent";
import CreateMessageService from "../MessageServices/CreateMessageService";
import CreateOrUpdateTicketService from "../../HubEcosystem/services/CreateOrUpdateTicketService";
import { dispatch as webhookDispatch } from "../WebhookDispatch/WebhookDispatchService";
import { checkInternalAiGate } from "../AiActionsServices/CheckInternalAiGateService";
import logger from "../../utils/logger";
import {
  normalizeZernioMessage,
  resolveZernioContactSender,
  NormalizedZernioMessage
} from "./ZernioMessageNormalizer";
import { downloadHubMedia } from "./ZernioMediaService";

// Mídia do hub: onde o campo mediaUrl da mensagem vai apontar.
//
// Preferência é sempre o arquivo local. O endereço que o Zernio entrega no
// webhook é um link assinado da Meta que expira, e o próprio contrato manda não
// guardá-lo; guardando o arquivo, a conversa continua abrindo a mídia meses
// depois. Quando o download não dá certo, guardamos a rota de reemissão, que
// pede um endereço novo ao Zernio a cada abertura.
const resolveInboundMedia = async ({
  apiKey,
  companyId,
  normalized,
  messageId
}: {
  apiKey: string;
  companyId: number;
  normalized: NormalizedZernioMessage;
  messageId: string;
}): Promise<{ mediaType?: string; mediaUrl?: string }> => {
  const attachment = normalized.attachments?.[0];
  if (!attachment || !attachment.url) {
    return {
      mediaType: normalized.mediaType,
      mediaUrl: normalized.mediaUrl
    };
  }

  const downloaded = await downloadHubMedia({
    url: attachment.url,
    companyId,
    mediaType: attachment.type,
    apiKey
  });

  if (downloaded) {
    // O tipo real vem do arquivo. A Meta manda reel como "video" e post como
    // "share", mas um post pode ser vídeo: sem olhar o conteúdo, o vídeo abria
    // como imagem quebrada.
    const mime = downloaded.mimeType.toLowerCase();
    let mediaType = normalized.mediaType;
    if (mime.startsWith("video/")) mediaType = "video";
    else if (mime.startsWith("image/")) mediaType = "image";
    else if (mime.startsWith("audio/")) mediaType = "audio";
    else if (mime.startsWith("application/")) mediaType = "application";

    return { mediaType, mediaUrl: downloaded.fileName };
  }

  const base = `${process.env.BACKEND_URL || ""}${
    process.env.PROXY_PORT ? `:${process.env.PROXY_PORT}` : ""
  }`;
  if (!base) {
    return { mediaType: normalized.mediaType, mediaUrl: undefined };
  }

  return {
    mediaType: normalized.mediaType,
    mediaUrl: `${base}/hub-media/${encodeURIComponent(messageId)}/${
      attachment.index
    }`
  };
};

const getEventData = (eventRecord: ZernioWebhookEvent): any => {
  const body = eventRecord.payload || {};
  return body.data || body.payload || body;
};

const ensureZernioConnection = async ({
  companyId,
  accountId,
  platform,
  settingId
}: {
  companyId: number;
  accountId: string;
  platform: string;
  settingId: number;
}): Promise<Whatsapp> => {
  const existing = await Whatsapp.findOne({
    where: { companyId, zernioAccountId: accountId }
  });
  const safePlatform = String(platform || "social").toLowerCase();
  const displayNames: Record<string, string> = {
    instagram: "Instagram",
    facebook: "Facebook",
    whatsapp: "WhatsApp",
    tiktok: "TikTok"
  };
  const displayName = displayNames[safePlatform] || safePlatform;

  if (existing) {
    await existing.update({ channel: safePlatform, channelHubSettingId: settingId });
    return existing;
  }

  return Whatsapp.create({
    companyId,
    zernioAccountId: accountId,
    channelHubSettingId: settingId,
    name: displayName,
    number: `zernio:${accountId}`,
    // The Inbox and ticket services use the canonical social channel names.
    channel: safePlatform,
    provider: "zernio",
    status: "CONNECTED",
    session: "zernio",
    token: "",
    isDefault: false,
    allowGroup: false
  } as any);
};

const ensureZernioContact = async ({
  companyId,
  connection,
  platform,
  sender,
  conversation,
  profilePicUrl
}: {
  companyId: number;
  connection: Whatsapp;
  platform: string;
  sender: any;
  conversation: any;
  profilePicUrl?: string;
}): Promise<Contact> => {
  const senderId = String(
    sender?.id || sender?.userId || sender?.username || "unknown"
  );
  const number = `zernio:${platform}:${senderId}`;
  const remoteJid = `zernio:${platform}:${senderId}`;
  const name = String(
    sender?.name ||
      conversation?.participantName ||
      sender?.username ||
      conversation?.participantUsername ||
      senderId
  );
  const senderProfilePicUrl = String(
    sender?.picture ||
      sender?.authorPicture ||
      sender?.profilePicUrl ||
      sender?.profilePictureUrl ||
      sender?.avatar ||
      sender?.avatarUrl ||
      sender?.instagramProfile?.picture ||
      sender?.instagramProfile?.profilePicUrl ||
      sender?.participantPicture ||
      ""
  );
  const resolvedProfilePicUrl = remoteContactPicture(profilePicUrl || senderProfilePicUrl) || "";

  const existing = await Contact.findOne({ where: { companyId, number } });
  if (existing) {
    const existingName = String(existing.name || "").trim();
    const nameIsGeneric =
      !existingName ||
      existingName === senderId ||
      /^\d+$/.test(existingName) ||
      existingName.startsWith("zernio:");
    await existing.update({
      name: nameIsGeneric ? name : existing.name,
      profilePicUrl: resolvedProfilePicUrl || existing.profilePicUrl,
      remoteJid,
      channel: connection.channel,
      whatsappId: connection.id
    });
    return existing;
  }

  return Contact.create({
    companyId,
    number,
    name,
    email: "",
    profilePicUrl: resolvedProfilePicUrl,
    isGroup: false,
    channel: connection.channel,
    remoteJid,
    whatsappId: connection.id,
    acceptAudioMessage: true,
    active: true
  } as any);
};

export const resolveZernioContactProfile = async (
  apiKey: string,
  contactId: string,
  fallbackAvatar: string
): Promise<{ name: string; avatarUrl: string }> => {
  if (!contactId) return { name: "", avatarUrl: fallbackAvatar };

  try {
    const { data } = await axios.get(
      `${
        process.env.ZERNIO_BASE_URL || "https://zernio.com/api/v1"
      }/contacts/${contactId}`,
      {
        headers: { Authorization: `Bearer ${apiKey}` },
        timeout: 10000
      }
    );
    return {
      name: String(data?.contact?.name || ""),
      avatarUrl: String(
        fallbackAvatar ||
          data?.contact?.avatarUrl ||
          data?.contact?.profilePicUrl ||
          data?.contact?.profilePictureUrl ||
          data?.contact?.picture ||
          data?.channels?.find((channel: any) => channel?.avatarUrl)
            ?.avatarUrl ||
          ""
      )
    };
  } catch (error: any) {
    logger.warn(
      `[Zernio] falha ao buscar avatar do contato: ${error?.message}`
    );
    return { name: "", avatarUrl: fallbackAvatar };
  }
};

// Nome do participante da conversa.
//
// accountId é OBRIGATÓRIO na query deste endpoint. Sem ele a API responde 400,
// e como o catch aqui só registra um warn, a chamada vinha falhando em toda
// mensagem recebida sem ninguém notar — o nome nunca vinha daqui, sempre do
// texto de reserva.
//
// A foto NÃO sai daqui: a resposta da conversa não tem avatar nenhum. O
// instagramProfile do contrato carrega seguidores e verificação, não imagem.
// Quem tem a foto é GET /contacts/{contactId}, em avatarUrl.
const resolveZernioConversationProfile = async (
  apiKey: string,
  conversationId: string,
  accountId: string,
  fallbackName: string,
  fallbackAvatar: string
): Promise<{ name: string; avatarUrl: string }> => {
  if (!conversationId || !accountId) {
    return { name: fallbackName, avatarUrl: fallbackAvatar };
  }

  try {
    const { data } = await axios.get(
      `${
        process.env.ZERNIO_BASE_URL || "https://zernio.com/api/v1"
      }/inbox/conversations/${conversationId}`,
      {
        headers: { Authorization: `Bearer ${apiKey}` },
        params: { accountId },
        timeout: 10000
      }
    );
    const conversationData = data?.data || data?.conversation || data || {};
    const instagramProfile = conversationData?.instagramProfile || {};
    return {
      name: String(
        fallbackName ||
          conversationData?.authorName ||
          conversationData?.participantName ||
          instagramProfile?.name ||
          ""
      ),
      // O avatar só pode ser o que já veio: a conversa não devolve imagem.
      avatarUrl: fallbackAvatar
    };
  } catch (error: any) {
    logger.warn(
      `[Zernio] falha ao buscar perfil da conversa: ${error?.message}`
    );
    return { name: fallbackName, avatarUrl: fallbackAvatar };
  }
};

// ── Comentários ─────────────────────────────────────────────────────────────
// O hub entrega comentário de Instagram, Facebook, Threads, YouTube, LinkedIn,
// Bluesky, Reddit e TikTok. É por aqui que TikTok entra no construtor de fluxo:
// TikTok Business também entrega webhooks de direct; ambos usam o mesmo vínculo de conta.
//
// O comentário vira um atendimento como qualquer outra conversa: contato,
// ticket e mensagem. É isso que permite o fluxo responder, marcar etiqueta,
// mover no funil — os nós do executor todos trabalham sobre um ticket.
const processZernioComment = async (
  eventRecord: ZernioWebhookEvent
): Promise<void> => {
  const payload = eventRecord.payload || {};
  const data = getEventData(eventRecord);
  const comment = payload.comment || data.comment || data || {};
  const account = payload.account || data.account || {};

  const profileId = String(eventRecord.profileId || account.profileId || "");
  let setting = profileId ? await CompanyChannelHubSetting.findOne({
    where: { zernioProfileId: profileId, active: true }
  }) : null;

  const accountId = String(
    eventRecord.accountId || account.id || account.accountId || data.accountId || ""
  );
  if (!setting && accountId) {
    const local = await Whatsapp.findOne({ where: { zernioAccountId: accountId } });
    if (local) setting = await getAccountHubSetting(local.companyId, accountId);
  }
  const platform = String(
    comment.platform || account.platform || data.platform || "social"
  ).toLowerCase();
  const commentId = String(comment.id || data.commentId || "");
  const platformPostId = String(
    comment.platformPostId || comment.postId || data.platformPostId || ""
  );
  const text = String(comment.text || data.text || "").trim();
  const author = comment.author || data.author || {};
  const authorId = String(author.id || author.userId || "");

  if (!setting || !accountId || !commentId || !authorId) {
    throw new Error(
      `Zernio comment incomplete profileId=${profileId || "-"} ` +
        `accountId=${accountId || "-"} commentId=${commentId || "-"}`
    );
  }

  // Meta reentrega as respostas da própria conta como comentário. Responder a
  // elas faria a automação conversar consigo mesma.
  if (author.isOwnAccount === true) {
    await eventRecord.update({ status: "ignored" });
    return;
  }

  const connection = await ensureZernioConnection({
    companyId: setting.companyId,
    accountId,
    platform,
    settingId: setting.id
  });

  const contact = await ensureZernioContact({
    companyId: setting.companyId,
    connection,
    platform,
    sender: {
      id: authorId,
      name: author.name || author.username || authorId,
      username: author.username,
      picture: author.picture
    },
    conversation: {},
    profilePicUrl: author.picture || undefined
  });

  const ticket = await CreateOrUpdateTicketService({
    contactId: contact.id,
    channel: connection.channel,
    contents: [{ type: "text", text: text || "[comentário]" }],
    connection
  });

  // A referência do comentário fica gravada na mensagem: é ela que permite ao
  // envio do fluxo responder no direct de quem comentou, já que um comentário
  // ainda não tem conversa aberta.
  const existing = await Message.findOne({
    where: {
      companyId: setting.companyId,
      [Op.or]: [{ wid: commentId }, { externalMessageId: commentId }]
    }
  });
  // TikTok omits the author.isOwnAccount flag. Our stored reply identifies
  // its echo, so comment automations cannot respond to themselves.
  if (existing?.fromMe) {
    await eventRecord.update({ status: "ignored" });
    return;
  }

  const messageData = {
    wid: commentId,
    externalMessageId: commentId,
    body: text,
    contactId: contact.id,
    ticketId: ticket.id,
    fromMe: false,
    read: false,
    ack: 1,
    channel: connection.channel,
    dataJson: JSON.stringify({
      ...(eventRecord.payload || {}),
      zernioComment: {
        commentId,
        platformPostId,
        platform,
        accountId,
        isReply: Boolean(comment.isReply)
      }
    })
  } as any;

  const message = existing
    ? await existing.update(messageData)
    : await CreateMessageService({
        messageData,
        companyId: setting.companyId
      });

  await webhookDispatch("MESSAGE_RECEIVED", setting.companyId, {
    ticket: {
      id: ticket.id,
      status: ticket.status,
      contactId: contact.id,
      queueId: ticket.queueId,
      userId: ticket.userId,
      whatsappId: connection.id
    },
    contact: {
      id: contact.id,
      name: contact.name,
      number: contact.number,
      email: contact.email
    },
    message: {
      id: message.id,
      body: text,
      type: "comment",
      fromMe: false,
      externalMessageId: commentId,
      platform
    },
    whatsapp: {
      id: connection.id,
      name: connection.name,
      channel: connection.channel,
      provider: "zernio",
      zernioAccountId: accountId
    }
  });

  // Gatilho "Comentário recebido" do construtor de fluxo. As exclusões são as
  // mesmas da mensagem: ticket preso em outro fluxo ou em integração externa
  // não é atropelado por um fluxo novo; atendente não bloqueia, o portão da
  // IA (pausas) é que decide.
  const skipReasonSync = ticket.imported
    ? "imported"
    : ticket.useIntegration
    ? "automation_blocked"
    : ticket.flowWebhook
    ? "existing_flow_waiting_response"
    : null;
  const portaoComentario = skipReasonSync
    ? { blocked: false, reason: null }
    : await checkInternalAiGate({
        ticketId: ticket.id,
        contactId: contact.id,
        companyId: setting.companyId,
        origem: "FlowTriggerHubComment"
      });
  const skipReason =
    skipReasonSync || (portaoComentario.blocked ? portaoComentario.reason : null);

  if (skipReason) {
    logger.info(
      `[FLOWBUILDER_TRIGGER] hub_comment_skipped companyId=${setting.companyId} ` +
        `ticketId=${ticket.id} reason=${skipReason}`
    );
  } else {
    try {
      const { dispatchFlowTrigger } = await import(
        "../FlowBuilderService/FlowTriggerDispatchService"
      );
      const matched = await dispatchFlowTrigger(
        "social_comment_received",
        setting.companyId,
        {
          ticketId: ticket.id,
          whatsappId: connection.id,
          message: text,
          contactNumber: contact.number,
          contactName: contact.name,
          metadata: {
            contactId: contact.id,
            provider: "zernio",
            platform,
            commentId,
            platformPostId,
            isReply: Boolean(comment.isReply)
          }
        }
      );
      logger.info(
        `[FLOWBUILDER_TRIGGER] ${
          matched ? "hub_comment_matched" : "hub_comment_no_match"
        } companyId=${setting.companyId} ticketId=${ticket.id} platform=${platform}`
      );
    } catch (err: any) {
      logger.error(
        `[FLOWBUILDER_TRIGGER] hub_comment_dispatcher_error companyId=${setting.companyId} ` +
          `ticketId=${ticket.id} error=${err?.message}`
      );
    }
  }

  await eventRecord.update({ status: "processed", errorMessage: null });
  logger.info(
    `[Zernio] comment.received processado companyId=${setting.companyId} ` +
      `accountId=${accountId} commentId=${commentId} ticketId=${ticket.id}`
  );
};

export const processZernioWebhookEvent = async (
  eventRecord: ZernioWebhookEvent
): Promise<void> => {
  if (eventRecord.event === "comment.received") {
    await processZernioComment(eventRecord);
    return;
  }

  const isOutgoing = eventRecord.event === "message.sent";
  if (!isOutgoing && eventRecord.event !== "message.received") {
    await eventRecord.update({ status: "ignored" });
    return;
  }

  const payload = eventRecord.payload || {};
  const data = getEventData(eventRecord);
  const account = payload.account || data.account || {};
  const messagePayload = payload.message || data.message || {};
  const conversation = payload.conversation || data.conversation || {};
  const profileId = String(eventRecord.profileId || account.profileId || "");
  let setting = profileId ? await CompanyChannelHubSetting.findOne({
    where: { zernioProfileId: profileId, active: true }
  }) : null;
  const accountId = String(
    eventRecord.accountId ||
      account.id ||
      account.accountId ||
      data.accountId ||
      ""
  );
  if (!setting && accountId) {
    const local = await Whatsapp.findOne({ where: { zernioAccountId: accountId } });
    if (local) setting = await getAccountHubSetting(local.companyId, accountId);
  }
  const platform = String(
    messagePayload.platform || account.platform || data.platform || "social"
  ).toLowerCase();
  const conversationId = String(
    messagePayload.conversationId ||
      conversation.id ||
      data.conversationId ||
      data.threadId ||
      ""
  );
  const messageId = String(
    messagePayload.id ||
      data.messageId ||
      data.id ||
      messagePayload.platformMessageId ||
      eventRecord.eventId
  );
  const rawSender =
    messagePayload.sender || data.sender || data.contact || data.author || {};
  const sender = resolveZernioContactSender({
    event: eventRecord.event,
    sender: rawSender,
    conversation
  });
  const normalizedMessage = normalizeZernioMessage({
    message: messagePayload,
    data
  });

  if (!setting || !accountId || !conversationId || !sender?.id) {
    throw new Error(
      `Zernio message incomplete profileId=${profileId || "-"} ` +
        `accountId=${accountId || "-"} conversationId=${conversationId || "-"}`
    );
  }

  const connection = await ensureZernioConnection({
    companyId: setting.companyId,
    accountId,
    platform,
    settingId: setting.id
  });
  const contactProfile = await resolveZernioContactProfile(
    setting.apiKey,
    String(sender.contactId || ""),
    String(
      sender.picture ||
        sender.authorPicture ||
        sender.profilePicUrl ||
        sender.profilePictureUrl ||
        sender.avatar ||
        sender.avatarUrl ||
        sender.instagramProfile?.picture ||
        sender.instagramProfile?.profilePicUrl ||
        conversation.authorPicture ||
        conversation.authorAvatar ||
        conversation.profilePicture ||
        conversation.avatarUrl ||
        conversation.participantPicture ||
        ""
    )
  );
  const conversationProfile = await resolveZernioConversationProfile(
    setting.apiKey,
    conversationId,
    accountId,
    contactProfile.name || sender.name || "",
    contactProfile.avatarUrl
  );
  const contact = await ensureZernioContact({
    companyId: setting.companyId,
    connection,
    platform,
    sender: {
      ...sender,
      name: sender.name || contactProfile.name || conversationProfile.name
    },
    conversation,
    profilePicUrl: contactProfile.avatarUrl || conversationProfile.avatarUrl
  });
  const ticket = await CreateOrUpdateTicketService({
    contactId: contact.id,
    channel: connection.channel,
    contents: [{ type: "text", text: normalizedMessage.body }],
    connection
  });

  // Mídia: baixa enquanto o link da Meta ainda vale. Se falhar, a mensagem
  // aponta para a rota de reemissão em vez de guardar um endereço que expira.
  const resolvedMedia = await resolveInboundMedia({
    apiKey: setting.apiKey,
    companyId: setting.companyId,
    normalized: normalizedMessage,
    messageId
  });

  const messageData = {
    wid: messageId,
    externalMessageId: messageId,
    threadId: conversationId,
    body: normalizedMessage.body,
    contactId: contact.id,
    ticketId: ticket.id,
    fromMe: isOutgoing,
    read: isOutgoing,
    ack: isOutgoing ? 2 : 1,
    channel: connection.channel,
    mediaType: resolvedMedia.mediaType,
    mediaUrl: resolvedMedia.mediaUrl,
    dataJson: JSON.stringify(eventRecord.payload)
  } as any;

  // O envio cria uma mensagem local antes do webhook assíncrono. Reaproveite-a
  // mesmo se o id retornado pelo POST for diferente do id do evento.
  let existingMessage = await Message.findOne({
    where: {
      companyId: setting.companyId,
      [Op.or]: [{ wid: messageId }, { externalMessageId: messageId }]
    }
  });
  if (!existingMessage && isOutgoing) {
    existingMessage = await Message.findOne({
      where: {
        companyId: setting.companyId,
        threadId: conversationId,
        ticketId: ticket.id,
        fromMe: true,
        body: normalizedMessage.body,
        createdAt: { [Op.gte]: new Date(Date.now() - 10 * 60 * 1000) }
      },
      order: [["createdAt", "DESC"]]
    });
  }

  const message = existingMessage
    ? await existingMessage.update(messageData)
    : await CreateMessageService({
        messageData,
        companyId: setting.companyId
      });

  await webhookDispatch(
    isOutgoing ? "MESSAGE_SENT" : "MESSAGE_RECEIVED",
    setting.companyId,
    {
      ticket: {
        id: ticket.id,
        status: ticket.status,
        contactId: contact.id,
        queueId: ticket.queueId,
        userId: ticket.userId,
        whatsappId: connection.id
      },
      contact: {
        id: contact.id,
        name: contact.name,
        number: contact.number,
        email: contact.email
      },
      message: {
        id: message.id,
        body: message.body,
        type: normalizedMessage.mediaType || "text",
        fromMe: isOutgoing,
        externalMessageId: messageId,
        conversationId,
        platform
      },
      whatsapp: {
        id: connection.id,
        name: connection.name,
        channel: connection.channel,
        provider: "zernio",
        zernioAccountId: accountId
      }
    }
  );

  // Construtor de fluxo: mensagem que chega por um canal do hub (Instagram,
  // Facebook, WhatsApp oficial) dispara os mesmos gatilhos que uma mensagem do
  // WhatsApp — o filtro por conexão do gatilho já funciona porque cada conta
  // do hub tem um registro de conexão próprio.
  //
  // As exclusões repetem as do listener do WhatsApp: mensagem enviada por nós,
  // ticket já com atendente humano, ticket preso em outro fluxo ou em
  // integração externa não podem ser atropelados por um fluxo novo.
  // Copiloto por canal: o gestor também pode falar com ele por Instagram,
  // Facebook ou WhatsApp oficial, não só pelo WhatsApp da Baileys.
  let copilotHandled = false;
  if (!isOutgoing && !ticket.isGroup && !ticket.imported) {
    try {
      const { handleCopilotChannelMessage } = await import(
        "../AiCopilotService/AiCopilotChannelService"
      );
      copilotHandled = await handleCopilotChannelMessage({
        companyId: setting.companyId,
        whatsappId: connection.id,
        contactNumber: contact.number,
        body: normalizedMessage.body || ""
      });
    } catch (err: any) {
      logger.error(
        `[AiCopilotChannel] falha no roteamento hub companyId=${setting.companyId} ` +
          `ticketId=${ticket.id}: ${err?.message}`
      );
    }
  }

  // Fluxo esperando resposta (pergunta, menu, agente direto): a mensagem nova
  // e a RESPOSTA, e vai para o executor continuar de onde parou, como o
  // WhatsApp ja faz. Antes o hub descartava essa mensagem como
  // "existing_flow_waiting_response": pergunta nunca recebia resposta e o
  // agente direto nunca recebia a mensagem do cliente.
  let flowContinued = false;
  if (
    !isOutgoing &&
    !copilotHandled &&
    !ticket.isGroup &&
    ticket.flowWebhook &&
    ticket.flowStopped &&
    ticket.lastFlowId
  ) {
    try {
      const { FlowBuilderModel } = await import("../../models/FlowBuilder");
      const flow = await FlowBuilderModel.findOne({
        where: { company_id: setting.companyId, id: Number(ticket.flowStopped) }
      });

      if (flow) {
        const { ActionsWebhookService } = await import(
          "../WebhookService/ActionsWebhookService"
        );
        const texto = String(normalizedMessage.body || "").trim();
        // A Baileys entrega a mensagem como proto; aqui ela e sintetizada com
        // o que os nos leem (conversation e a chave), sem mais nada.
        const mensagemSintetica: any = {
          key: {
            remoteJid: contact.remoteJid || contact.number,
            fromMe: false,
            id: String(message.id)
          },
          message: { conversation: texto },
          messageTimestamp: Math.floor(Date.now() / 1000)
        };

        await ActionsWebhookService(
          connection.id,
          flow.id,
          setting.companyId,
          flow.flow["nodes"],
          flow.flow["connections"],
          ticket.lastFlowId,
          ticket.dataWebhook,
          "",
          ticket.hashFlowId || "",
          texto,
          ticket.id,
          { number: contact.number, name: contact.name, email: contact.email },
          mensagemSintetica
        );
        flowContinued = true;
        logger.info(
          `[FLOWBUILDER_TRIGGER] hub_flow_continued companyId=${setting.companyId} ` +
            `ticketId=${ticket.id} flowId=${flow.id} node=${ticket.lastFlowId}`
        );
      }
    } catch (err: any) {
      logger.error(
        `[FLOWBUILDER_TRIGGER] hub_flow_continue_error companyId=${setting.companyId} ` +
          `ticketId=${ticket.id} error=${err?.message}`
      );
    }
  }

  // Agente de IA vinculado ao canal: responde o cliente pelo proprio canal do
  // hub, com a persona e o provedor configurados na tela do Agente de IA.
  // Fica depois do Copiloto (que e conversa do gestor, nao atendimento) e
  // antes dos gatilhos, para nao haver duas respostas para a mesma mensagem.
  let agentHandled = false;
  if (!isOutgoing && !copilotHandled && !flowContinued && !ticket.isGroup && !ticket.imported) {
    try {
      const { handleHubPromptAgent } = await import("./HubPromptAgentService");
      agentHandled = await handleHubPromptAgent({
        companyId: setting.companyId,
        connection,
        ticket,
        contact,
        body: normalizedMessage.body || "",
        platform,
        senderUsername: sender?.username || conversation?.participantUsername || null
      });
    } catch (err: any) {
      logger.error(
        `[HubAgent] falha no roteamento companyId=${setting.companyId} ` +
          `ticketId=${ticket.id}: ${err?.message}`
      );
    }
  }

  if (!isOutgoing && !copilotHandled && !agentHandled && !flowContinued) {
    const skipReasonSync = ticket.imported
      ? "imported"
      : ticket.isGroup
      ? "group_not_supported"
      : ticket.useIntegration
      ? "automation_blocked"
      : ticket.flowWebhook
      ? "existing_flow_waiting_response"
      : null;
    // Atendente no ticket não bloqueia o gatilho; o portão da IA decide.
    const portaoGatilho = skipReasonSync
      ? { blocked: false, reason: null }
      : await checkInternalAiGate({
          ticketId: ticket.id,
          contactId: contact.id,
          companyId: setting.companyId,
          origem: "FlowTriggerHub"
        });
    const skipReason =
      skipReasonSync || (portaoGatilho.blocked ? portaoGatilho.reason : null);

    if (skipReason) {
      logger.info(
        `[FLOWBUILDER_TRIGGER] hub_check_skipped companyId=${setting.companyId} ` +
          `ticketId=${ticket.id} whatsappId=${connection.id} reason=${skipReason}`
      );
    } else {
      try {
        const { dispatchFlowTrigger } = await import(
          "../FlowBuilderService/FlowTriggerDispatchService"
        );
        const matched = await dispatchFlowTrigger(
          "message_received",
          setting.companyId,
          {
            ticketId: ticket.id,
            whatsappId: connection.id,
            message: normalizedMessage.body || "",
            contactNumber: contact.number,
            contactName: contact.name,
            metadata: {
              contactId: contact.id,
              provider: "zernio",
              platform,
              conversationId
            }
          }
        );
        logger.info(
          `[FLOWBUILDER_TRIGGER] ${
            matched ? "hub_trigger_matched" : "hub_trigger_no_match"
          } companyId=${setting.companyId} ticketId=${ticket.id} ` +
            `whatsappId=${connection.id} platform=${platform}`
        );
      } catch (err: any) {
        logger.error(
          `[FLOWBUILDER_TRIGGER] hub_dispatcher_error companyId=${setting.companyId} ` +
            `ticketId=${ticket.id} error=${err?.message}`
        );
      }
    }
  }

  await eventRecord.update({ status: "processed", errorMessage: null });
  logger.info(
    `[Zernio] ${eventRecord.event} processado companyId=${setting.companyId} ` +
      `accountId=${accountId} conversationId=${conversationId} ticketId=${ticket.id}`
  );
};

export const processZernioWebhookEventSafely = async (
  eventRecord: ZernioWebhookEvent
): Promise<void> => {
  try {
    await eventRecord.update({ status: "processing" });
    await processZernioWebhookEvent(eventRecord);
  } catch (error: any) {
    await eventRecord.update({
      status: "failed",
      errorMessage: String(error?.message || error).slice(0, 2000)
    });
    logger.error(
      `[Zernio] falha ao processar evento ${eventRecord.eventId}: ${
        error?.message || error
      }`
    );
  }
};
