import AiCopilotChannel from "../../models/AiCopilotChannel";
import AiCopilotConversation from "../../models/AiCopilotConversation";
import Whatsapp from "../../models/Whatsapp";
import AiCopilotChatService from "./AiCopilotChatService";
import type { CopilotAttachment } from "./AiCopilotAttachmentService";
import { SendMessage } from "../../helpers/SendMessage";
import logger from "../../utils/logger";
import {
  onlyDigits,
  phoneNumberMatches as numberMatches
} from "../../helpers/phoneNumberMatch";

// Copiloto pelo canal: o gestor pergunta pelo WhatsApp (ou Instagram, ou
// Facebook) e recebe a resposta com os dados reais da operação, sem precisar
// abrir a plataforma.
//
// Regra de acesso: só respondemos a números que o próprio gestor liberou. O
// Copiloto tem acesso a funil, faturamento e desempenho da equipe — responder
// a um desconhecido seria entregar a operação inteira a quem mandasse uma
// mensagem para a conexão.

const ensureConversation = async (
  channel: AiCopilotChannel
): Promise<AiCopilotConversation> => {
  const existing = await AiCopilotConversation.findOne({
    where: {
      companyId: channel.companyId,
      userId: channel.userId,
      title: `Canal: ${channel.id}`
    },
    order: [["id", "DESC"]]
  });
  if (existing) return existing;

  return AiCopilotConversation.create({
    companyId: channel.companyId,
    userId: channel.userId,
    title: `Canal: ${channel.id}`
  } as any);
};

// A conexão é canal do Copiloto e o número está na lista liberada? Usado
// antes de baixar mídia, para não gastar download com mensagem de cliente.
export const isCopilotChannelSender = async (
  companyId: number,
  whatsappId: number,
  contactNumber?: string | null
): Promise<boolean> => {
  const channel = await AiCopilotChannel.findOne({
    where: { companyId, whatsappId, active: true }
  });
  if (!channel) return false;
  const allowed = Array.isArray(channel.allowedNumbers) ? channel.allowedNumbers : [];
  return allowed.some(item => numberMatches(item, contactNumber || ""));
};

export interface CopilotInboundParams {
  companyId: number;
  whatsappId: number;
  contactNumber?: string | null;
  body?: string | null;
  // Imagem/vídeo que veio junto (já salvo na pasta do Copiloto da empresa).
  attachments?: CopilotAttachment[] | null;
}

// Responde quando a mensagem é para o Copiloto. Devolve true só nesse caso —
// qualquer outra mensagem segue o caminho normal de atendimento.
export const handleCopilotChannelMessage = async ({
  companyId,
  whatsappId,
  contactNumber,
  body,
  attachments
}: CopilotInboundParams): Promise<boolean> => {
  const text = String(body || "").trim();
  const anexos = Array.isArray(attachments) ? attachments.filter(a => a?.url) : [];
  if (!text && !anexos.length) return false;

  const channel = await AiCopilotChannel.findOne({
    where: { companyId, whatsappId, active: true }
  });
  if (!channel) return false;

  const allowed = Array.isArray(channel.allowedNumbers)
    ? channel.allowedNumbers
    : [];
  if (!allowed.length) return false;
  if (!allowed.some(item => numberMatches(item, contactNumber || ""))) {
    // Só os quatro últimos dígitos no log: o suficiente para o suporte
    // conferir contra a lista sem despejar telefone inteiro no arquivo.
    logger.info(
      `[AiCopilotChannel] número não autorizado companyId=${companyId} ` +
        `whatsappId=${whatsappId} recebidoFinal=${onlyDigits(contactNumber).slice(-4)} ` +
        `autorizados=${allowed.length}`
    );
    return false;
  }

  // Palavra de ativação opcional: na conexão que também atende clientes, só o
  // que começa com ela é pergunta para o Copiloto.
  let question = text;
  const keyword = String(channel.keyword || "").trim();
  if (keyword) {
    // Imagem sem legenda não tem como carregar a palavra de ativação: numa
    // conexão compartilhada, segue como mensagem comum.
    if (!text) return false;
    const prefix = text.slice(0, keyword.length).toLowerCase();
    if (prefix !== keyword.toLowerCase()) return false;
    question = text.slice(keyword.length).trim();
    if (!question && !anexos.length) {
      question = "Me dê um resumo rápido da operação agora.";
    }
  }

  try {
    const conversation = await ensureConversation(channel);
    const result = await AiCopilotChatService({
      companyId: channel.companyId,
      userId: channel.userId,
      conversationId: conversation.id,
      message: question,
      attachments: anexos
    });

    const connection = await Whatsapp.findByPk(whatsappId);
    if (!connection) return false;

    await SendMessage(connection, {
      number: onlyDigits(contactNumber) || String(contactNumber),
      body: result.reply,
      companyId
    });

    logger.info(
      `[AiCopilotChannel] respondido companyId=${companyId} whatsappId=${whatsappId}`
    );
    return true;
  } catch (err: any) {
    logger.error(
      `[AiCopilotChannel] falha ao responder companyId=${companyId} whatsappId=${whatsappId}: ${err?.message}`
    );
    return false;
  }
};

export default handleCopilotChannelMessage;
