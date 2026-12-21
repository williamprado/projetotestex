import { Request, Response } from "express";
import AppError from "../errors/AppError";
import { getIO } from "../libs/socket";
import { parseWhatsappLink } from "../helpers/parseWhatsappLink";
import ResolveWhatsappLinkService from "../services/WhatsappLinkServices/ResolveWhatsappLinkService";

// Link "clique para conversar" (wa.me / api.whatsapp.com/send) dentro do
// sistema: o atendente cola o link, o sistema extrai número e mensagem,
// acha ou cria o contato, e a conversa abre com a mensagem pronta para
// enviar pela conexão do CRM, sem passar pelo WhatsApp Web.

export const parse = async (req: Request, res: Response): Promise<Response> => {
  const link = String(req.body?.link || "");
  try {
    const parsed = parseWhatsappLink(link);
    return res.json({ number: parsed.number, text: parsed.text });
  } catch (err: any) {
    throw new AppError(err?.message || "Link inválido.", 400);
  }
};

export const resolve = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { link, whatsappId, createContact } = req.body || {};

  const result = await ResolveWhatsappLinkService({
    companyId: Number(companyId),
    link: String(link || ""),
    whatsappId: whatsappId ? Number(whatsappId) : null,
    createContact: createContact !== false
  });

  if (result.created && result.contact) {
    const io = getIO();
    io.of(String(companyId)).emit(`company-${companyId}-contact`, {
      action: "create",
      contact: result.contact
    });
  }

  return res.json({
    number: result.number,
    text: result.text,
    created: result.created,
    contact: result.contact
  });
};
