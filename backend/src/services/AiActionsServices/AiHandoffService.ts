import Contact from "../../models/Contact";
import Prompt from "../../models/Prompt";
import PromptChannelBinding from "../../models/PromptChannelBinding";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import CompaniesSettings from "../../models/CompaniesSettings";
import formatBody, { msgsd } from "../../helpers/Mustache";
import { SendMailWithSettings } from "../../helpers/SendMailWithSettings";
import logger from "../../utils/logger";

// O que acontece DEPOIS de o agente pedir um humano.
//
// Pausar a IA e deixar o ticket pendente resolve o lado do sistema, mas não o
// lado do cliente: ele recebeu um "alguém do time vai continuar" e ficou
// olhando para a tela. Quem assume precisa saber que existe alguém para
// assumir, e o cliente precisa sentir que a passagem aconteceu. Daí as duas
// coisas que este serviço faz:
//
// 1. E-mail para quem o agente configurou: o aviso de que tem gente esperando,
//    com o motivo e o resumo do que já foi conversado.
//
// 2. Mensagem de apresentação pelo CANAL QUE ASSUME. O caso concreto é o
//    número do vendedor: o agente atende no número principal, e quando a
//    conversa vira negócio, o vendedor entra em contato pelo número DELE, já se
//    apresentando e retomando o assunto. Sem isto, o vendedor precisa achar o
//    ticket, ler tudo e mandar a primeira mensagem na mão — e o cliente espera.
//
// Nenhuma das duas pode derrubar o transbordo em si: a pausa da IA já foi feita
// antes de chegar aqui, e uma falha de SMTP ou de socket vira log, não exceção.

export interface HandoffSideEffectsParams {
  ticket: Ticket;
  contact: Contact;
  promptId?: number | null;
  reason: string;
  summary?: string | null;
  urgency: string;
}

export interface HandoffSideEffectsResult {
  emailSent: boolean;
  presentationSent: boolean;
  presentationTicketId: number | null;
  notes: string[];
}

// Mensagem padrão de apresentação. Fica aqui, e não só na tela, para que um
// agente gerado pelo assistente ou salvo sem mexer nesse campo já tenha uma
// apresentação decente em vez de uma string vazia.
export const DEFAULT_HANDOFF_MESSAGE =
  "{{saudacao}}, {{primeiroNome}}! Aqui é do time da {{empresa}}. " +
  "Recebi a sua conversa com o nosso assistente sobre {{resumo}} e vou continuar " +
  "com você por aqui. Como posso te ajudar?";

// Localiza o agente responsável pelo ticket. Vem pelo id quando o chamador o
// tem (é o caso dos dois caminhos do agente); o vínculo do canal é o plano B
// para quem chamar sem ele.
const resolvePrompt = async (
  ticket: Ticket,
  promptId?: number | null
): Promise<Prompt | null> => {
  if (promptId) {
    const byId = await Prompt.findOne({
      where: { id: promptId, companyId: ticket.companyId }
    }).catch(() => null);
    if (byId) return byId;
  }

  const binding = await PromptChannelBinding.findOne({
    where: {
      companyId: ticket.companyId,
      whatsappId: ticket.whatsappId,
      isActive: true
    },
    order: [["updatedAt", "DESC"]]
  }).catch(() => null);

  if (!binding?.promptId) return null;

  return Prompt.findByPk(binding.promptId).catch(() => null);
};

const isPhoneNumber = (value?: string | null): boolean =>
  /^\d{8,15}$/.test(String(value || "").trim());

