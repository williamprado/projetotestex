import { getIO } from "../../libs/socket";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import { IContent } from "./HubMessageListener";

interface TicketData {
  contactId: number;
  channel: string;
  contents: IContent[];
  connection: Whatsapp;
}

const CreateOrUpdateTicketService = async (
  ticketData: TicketData
): Promise<Ticket> => {
  console.log("creating ticket");
  const { contactId, channel, contents, connection } = ticketData;
  const io = getIO();

  const ticketExists = await Ticket.findOne({
    where: {
      contactId,
      channel,
      whatsappId: connection.id,
      companyId: connection.companyId
    }
  });

  if (ticketExists) {
    console.log("ticket exists");

    let newStatus = ticketExists.status;
    let newQueueId: number | null = ticketExists.queueId;

    if (ticketExists.status === "closed") {
      newStatus = "pending";
      // Só usa sendIdQueue se for um número válido — evita FK constraint violation
      // quando a fila foi deletada ou não está configurada na conexão
      newQueueId = connection.sendIdQueue ? connection.sendIdQueue : null;
    }

    const updatePayload: Record<string, any> = {
      lastMessage: contents[0].text,
      status: newStatus
    };

    // Ticket reaberto volta LIVRE. Antes ele ia para "pending" carregando o
    // atendente do atendimento anterior: um pendente com dono e ninguem
    // avisado. E era isso que deixava o agente de IA mudo no Instagram: a
    // regra "com atendente humano a IA nao entra" via o userId antigo e
    // pulava, mesmo com o ticket fechado ha semanas e o canal com agente
    // ativo. Quem aceitar o pendente vira o atendente, como em qualquer
    // conversa nova.
    if (ticketExists.status === "closed") {
      updatePayload.userId = null;
    }

    // Só atualiza queueId se houver um valor válido para evitar FK violation
    if (newQueueId !== undefined) {
      updatePayload.queueId = newQueueId;
    }

    try {
      await ticketExists.update(updatePayload);
    } catch (updateErr) {
      const msg = updateErr instanceof Error ? `${(updateErr as any).name}: ${updateErr.message}` : JSON.stringify(updateErr);
      console.error("ticket update failed:", msg, { newStatus, newQueueId, lastMessage: contents[0].text });
      throw updateErr;
    }

    console.log("ticket queue updated", newQueueId);

    await ticketExists.reload({
      include: [
        {
          association: "contact"
        },
        {
          association: "user"
        },
        {
          association: "queue"
        },
        {
          association: "tags"
        },
        {
          association: "whatsapp"
        }
      ]
    });

    io.to(ticketExists.status)
      .to("notification")
      .to(ticketExists.toString())
      .emit(`company-${connection.companyId}-ticket`, {
        action: "update",
        ticket: ticketExists
      });

    return ticketExists;
  }

  const newTicket = await Ticket.create({
    status: "pending",
    channel,
    lastMessage: contents[0].text,
    contactId,
    whatsappId: connection.id,
    companyId: connection.companyId
    // queueId: connection.sendIdQueue
  });

  await newTicket.reload({
    include: [
      {
        association: "contact"
      },
      {
        association: "user"
      },
      {
        association: "queue"
      },
      {
        association: "tags"
      },
      {
        association: "whatsapp"
      }
    ]
  });

  io.to(newTicket.status).emit(`company-${connection.companyId}-ticket`, {
    action: "create",
    ticket: newTicket
  });

  // Gatilho "Atendimento iniciado" do construtor de fluxo. O ticket do hub é
  // criado direto aqui, sem passar pelo CreateTicketService do WhatsApp, e por
  // isso o gatilho nunca disparava numa conversa vinda de Instagram, Facebook
  // ou WhatsApp oficial. Fire-and-forget: falha no disparo não pode impedir a
  // conversa de entrar no atendimento.
  void (async () => {
    try {
      const { dispatchFlowTrigger } = await import(
        "../../services/FlowBuilderService/FlowTriggerDispatchService"
      );
      await dispatchFlowTrigger("ticket_created", connection.companyId, {
        ticketId: newTicket.id,
        whatsappId: connection.id,
        contactNumber: (newTicket as any).contact?.number,
        contactName: (newTicket as any).contact?.name,
        metadata: {
          contactId,
          provider: connection.provider || null,
          platform: channel
        }
      });
    } catch (err: any) {
      console.error(
        `[FLOWBUILDER_TRIGGER] hub_ticket_created_error ticketId=${newTicket.id}: ${err?.message}`
      );
    }
  })();

  return newTicket;
};

export default CreateOrUpdateTicketService;
