import { WASocket } from "@whiskeysockets/baileys";
import { getWbot } from "../libs/wbot";
import Ticket from "../models/Ticket";
import Whatsapp from "../models/Whatsapp";
import AppError from "../errors/AppError";
import EnsureTicketHasConnectedWhatsapp from "./EnsureTicketHasConnectedWhatsapp";

type Session = WASocket & {
  id?: number;
};

const GetTicketWbot = async (ticket: Ticket): Promise<Session> => {
  // Engine whatsmeow: a sessao vive no servico Go, nao ha socket Baileys em
  // memoria — retorna null e o ProviderFactory roteia pelo WhatsMeowProvider
  // (todos os servicos de envio ja criam o provider com esse wbot).
  if (ticket.whatsappId) {
    const whatsapp = await Whatsapp.findByPk(ticket.whatsappId, {
      attributes: ["id", "provider", "channel", "status"]
    });
    const isWhatsmeow =
      whatsapp?.provider === "whatsmeow" ||
      (whatsapp as any)?.channel === "whatsapp_whatsmeow" ||
      whatsapp?.provider === "wacalls" ||
      (whatsapp as any)?.channel === "whatsapp_wacalls";
    if (isWhatsmeow) {
      if (whatsapp.status !== "CONNECTED") {
        throw new AppError("ERR_WAPP_NOT_INITIALIZED", 409);
      }
      return null as unknown as Session;
    }
  }

  // Garante que o ticket esteja vinculado a uma conexao CONECTADA da mesma
  // empresa antes de resolver a sessao. Evita getWbot(null) e
  // getWbot(<id desconectado>), reatribuindo automaticamente quando necessario.
  const connectedWhatsappId = await EnsureTicketHasConnectedWhatsapp(ticket);

  if (!connectedWhatsappId) {
    throw new AppError("ERR_NO_CONNECTED_WHATSAPP_AVAILABLE", 409);
  }

  const wbot = getWbot(connectedWhatsappId);

  return wbot;
};

export default GetTicketWbot;
