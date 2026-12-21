import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import CheckAiBlockService from "../TicketServices/CheckAiBlockService";
import logger from "../../utils/logger";

export interface InternalAiGateResult {
  blocked: boolean;
  reason: string | null;
  until?: Date | null;
}

interface GateParams {
  ticketId: number;
  contactId: number;
  companyId: number;
  /** Rótulo para o log: "AgenteCanal", "HubAgent", "FlowTrigger"... */
  origem?: string;
}

// Portão único da IA interna (agente do canal, agente do hub e gatilhos do
// construtor de fluxo). Reúne todos os mecanismos de pausa que o sistema já
// tinha para a IA externa (n8n), na mesma ordem em que o WebhookDispatch
// os aplica:
//
//   - contato com "Desabilitar chatbot" ligado
//   - "Desligar IA" na conversa (ticket.webhookDisabled)
//   - "Pausar IA" na conversa, manual ou automática quando o atendente
//     responde pelo painel (ticket.webhookPausedUntil)
//   - bloqueio por contato: automação de etapa do funil ("Ações da IA") ou
//     pausa manual no módulo Ações de IA (contact.aiBlockMode)
//
// O que NÃO bloqueia: status do ticket, fila e atendente. A IA continua
// atendendo na aba "Atendendo"; quem assume a conversa pausa a IA pelo botão
// (ou automaticamente ao responder). A pausa geral da empresa fica só para a
// IA externa: há empresas com a IA externa desligada justamente por usarem o
// agente interno.
//
// Lê ticket e contato de novo, com poucos atributos: o objeto que chega ao
// listener pode ter sido carregado antes de o atendente clicar em "Pausar".
export const checkInternalAiGate = async ({
  ticketId,
  contactId,
  companyId,
  origem = "IA"
}: GateParams): Promise<InternalAiGateResult> => {
  try {
    const [ticket, contact] = await Promise.all([
      Ticket.findOne({
        where: { id: ticketId, companyId },
        attributes: ["id", "webhookPausedUntil", "webhookDisabled"]
      }),
      Contact.findOne({
        where: { id: contactId, companyId },
        attributes: ["id", "disableBot"]
      })
    ]);

    let result: InternalAiGateResult = { blocked: false, reason: null };

    if (contact?.disableBot) {
      result = { blocked: true, reason: "contato_com_chatbot_desabilitado" };
    } else if (ticket?.webhookDisabled) {
      result = { blocked: true, reason: "ia_desligada_na_conversa" };
    } else if (
      ticket?.webhookPausedUntil &&
      new Date(ticket.webhookPausedUntil) > new Date()
    ) {
      result = {
        blocked: true,
        reason: "ia_pausada_na_conversa",
        until: ticket.webhookPausedUntil
      };
    } else if (contact) {
      const bloqueio = await CheckAiBlockService(contact.id, companyId);
      if (bloqueio.blocked) {
        result = {
          blocked: true,
          reason: `contato_${bloqueio.reason}`,
          until: bloqueio.blockedUntil || null
        };
      }
    }

    if (result.blocked) {
      logger.info(
        `[AI Gate] ${origem} bloqueado companyId=${companyId} ticketId=${ticketId} ` +
          `contactId=${contactId} reason=${result.reason}` +
          (result.until ? ` until=${new Date(result.until).toISOString()}` : "")
      );
    }

    return result;
  } catch (err: any) {
    // Falha na checagem nunca derruba o atendimento: na dúvida, a IA responde.
    logger.warn(
      `[AI Gate] falha ao checar bloqueio ticketId=${ticketId} contactId=${contactId}: ${err?.message}`
    );
    return { blocked: false, reason: null };
  }
};

export default checkInternalAiGate;
