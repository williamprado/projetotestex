import { Request, Response } from "express";
import Whatsapp from "../models/Whatsapp";
import { ProviderFactory } from "../services/whatsapp/providers/ProviderFactory";
import { StartWhatsAppSession } from "../services/WbotServices/StartWhatsAppSession";
import AppError from "../errors/AppError";

// Mantém a engine e seus handlers para possível retomada futura, sem permitir uso agora.
const LEGACY_WHATSMEOW_ENABLED = false;

const getConnection = async (
  whatsappId: string,
  companyId: number
): Promise<Whatsapp> => {
  if (!LEGACY_WHATSMEOW_ENABLED) {
    throw new AppError("Integração WhatsMeow temporariamente desativada.", 410);
  }
  const whatsapp = await Whatsapp.findOne({
    where: { id: whatsappId, companyId }
  });
  if (!whatsapp) {
    throw new AppError("Conexão não encontrada.", 404);
  }
  const isWhatsmeow =
    whatsapp.provider === "whatsmeow" ||
    (whatsapp as any).channel === "whatsapp_whatsmeow";
  if (!isWhatsmeow) {
    throw new AppError("Esta conexão não usa a engine WhatsMeow.", 400);
  }
  // Autocorreção: conexões criadas antes do mapeamento canal→engine.
  if (whatsapp.provider !== "whatsmeow") {
    await whatsapp.update({ provider: "whatsmeow" } as any);
  }
  return whatsapp;
};

// Dispara o start da sessão no serviço Go (QR passa a ser gerado).
export const start = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const whatsapp = await getConnection(req.params.whatsappId, Number(companyId));

  await StartWhatsAppSession(whatsapp, Number(companyId));
  return res.status(202).json({ status: "starting", whatsappId: whatsapp.id });
};

// Rede fora/DNS não resolve/timeout => engine indisponível (503 limpo, sem
// stack trace 500 — o modal de QR faz polling e isso inundava o log).
const isEngineUnreachable = (err: any): boolean =>
  ["ENOTFOUND", "ECONNREFUSED", "EHOSTUNREACH", "ETIMEDOUT", "ECONNABORTED"].includes(
    err?.code || err?.cause?.code
  );

// Proxy do QR atual do serviço Go (null quando já pareado/conectado).
export const qr = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const whatsapp = await getConnection(req.params.whatsappId, Number(companyId));

  const provider = ProviderFactory.createProvider(
    whatsapp,
    null,
    Number(companyId)
  ) as any;
  try {
    const qrCode = await provider.getQrCode();
    return res.json({ qr: qrCode, connected: qrCode === null });
  } catch (err: any) {
    if (isEngineUnreachable(err)) {
      return res
        .status(503)
        .json({ error: "engine_unavailable", message: "Engine WhatsMeow indisponível." });
    }
    throw err;
  }
};

export const status = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const whatsapp = await getConnection(req.params.whatsappId, Number(companyId));

  const provider = ProviderFactory.createProvider(
    whatsapp,
    null,
    Number(companyId)
  ) as any;
  try {
    const data = await provider.getStatus();
    return res.json(data);
  } catch (err: any) {
    if (isEngineUnreachable(err)) {
      return res
        .status(503)
        .json({ error: "engine_unavailable", message: "Engine WhatsMeow indisponível." });
    }
    throw err;
  }
};

export const logout = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const whatsapp = await getConnection(req.params.whatsappId, Number(companyId));

  const provider = ProviderFactory.createProvider(
    whatsapp,
    null,
    Number(companyId)
  ) as any;
  await provider.logoutSession();
  await whatsapp.update({ status: "DISCONNECTED", qrcode: "" });
  return res.json({ status: "DISCONNECTED", whatsappId: whatsapp.id });
};
