import Mustache from "mustache";
import Ticket from "../models/Ticket";

function makeid(length) {
  var result = "";
  var characters = "0123456789";
  var charactersLength = characters.length;
  for (var i = 0; i < length; i++) {
    result += characters.charAt(Math.floor(Math.random() * charactersLength));
  }
  return result;
}

export const msgsd = (): string => {
  let ms = "";

  const hh = new Date().getHours();

  if (hh >= 6) {
    ms = "Bom dia";
  }
  if (hh > 11) {
    ms = "Boa tarde";
  }
  if (hh > 17) {
    ms = "Boa noite";
  }
  if (hh > 23 || hh < 6) {
    ms = "Boa madrugada";
  }

  return ms;
};

export const control = (): string => {
  const Hr = new Date();

  const dd: string = ("0" + Hr.getDate()).slice(-2);
  const mm: string = ("0" + (Hr.getMonth() + 1)).slice(-2);
  const yyyy: string = Hr.getFullYear().toString();
  const minute: string = Hr.getMinutes().toString();
  const second: string = Hr.getSeconds().toString();
  const millisecond: string = Hr.getMilliseconds().toString();

  const ctrl = yyyy + mm + dd + minute + second + millisecond;
  return ctrl;
};

export const date = (): string => {
  const Hr = new Date();

  const dd: string = ("0" + Hr.getDate()).slice(-2);
  const mm: string = ("0" + (Hr.getMonth() + 1)).slice(-2);
  const yy: string = Hr.getFullYear().toString();

  const dates = dd + "-" + mm + "-" + yy;
  return dates;
};

export const hour = (): string => {
  const Hr = new Date();

  const hh: number = Hr.getHours();
  const min: string = ("0" + Hr.getMinutes()).slice(-2);
  const ss: string = ("0" + Hr.getSeconds()).slice(-2);

  const hours = hh + ":" + min + ":" + ss;
  return hours;
};

export const firstName = (ticket?: Ticket): string => {
  if (ticket && ticket?.contact?.name) {
    const nameArr = ticket?.contact?.name.split(" ");
    return nameArr[0];
  }
  return "";
};

export default (
  body: string,
  ticket?: Ticket,
  extraVariables?: Record<string, any>
): string => {
  const view = {
    firstName: firstName(ticket),
    name: ticket ? ticket?.contact?.name : "",
    ticket_id: ticket ? ticket.id : "",
    contact_id: ticket ? ticket.contactId : "",
    lead_id: (ticket as any)?.crmLead?.id || (ticket as any)?.crmLeadId || "",
    userName: ticket ? ticket?.user?.name : "",
    ms: msgsd(),
    hour: hour(),
    date: date(),
    queue: ticket ? ticket?.queue?.name : "",
    connection: ticket ? ticket?.whatsapp?.name : "",
    data_hora: new Array(date(), hour()).join(" às "),
    protocol: new Array(control(), ticket ? ticket.id.toString() : "").join(""),
    name_company: ticket ? ticket?.company?.name : "",
    status: ticket ? ticket?.status : "",
    contact_phone: ticket ? ticket?.contact?.number : "",
    contact_email: ticket ? ticket?.contact?.email : "",
    lead_status: (ticket as any)?.crmLead?.leadStatus || (ticket as any)?.crmLead?.status || "",
    lead_score: (ticket as any)?.crmLead?.score ?? "",
    lead_temperature: (ticket as any)?.crmLead?.temperature || "",
    lead_source: (ticket as any)?.crmLead?.source || "",
    lead_campaign: (ticket as any)?.crmLead?.campaign || "",
    responsavel: (ticket as any)?.crmLead?.owner?.name || ticket?.user?.name || "",
    funil_de_vendas: (ticket as any)?.crmLead?.pipeline?.name || "",
    estagio_funil: (ticket as any)?.crmLead?.stage?.name || "",
    tag: ticket?.tags?.map((t: any) => t.name).join(", ") || "",
    kanban_stage: (ticket as any)?.crmLead?.stage?.name || "",
    produto: (ticket as any)?.crmLead?.product || "",
    ...(extraVariables || {})
  };

  return Mustache.render(body, view);
};
