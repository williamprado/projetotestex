import { Op } from "sequelize";
import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import { getIO } from "../../libs/socket";
import logger from "../../utils/logger";

const ResumeAiForContactService = async (
  contactId: number,
  companyId: number
): Promise<void> => {
  const contact = await Contact.findOne({
    where: { id: contactId, companyId }
  });

  if (!contact) {
    throw new Error(`Contato ${contactId} não encontrado na empresa ${companyId}`);
  }

  await contact.update({
    aiBlockMode: null,
    aiBlockedUntil: null,
    aiBlockedByStageId: null
  });

  // Reativar pelo módulo também solta a pausa da conversa (botão "Pausar IA"
  // e pausa automática ao responder), senão o gestor reativa aqui e a IA
  // continua muda no ticket aberto.
  try {
    const tickets = await Ticket.findAll({
      where: {
        contactId,
        companyId,
        status: { [Op.in]: ["open", "pending"] },
        [Op.or]: [
          { webhookDisabled: true },
          { webhookPausedUntil: { [Op.not]: null } }
        ]
      }
    });
    for (const ticket of tickets) {
      // eslint-disable-next-line no-await-in-loop
      await ticket.update({ webhookPausedUntil: null, webhookDisabled: false });
      getIO()
        .of(String(companyId))
        .emit(`company-${companyId}-ticket`, {
          action: "update",
          ticket: { ...ticket.toJSON(), webhookPausedUntil: null, webhookDisabled: false }
        });
    }
    if (tickets.length) {
      logger.info(
        `[AiActions] pausa de conversa limpa em ${tickets.length} ticket(s) contact=${contactId}`
      );
    }
  } catch (err: any) {
    logger.warn(`[AiActions] falha ao limpar pausa de conversa contact=${contactId}: ${err?.message}`);
  }

  logger.info(`[AiActions] IA reativada manualmente contact=${contactId} companyId=${companyId}`);
};

export default ResumeAiForContactService;
