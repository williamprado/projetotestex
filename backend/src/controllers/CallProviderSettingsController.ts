import { Request, Response } from "express";
import {
  getCallProviderSettings,
  upsertCallProviderSettings
} from "../services/CallProviderServices/CallProviderSettingsService";
import { normalizeCallProvider } from "../services/CallProviderServices/CallProviderTypes";
// Wavoip adapter intentionally retained in the repository for database/history migration only.
import {
  startWhatsmeowVoipCall,
  assertWhatsmeowVoipAllowed
} from "../services/CallProviderServices/WhatsmeowVoipProviderService";
import {
  bridgeWebRTC,
  bridgeAcceptCall,
  bridgeRejectCall,
  bridgeEndCall,
  bridgeGetIceServers
} from "../services/CallProviderServices/WhatsmeowVoipBridgeClient";
import * as WaCalls from "../services/CallProviderServices/WaCallsVoipService";
import {
  acceptWaCallsInboundCall,
  finishWaCallsInboundCall,
  rejectWaCallsInboundCall
} from "../services/CallProviderServices/WaCallsInboundCallService";
import originateWacallsVoiceCall from "../services/VoiceAgentService/OriginateWacallsVoiceCallService";
import AppError from "../errors/AppError";

// Identifica o operador (aba do navegador) para a WaCalls agrupar 1 chamada por
// operador. Reusa o X-Client-Id do front; cai no userId se ausente.
const clientIdOf = (req: Request): string =>
  String(
    req.body?.clientId ||
      req.query?.clientId ||
      req.headers["x-client-id"] ||
      `u${req.user?.id || "0"}`
  );

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const settings = await getCallProviderSettings(Number(companyId));

  return res.json(settings);
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  if (req.body?.whatsmeowVoipEnabled === true)
    await WaCalls.assertWacallsPlanAllowed(Number(companyId));
  const settings = await upsertCallProviderSettings({
    ...req.body,
    companyId: Number(companyId)
  });

  return res.json(settings);
};

export const start = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId } = req.user;
  const provider = normalizeCallProvider(req.body?.provider || "whatsmeow");
  const toNumber = String(req.body?.toNumber || "").replace(/\D/g, "");

  if (!toNumber) {
    throw new AppError("Numero de destino obrigatorio.", 400);
  }

  if (provider !== "whatsmeow") {
    throw new AppError("Provider nao suportado por este endpoint.", 400);
  }

  const startParams = {
    companyId: Number(companyId),
    userId: Number(userId),
    provider,
    toNumber,
    contactId: req.body?.contactId || null,
    ticketId: req.body?.ticketId || null,
    leadId: req.body?.leadId || null,
    opportunityId: req.body?.opportunityId || null,
    metadata: {
      source: req.body?.source || "manual"
    }
  };

  const result = await startWhatsmeowVoipCall(startParams);

  return res.status(202).json(result);
};

// --- Proxy de sinalização do WhatsMeow VoIP (voip-bridge-server) ---
// O áudio flui browser↔bridge via WebRTC/SRTP; o backend só assina a
// sinalização com o token do bridge e aplica os gates de plano/toggle.

export const whatsmeowIceConfig = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  await assertWhatsmeowVoipAllowed(Number(companyId));

  const iceServers = await bridgeGetIceServers();
  return res.json({ iceServers });
};

export const whatsmeowWebrtc = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  await assertWhatsmeowVoipAllowed(Number(companyId));

  const sdpOffer = String(req.body?.sdpOffer || "");
  if (!sdpOffer) {
    throw new AppError("sdpOffer obrigatório.", 400);
  }

  const sdpAnswer = await bridgeWebRTC(req.params.callId, sdpOffer);
  return res.json({ sdpAnswer });
};

export const whatsmeowAccept = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  await assertWhatsmeowVoipAllowed(Number(companyId));

  await bridgeAcceptCall(req.params.callId);
  return res.json({ ok: true });
};

export const whatsmeowReject = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  await assertWhatsmeowVoipAllowed(Number(companyId));

  await bridgeRejectCall(req.params.callId);
  return res.json({ ok: true });
};

export const whatsmeowEnd = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  await assertWhatsmeowVoipAllowed(Number(companyId));

  await bridgeEndCall(req.params.callId);
  return res.json({ ok: true });
};

// --- WaCalls (multi-sessão): número de voz próprio por empresa ---
// Pareamento self-service (QR na tela) + chamada. Substitui o voip-bridge
// single-session. Áudio flui browser↔WaCalls (WebRTC/PCM).