const escapeHtml = (value: string): string =>
  String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const sendHandoffEmail = async ({
  ticket,
  contact,
  config,
  reason,
  summary,
  urgency,
  companyName
}: {
  ticket: Ticket;
  contact: Contact;
  config: Record<string, any>;
  reason: string;
  summary: string;
  urgency: string;
  companyName: string;
}): Promise<boolean> => {
  const email = String(config?.handoffNotificationEmail || "").trim();
  if (!config?.handoffNotificationEnabled || !email) return false;

  const frontendUrl = String(process.env.FRONTEND_URL || "").replace(/\/$/, "");
  const link = frontendUrl ? `${frontendUrl}/tickets/${ticket.uuid}` : "";
  const nome = contact.name || contact.number || `contato #${contact.id}`;

  const linhas = [
    `Contato: ${nome}${contact.number ? ` (${contact.number})` : ""}`,
    `Urgência: ${urgency}`,
    `Motivo: ${reason}`,
    summary ? `Resumo da conversa: ${summary}` : "",
    link ? `Abrir a conversa: ${link}` : `Ticket #${ticket.id}`
  ].filter(Boolean);

  const html = [
    `<p>O assistente de IA da <strong>${escapeHtml(companyName)}</strong> pediu uma pessoa para continuar uma conversa.</p>`,
    "<ul>",
    ...linhas.map(linha => `<li>${escapeHtml(linha)}</li>`),
    "</ul>",
    link ? `<p><a href="${link}">Abrir a conversa no painel</a></p>` : ""
  ].join("\n");

  return SendMailWithSettings({
    to: email,
    subject: `[${companyName}] Cliente esperando atendimento humano${
      urgency === "alta" ? " (urgente)" : ""
    }`,
    text: [
      "O assistente de IA pediu uma pessoa para continuar uma conversa.",
      "",
      ...linhas
    ].join("\n"),
    html
  });
};

// Manda a apresentação pelo canal configurado. Abre (ou reaproveita) o ticket
// do contato NAQUELA conexão, para a resposta do cliente cair no lugar certo:
// na conversa do vendedor, e não de volta no número do agente.
const sendPresentation = async ({
  ticket,
  contact,
  config,
  reason,
  summary,
  companyName
}: {
  ticket: Ticket;
  contact: Contact;
  config: Record<string, any>;
  reason: string;
  summary: string;
  companyName: string;
}): Promise<{ sent: boolean; ticketId: number | null; note?: string }> => {
  const whatsappId = Number(config?.handoffChannelWhatsappId) || 0;
  if (!whatsappId) return { sent: false, ticketId: null };

  const connection = await Whatsapp.findOne({
    where: { id: whatsappId, companyId: ticket.companyId }
  });

  if (!connection) {
    return { sent: false, ticketId: null, note: "canal de transbordo não existe mais" };
  }
  if (connection.provider === "zernio") {
    // Canal do hub não serve para isto: Instagram e Facebook não deixam uma
    // conta abrir conversa com quem nunca falou com ela.
    return { sent: false, ticketId: null, note: "canal de transbordo precisa ser uma conexão de WhatsApp" };
  }
  if (connection.status !== "CONNECTED") {
    return { sent: false, ticketId: null, note: `canal de transbordo "${connection.name}" está desconectado` };
  }
  if (!isPhoneNumber(contact.number)) {
    // Lead do Instagram não tem telefone: não há como o número do vendedor
    // falar com ele. O transbordo continua valendo, só sem esta parte.
    return { sent: false, ticketId: null, note: "contato sem número de WhatsApp" };
  }

  const template = String(config?.handoffMessage || "").trim() || DEFAULT_HANDOFF_MESSAGE;

  // Import tardio: estes módulos puxam o listener da Baileys, que por sua vez
  // puxa o agente, que puxa as ferramentas, que chegam aqui. Importar no topo
  // fecharia o ciclo.
  const [{ default: FindOrCreateTicketService }, { default: SendWhatsAppMessage }, { verifyMessage }] =
    await Promise.all([
      import("../TicketServices/FindOrCreateTicketService"),
      import("../WbotServices/SendWhatsAppMessage"),
      import("../WbotServices/wbotMessageListener")
    ]);

  const settings =
    (await CompaniesSettings.findOne({
      where: { companyId: ticket.companyId }
    }).catch(() => null)) || ({} as CompaniesSettings);

  const handoffTicket = await FindOrCreateTicketService(
    contact,
    connection,
    0,
    ticket.companyId,
    Number(config?.handoffQueueId) || null,
    null,
    undefined,
    "whatsapp",
    false,
    false,
    settings,
    // isTransfered: pula o fluxo de LGPD, que faria a primeira mensagem do
    // vendedor ser um pedido de consentimento em vez da apresentação.
    true
  );

  // O ticket do vendedor é de gente: nenhum robô, nenhum agente, nenhum fluxo
  // entra nele. Sem isto o chatbot da conexão poderia responder por cima da
  // apresentação que acabamos de mandar.
  await handoffTicket.update({
    isBot: false,
    useIntegration: false
  } as any);

  const primeiroNome = String(contact.name || "").trim().split(" ")[0] || "";
  // Triplo mustache de propósito: o Mustache escapa HTML nas chaves duplas, e
  // isto é WhatsApp, não página. Um resumo com "p/ 3 vagas" ou "d'água" sairia
  // como "p&#x2F; 3 vagas" e "d&#39;água" na tela do cliente.
  const semEscape = template.replace(
    /\{\{\s*(nome|primeiroNome|resumo|motivo|empresa|saudacao|firstName|name|ms)\s*\}\}/g,
    (_, chave) => `{{{${chave}}}}`
  );
  const body = formatBody(semEscape, handoffTicket, {
    nome: contact.name || "",
    primeiroNome,
    resumo: summary || reason,
    motivo: reason,
    empresa: companyName,
    saudacao: msgsd()
  });

  const sent = await SendWhatsAppMessage({
    body: `‎${body}`,
    ticket: handoffTicket
  });

  await verifyMessage(
    sent,
    handoffTicket,
    contact,
    undefined,
    undefined,
    false,
    false,
    false,
    undefined,
    "system"
  ).catch((err: any) => {
    // A mensagem já saiu; falhar em gravá-la não pode virar erro para o
    // agente. Fica o log para quem for investigar por que ela não aparece.
    logger.warn(
      `[Transbordo] apresentação enviada mas não persistida no ticket ${handoffTicket.id}: ${err?.message}`
    );
  });

  return { sent: true, ticketId: handoffTicket.id };
};

