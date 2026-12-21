import Ticket from "../../models/Ticket";
import Contact from "../../models/Contact";
import Message from "../../models/Message";
import CrmLead from "../../models/CrmLead";
import Pipeline from "../../models/Pipeline";
import PipelineStage from "../../models/PipelineStage";
import Task from "../../models/Task";

export interface CopilotScreenContext {
  ticketId?: number | null;
  leadId?: number | null;
  pipelineId?: number | null;
}

const describeLead = async (companyId: number, lead: any): Promise<string> => {
  const stage = lead.stageId
    ? await PipelineStage.findOne({
        where: { id: lead.stageId, companyId },
        attributes: ["id", "name"]
      }).catch(() => null)
    : null;

  const openTasks = await Task.count({
    where: { leadId: lead.id }
  }).catch(() => 0);

  const staleDays = Math.floor(
    (Date.now() - new Date(lead.updatedAt).getTime()) / (24 * 60 * 60 * 1000)
  );

  return [
    `LEAD VINCULADO (use estes IDs reais nas propostas):`,
    `- leadId: ${lead.id} | nome: "${lead.name}"`,
    `- status: ${lead.status || "-"} | temperatura: ${lead.temperature || "não definida"}`,
    `- estágio: ${stage ? `"${stage.name}" (stageId: ${stage.id})` : "sem estágio"}`,
    `- valor: R$ ${parseFloat(lead.value || 0).toFixed(2)} | telefone: ${lead.phone || "-"} | email: ${lead.email || "-"}`,
    `- dias sem atualização: ${staleDays} | tarefas vinculadas: ${openTasks}`,
    lead.notes ? `- últimas notas: ${String(lead.notes).slice(-400)}` : `- sem notas registradas`
  ].join("\n");
};

const buildTicketContext = async (
  companyId: number,
  ticketId: number
): Promise<string> => {
  const ticket = await Ticket.findOne({
    where: { id: ticketId, companyId },
    include: [
      { model: Contact, as: "contact", attributes: ["id", "name", "number"], required: false }
    ]
  });
  if (!ticket) return "";

  const contact: any = (ticket as any).contact;

  const messages = await Message.findAll({
    where: { ticketId, companyId },
    attributes: ["body", "fromMe", "createdAt"],
    order: [["createdAt", "DESC"]],
    limit: 20
  }).catch(() => [] as Message[]);

  const transcript = messages
    .reverse()
    .map((msg: any) => {
      const who = msg.fromMe ? "ATENDENTE" : contact?.name || "CLIENTE";
      return `[${who}]: ${String(msg.body || "").slice(0, 300)}`;
    })
    .join("\n");

  const parts = [
    `CONTEXTO DO ATENDIMENTO ATUAL:`,
    `- ticketId: ${ticket.id} | status: ${ticket.status}`,
    `- contato: "${contact?.name || "-"}" | whatsapp: ${contact?.number || "-"}`
  ];

  // Lead vinculado ao ticket ou ao contato
  let lead: any = await CrmLead.findOne({
    where: { companyId, primaryTicketId: ticket.id }
  }).catch(() => null);
  if (!lead && contact?.id) {
    lead = await CrmLead.findOne({
      where: { companyId, contactId: contact.id }
    }).catch(() => null);
  }
  if (lead) {
    parts.push("", await describeLead(companyId, lead));
  } else {
    parts.push(
      "",
      "NENHUM LEAD VINCULADO a este contato — se a conversa indicar oportunidade, proponha criar o lead (propose_create_lead) com os dados do contato."
    );
  }

  if (transcript) {
    parts.push("", `ÚLTIMAS MENSAGENS DA CONVERSA:`, transcript);
  }

  return parts.join("\n");
};

const buildLeadContext = async (companyId: number, leadId: number): Promise<string> => {
  const lead = await CrmLead.findOne({ where: { id: leadId, companyId } }).catch(
    () => null
  );
  if (!lead) return "";
  return buildTicketlessLead(companyId, lead);
};

const buildTicketlessLead = async (companyId: number, lead: any): Promise<string> =>
  describeLead(companyId, lead);

const buildPipelineContext = async (
  companyId: number,
  pipelineId: number
): Promise<string> => {
  const pipeline = await Pipeline.findOne({
    where: { id: pipelineId, companyId },
    include: [{ model: PipelineStage, as: "stages" }]
  }).catch(() => null);
  if (!pipeline) return "";

  const stages = ((pipeline as any).stages || [])
    .sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0))
    .map((stage: any) => `"${stage.name}" (stageId: ${stage.id})`)
    .join(", ");

  return `FUNIL SELECIONADO NA TELA: "${pipeline.name}" (pipelineId: ${pipeline.id})\nEstágios: ${stages}`;
};

// Bloco de contexto da tela onde o Copiloto está embutido (chat ou CRM).
export const buildScreenContext = async (
  companyId: number,
  context?: CopilotScreenContext | null
): Promise<string> => {
  if (!context) return "";

  const blocks: string[] = [];

  try {
    if (context.ticketId) {
      const block = await buildTicketContext(companyId, Number(context.ticketId));
      if (block) blocks.push(block);
    }
    if (context.leadId && !context.ticketId) {
      const block = await buildLeadContext(companyId, Number(context.leadId));
      if (block) blocks.push(block);
    }
    if (context.pipelineId) {
      const block = await buildPipelineContext(companyId, Number(context.pipelineId));
      if (block) blocks.push(block);
    }
  } catch {
    return "";
  }

  if (blocks.length === 0) return "";

  return `\n\n========== CONTEXTO DA TELA ==========\n${blocks.join("\n\n")}\n\nINSIGHTS: com base no contexto acima, aja proativamente:
- Classifique a temperatura do lead (frio/morno/quente) pelo teor e recência da conversa e diga o porquê.
- Aponte o que falta: tarefa de follow-up não criada, lead sem estágio/valor, dados do card incompletos (proponha propose_update_lead), cliente sem resposta.
- Quando o usuário pedir uma resposta/mensagem, escreva a copy pronta considerando a conversa.
- Use os IDs reais deste contexto nas propostas de ação — nunca invente IDs.`;
};
