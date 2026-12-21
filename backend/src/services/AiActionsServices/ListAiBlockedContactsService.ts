import { Op } from "sequelize";
import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import PipelineStage from "../../models/PipelineStage";

// Modos por contato (aiBlockMode): pause_until, disabled_in_stage,
// disabled_manual (+ aliases legados). Modos por conversa, vindos do ticket:
// conversation_paused ("Pausar IA" no atendimento, manual ou automática ao
// responder) e conversation_disabled ("Desligar IA" na conversa).
export type AiBlockedMode =
  | "pause_until"
  | "manual_until"
  | "disabled_in_stage"
  | "disabled_manual"
  | "manual"
  | "conversation_paused"
  | "conversation_disabled";

export interface AiBlockedContactItem {
  contactId: number;
  contactName: string;
  contactNumber: string;
  aiBlockMode: AiBlockedMode | string;
  aiBlockedUntil: Date | null;
  aiBlockedByStageId: number | null;
  stageName?: string;
  ticketId?: number;
  ticketStatus?: string;
  updatedAt: Date;
}

const ListAiBlockedContactsService = async (
  companyId: number,
  filters?: { blockMode?: string; stageId?: number; search?: string }
): Promise<AiBlockedContactItem[]> => {
  const where: any = {
    companyId,
    aiBlockMode: { [Op.not]: null }
  };

  const conversationModes = ["conversation_paused", "conversation_disabled"];
  const onlyConversation =
    !!filters?.blockMode && conversationModes.includes(filters.blockMode);
  const onlyContact = !!filters?.blockMode && !onlyConversation;

  if (onlyContact) {
    where.aiBlockMode = filters.blockMode;
  }

  if (filters?.stageId) {
    where.aiBlockedByStageId = filters.stageId;
  }

  if (filters?.search) {
    where[Op.or] = [
      { name: { [Op.iLike]: `%${filters.search}%` } },
      { number: { [Op.iLike]: `%${filters.search}%` } }
    ];
  }

  const contacts = onlyConversation ? [] : await Contact.findAll({
    where,
    attributes: [
      "id", "name", "number",
      "aiBlockMode", "aiBlockedUntil", "aiBlockedByStageId", "updatedAt"
    ],
    order: [["updatedAt", "DESC"]],
    limit: 200
  });

  const result: AiBlockedContactItem[] = [];

  for (const c of contacts) {
    // Expirar automaticamente bloqueios pause_until/manual_until vencidos
    if (
      (c.aiBlockMode === "pause_until" || c.aiBlockMode === "manual_until") &&
      c.aiBlockedUntil &&
      new Date(c.aiBlockedUntil) < new Date()
    ) {
      await c.update({ aiBlockMode: null, aiBlockedUntil: null, aiBlockedByStageId: null });
      continue;
    }

    let stageName: string | undefined;
    if (c.aiBlockedByStageId) {
      const stage = await PipelineStage.findOne({
        where: { id: c.aiBlockedByStageId },
        attributes: ["id", "name"]
      });
      stageName = stage?.name;
    }

    const lastTicket = await Ticket.findOne({
      where: { contactId: c.id, companyId, status: { [Op.in]: ["open", "pending"] } },
      attributes: ["id", "status"],
      order: [["updatedAt", "DESC"]]
    });

    result.push({
      contactId: c.id,
      contactName: c.name,
      contactNumber: c.number,
      aiBlockMode: c.aiBlockMode,
      aiBlockedUntil: c.aiBlockedUntil,
      aiBlockedByStageId: c.aiBlockedByStageId,
      stageName,
      ticketId: lastTicket?.id,
      ticketStatus: lastTicket?.status,
      updatedAt: c.updatedAt
    });
  }

  // Pausas por conversa (ticket). O portão da IA interna e o WebhookDispatch
  // respeitam as duas; sem isso, a lista mostrava só o bloqueio por contato e
  // o gestor não via quem o atendente pausou pelo botão da conversa.
  if (!onlyContact && (!filters?.stageId)) {
    const agora = new Date();
    const ticketWhere: any = {
      companyId,
      status: { [Op.in]: ["open", "pending"] },
      [Op.or]: [
        { webhookDisabled: true },
        { webhookPausedUntil: { [Op.gt]: agora } }
      ]
    };
    if (filters?.blockMode === "conversation_disabled") {
      ticketWhere[Op.or] = [{ webhookDisabled: true }];
    } else if (filters?.blockMode === "conversation_paused") {
      ticketWhere[Op.or] = [
        { webhookDisabled: false, webhookPausedUntil: { [Op.gt]: agora } }
      ];
    }

    const contactWhere: any = { companyId };
    if (filters?.search) {
      contactWhere[Op.or] = [
        { name: { [Op.iLike]: `%${filters.search}%` } },
        { number: { [Op.iLike]: `%${filters.search}%` } }
      ];
    }

    const tickets = await Ticket.findAll({
      where: ticketWhere,
      attributes: ["id", "status", "contactId", "webhookPausedUntil", "webhookDisabled", "updatedAt"],
      include: [
        {
          model: Contact,
          as: "contact",
          attributes: ["id", "name", "number"],
          where: contactWhere,
          required: true
        }
      ],
      order: [["updatedAt", "DESC"]],
      limit: 200
    });

    const jaListados = new Set(result.map(item => item.contactId));
    for (const t of tickets) {
      const contato = (t as any).contact;
      if (!contato || jaListados.has(contato.id)) continue;
      jaListados.add(contato.id);
      result.push({
        contactId: contato.id,
        contactName: contato.name,
        contactNumber: contato.number,
        aiBlockMode: t.webhookDisabled ? "conversation_disabled" : "conversation_paused",
        aiBlockedUntil: t.webhookDisabled ? null : t.webhookPausedUntil,
        aiBlockedByStageId: null,
        ticketId: t.id,
        ticketStatus: t.status,
        updatedAt: t.updatedAt
      });
    }

    result.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  return result;
};

export default ListAiBlockedContactsService;
