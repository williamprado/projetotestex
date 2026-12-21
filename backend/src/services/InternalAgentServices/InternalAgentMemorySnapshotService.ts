import { Op } from "sequelize";
import InternalAgentMemory from "../../models/InternalAgentMemory";
import Message from "../../models/Message";
import logger from "../../utils/logger";

// Memória persistente por CONTATO: após cada resposta do agente, grava/atualiza
// um snapshot compacto da conversa (upsert de um único registro "summary" por
// contato+prompt). No próximo atendimento — mesmo em OUTRO ticket — o
// ContextBuilder injeta esse snapshot no prompt e o agente continua de onde
// parou, sem repetir a apresentação inicial. Sem chamada extra de IA: o
// snapshot é um digest determinístico das últimas mensagens (custo zero).

interface SnapshotParams {
  companyId: number;
  contactId: number;
  promptId?: number | null;
  ticketId: number;
  reply: string;
}

const TEXT_MEDIA_TYPES = ["conversation", "extendedTextMessage", "chat"];
const MAX_LINE_CHARS = 160;
const MAX_DIGEST_CHARS = 1200;

const buildDigest = async (
  ticketId: number,
  reply: string
): Promise<string> => {
  const messages = await Message.findAll({
    where: { ticketId },
    order: [["createdAt", "DESC"]],
    limit: 14,
    attributes: ["body", "fromMe", "mediaType"]
  }).catch(() => [] as Message[]);

  const lines = (messages as Message[])
    .reverse()
    .filter(
      m =>
        (!m.mediaType || TEXT_MEDIA_TYPES.includes(m.mediaType)) &&
        String(m.body || "").trim()
    )
    .map(
      m =>
        `${m.fromMe ? "Agente" : "Cliente"}: ${String(m.body)
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, MAX_LINE_CHARS)}`
    );

  const cleanReply = String(reply || "").replace(/\s+/g, " ").trim();
  if (cleanReply) {
    lines.push(`Agente: ${cleanReply.slice(0, MAX_LINE_CHARS)}`);
  }

  // Mantém o final da conversa (mais recente) dentro do limite
  return lines.join("\n").slice(-MAX_DIGEST_CHARS);
};

export const saveConversationSnapshot = async (
  params: SnapshotParams
): Promise<void> => {
  try {
    const digest = await buildDigest(params.ticketId, params.reply);
    if (!digest.trim()) return;

    const dateStr = new Date().toLocaleDateString("pt-BR", {
      timeZone: "America/Sao_Paulo"
    });
    const content = `Atendimento mais recente (${dateStr}) — trecho da conversa:\n${digest}`;

    const where: any = {
      companyId: params.companyId,
      contactId: params.contactId,
      memoryType: "summary",
      promptId: params.promptId ? { [Op.or]: [params.promptId, null] } : null
    };
    if (!params.promptId) delete where.promptId;

    const existing = await InternalAgentMemory.findOne({
      where,
      order: [["updatedAt", "DESC"]]
    });

    if (existing) {
      await existing.update({
        content,
        sourceTicketId: params.ticketId,
        promptId: params.promptId || existing.promptId || null,
        relevanceScore: 1.0
      } as any);
    } else {
      await InternalAgentMemory.create({
        companyId: params.companyId,
        contactId: params.contactId,
        promptId: params.promptId || null,
        sourceTicketId: params.ticketId,
        memoryType: "summary",
        content,
        relevanceScore: 1.0
      } as any);
    }
  } catch (err: any) {
    logger.error(
      `[InternalAgentMemorySnapshot] Falha ao salvar memória do contato ${params.contactId}: ${err?.message}`
    );
  }
};

export default { saveConversationSnapshot };