export const runAiHandoffSideEffects = async ({
  ticket,
  contact,
  promptId,
  reason,
  summary,
  urgency
}: HandoffSideEffectsParams): Promise<HandoffSideEffectsResult> => {
  const result: HandoffSideEffectsResult = {
    emailSent: false,
    presentationSent: false,
    presentationTicketId: null,
    notes: []
  };

  const prompt = await resolvePrompt(ticket, promptId);
  if (!prompt) {
    result.notes.push("agente não identificado; sem e-mail nem apresentação");
    return result;
  }

  const config: Record<string, any> = (prompt as any).config || {};
  const resumo = String(summary || "").trim();

  const company = await ticket.$get("company").catch(() => null);
  const companyName = String(
    config?.identity?.companyName || (company as any)?.name || "empresa"
  ).trim();

  const [email, presentation] = await Promise.all([
    sendHandoffEmail({
      ticket,
      contact,
      config,
      reason,
      summary: resumo,
      urgency,
      companyName
    }).catch((err: any) => {
      logger.warn(`[Transbordo] e-mail do ticket ${ticket.id} falhou: ${err?.message}`);
      return false;
    }),
    sendPresentation({
      ticket,
      contact,
      config,
      reason,
      summary: resumo,
      companyName
    }).catch((err: any) => {
      logger.warn(
        `[Transbordo] apresentação pelo canal configurado falhou no ticket ${ticket.id}: ${err?.message}`
      );
      return { sent: false, ticketId: null, note: `apresentação falhou: ${err?.message}` };
    })
  ]);

  result.emailSent = email;
  result.presentationSent = presentation.sent;
  result.presentationTicketId = presentation.ticketId;
  if (presentation.note) result.notes.push(presentation.note);

  logger.info(
    `[Transbordo] ticket ${ticket.id}: e-mail=${email ? "sim" : "não"} ` +
      `apresentação=${presentation.sent ? `sim (ticket ${presentation.ticketId})` : "não"}` +
      (result.notes.length ? ` (${result.notes.join("; ")})` : "")
  );

  return result;
};

export default runAiHandoffSideEffects;