export const wacallsPair = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const result = await WaCalls.createWacallsConnection(
    Number(companyId),
    String(req.body?.name || "Wacalls voice")
  );
  return res.json(result);
};

export const wacallsConnections = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  await assertWhatsmeowVoipAllowed(Number(companyId));
  const includeQr = ["admin", "super"].includes(String(req.user.profile || ""));
  return res.json(
    await WaCalls.listWacallsConnections(Number(companyId), includeQr)
  );
};

const assertWacallsAdmin = (req: Request): void => {
  if (!["admin", "super"].includes(String(req.user.profile || ""))) {
    throw new AppError(
      "Apenas administradores podem gerenciar canais Wacalls.",
      403
    );
  }
};

export const wacallsRenameConnection = async (
  req: Request,
  res: Response
): Promise<Response> => {
  assertWacallsAdmin(req);
  const { companyId } = req.user;
  let voiceAgentId: number | null | undefined;
  if (req.body?.voiceAgentId !== undefined) {
    voiceAgentId = req.body.voiceAgentId ? Number(req.body.voiceAgentId) : null;
  }
  await WaCalls.renameWacallsConnection(
    Number(companyId),
    Number(req.params.connectionId),
    String(req.body?.name || ""),
    voiceAgentId
  );
  return res.json({ ok: true });
};

export const wacallsConnectionPair = async (
  req: Request,
  res: Response
): Promise<Response> => {
  assertWacallsAdmin(req);
  const { companyId } = req.user;
  await WaCalls.pairWacallsConnection(
    Number(companyId),
    Number(req.params.connectionId)
  );
  return res.json({ ok: true });
};

export const wacallsConnectionDelete = async (
  req: Request,
  res: Response
): Promise<Response> => {
  assertWacallsAdmin(req);
  const { companyId } = req.user;
  await WaCalls.deleteWacallsConnection(
    Number(companyId),
    Number(req.params.connectionId)
  );
  return res.status(204).send();
};

export const wacallsStatus = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const includeQr = ["admin", "super"].includes(String(req.user.profile || ""));
  const status = await WaCalls.getStatus(Number(companyId), includeQr);
  return res.json(status);
};

export const wacallsLogout = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  await WaCalls.logout(Number(companyId));
  return res.json({ ok: true });
};

export const wacallsCall = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const phone = String(req.body?.phone || req.body?.toNumber || "").replace(
    /\D/g,
    ""
  );
  if (!phone) {
    throw new AppError("Numero de destino obrigatorio.", 400);
  }
  const result = await WaCalls.startCall(
    Number(companyId),
    phone,
    clientIdOf(req),
    req.body?.connectionId ? Number(req.body.connectionId) : undefined,
    Boolean(req.body?.video)
  );
  return res.status(202).json(result);
};

// Ligação de SAÍDA conduzida pelo agente de voz IA (wacalls): a mídia é da
// engine, não do navegador — dispara via backend e devolve o registro criado.
export const wacallsAgentCall = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId, id: userId } = req.user;
  const phone = String(req.body?.phone || req.body?.toNumber || "").replace(/\D/g, "");
  if (!phone) {
    throw new AppError("Numero de destino obrigatorio.", 400);
  }
  const result = await originateWacallsVoiceCall({
    companyId: Number(companyId),
    userId: Number(userId),
    phone,
    connectionId: req.body?.connectionId ? Number(req.body.connectionId) : undefined,
    voiceAgentId: req.body?.voiceAgentId ? Number(req.body.voiceAgentId) : undefined,
    source: String(req.body?.source || "webphone_dialer"),
    leadId: req.body?.leadId ? Number(req.body.leadId) : undefined,
    opportunityId: req.body?.opportunityId ? Number(req.body.opportunityId) : undefined,
    pipelineId: req.body?.pipelineId ? Number(req.body.pipelineId) : undefined,
    stageId: req.body?.stageId ? Number(req.body.stageId) : undefined,
    contactId: req.body?.contactId ? Number(req.body.contactId) : undefined,
    sequenceId: req.body?.sequenceId ? Number(req.body.sequenceId) : undefined,
    sequenceTargetId: req.body?.sequenceTargetId ? Number(req.body.sequenceTargetId) : undefined,
  });
  return res.status(202).json(result);
};

export const wacallsWebrtc = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const sdpOffer = String(req.body?.sdpOffer || req.body?.sdp_offer || "");
  if (!sdpOffer) {
    throw new AppError("sdpOffer obrigatório.", 400);
  }
  const sdpAnswer = await WaCalls.negotiate(
    Number(companyId),
    req.params.callId,
    sdpOffer,
    clientIdOf(req),
    String(req.body?.sessionId || "") || undefined
  );
  return res.json({ sdpAnswer });
};

// Chamada RECEBIDA atendida pelo operador no Webfone: a engine faz o claim
// para este clientId; o áudio é negociado em seguida por /webrtc.
export const wacallsAcceptIncoming = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const result = await acceptWaCallsInboundCall({
    companyId: Number(companyId),
    sessionId: String(req.body?.sessionId || req.query.sessionId || "") || undefined,
    providerCallId: req.params.callId,
    clientId: clientIdOf(req)
  });
  return res.json(result);
};

export const wacallsRejectIncoming = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const result = await rejectWaCallsInboundCall({
    companyId: Number(companyId),
    sessionId: String(req.body?.sessionId || req.query.sessionId || "") || undefined,
    providerCallId: req.params.callId,
    clientId: clientIdOf(req)
  });
  return res.json(result);
};

export const wacallsEnd = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const sessionId = String(
    req.query.sessionId || req.body?.sessionId || ""
  ) || undefined;
  await WaCalls.endCall(
    Number(companyId),
    req.params.callId,
    clientIdOf(req),
    sessionId
  );
  // Fecha o registro da chamada recebida atendida pelo Webfone (a engine
  // emite `call-ended`, mas não dependemos dele para o histórico).
  if (sessionId) {
    try {
      await finishWaCallsInboundCall({
        companyId: Number(companyId),
        sessionId,
        providerCallId: req.params.callId,
        status: "completed"
      });
    } catch {
      /* histórico é best-effort; a chamada já foi encerrada na engine */
    }
  }
  return res.json({ ok: true });
};

export const wacallsVideoAction = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const action = String(req.params.action || "");
  if (!["request", "accept", "reject", "stop"].includes(action)) {
    throw new AppError("Ação de vídeo inválida.", 400);
  }
  await WaCalls.controlCallVideo(
    Number(companyId),
    req.params.callId,
    clientIdOf(req),
    action as "request" | "accept" | "reject" | "stop",
    String(req.body?.sessionId || "") || undefined
  );
  return res.json({ ok: true });
};

export const wacallsSendMessage = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const kind = String(req.params.kind || "");
  const allowedKinds = new Set([
    "text",
    "image",
    "audio",
    "video",
    "document",
    "location",
    "contact",
    "poll",
    "link-preview",
    "sticker",
    "ptv",
    "buttons",
    "interactive",
    "list",
    "carousel",
    "disappearing"
  ]);
  if (!allowedKinds.has(kind))
    throw new AppError("Tipo de mensagem Wacalls inválido.", 400);
  const payload = { ...(req.body || {}) };
  if (!payload.url && payload.mediaUrl) {
    payload.url = payload.mediaUrl;
    delete payload.mediaUrl;
  }
  if (!payload.to) throw new AppError("Destinatário obrigatório.", 400);
  if (kind === "text" && !payload.text)
    throw new AppError("Texto da mensagem obrigatório.", 400);
  if (kind === "disappearing" && !payload.text) {
    throw new AppError("Texto da mensagem obrigatório.", 400);
  }
  if (
    ["buttons", "interactive"].includes(kind) &&
    !Array.isArray(payload.buttons)
  ) {
    throw new AppError("Informe os botões da mensagem.", 400);
  }
  if (kind === "list" && !Array.isArray(payload.sections)) {
    throw new AppError("Informe as seções da lista.", 400);
  }
  if (kind === "carousel" && !Array.isArray(payload.cards)) {
    throw new AppError("Informe os cards do carrossel.", 400);
  }
  if (
    kind === "poll" &&
    (!payload.name ||
      !Array.isArray(payload.options) ||
      payload.options.length < 2)
  ) {
    throw new AppError(
      "Informe a pergunta e ao menos duas opções da enquete.",
      400
    );
  }
  if (
    ["image", "audio", "video", "document", "sticker", "ptv"].includes(kind) &&
    !payload.url &&
    !payload.base64 &&
    !payload.mediaUrl
  ) {
    throw new AppError("Informe a URL ou o conteúdo base64 da mídia.", 400);
  }
  const result = await WaCalls.sendWacallsMessage(
    Number(companyId),
    Number(req.params.connectionId),
    kind,
    payload
  );
  return res.status(200).json(result);
};

export const wacallsMessages = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const result = await WaCalls.getWacallsMessages(
    Number(req.user.companyId),
    Number(req.params.connectionId),
    req.query as any
  );
  return res.json(result);
};
