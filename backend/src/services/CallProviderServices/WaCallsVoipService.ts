import AppError from "../../errors/AppError";
import Company from "../../models/Company";
import Plan from "../../models/Plan";
import CallProviderSetting from "../../models/CallProviderSetting";
import Whatsapp from "../../models/Whatsapp";
import { assertWhatsmeowVoipAllowed } from "./WhatsmeowVoipProviderService";
import { getWaCallsSessionState } from "./WaCallsEventConsumer";
import {
  isWaCallsConfigured,
  waCreateSession,
  waPairSession,
  waDeleteSession,
  waGetSession,
  waListSessions,
  waStartCall,
  waWebRTC,
  waEndCall,
  waCallVideoAction,
  waSendMessage,
  waGetSessionMessages,
  isWaCallsSessionConnected
} from "./WaCallsClient";

// Orquestra o canal WhatsApp + ligações multiempresa, incluindo pareamento,
// sinalização e mensagens. O áudio flui do browser para a Wacalls por WebRTC.

const assertConfigured = (): void => {
  if (!isWaCallsConfigured()) {
    throw new AppError(
      "Serviço de voz não configurado neste servidor (WACALLS_URL).",
      501
    );
  }
};

export const assertWacallsPlanAllowed = async (companyId: number): Promise<void> => {
  const company = await Company.findByPk(companyId, { include: [{ model: Plan, as: "plan" }] });
  if (!(company as any)?.plan?.useWhatsmeowVoip) throw new AppError("WhatsApp e Ligações Wacalls não estão liberados no plano.", 403);
};

const activeCalls = new Map<string, { sessionId: string; clientId: string }>();
const activeCallKey = (companyId: number, callId: string) => `${companyId}:${callId}`;

export const createWacallsConnection = async (companyId: number, name: string) => {
  await assertWacallsPlanAllowed(companyId);
  const callSettings = await CallProviderSetting.findOne({ where: { companyId } });
  if (!(callSettings as any)?.whatsmeowVoipEnabled) throw new AppError("Ative WhatsApp e Ligações nas Configurações de Chamadas.", 403);
  assertConfigured();
  const normalizedName = String(name || "").trim();
  if (normalizedName.length < 2 || normalizedName.length > 255) throw new AppError("Nome do canal deve ter entre 2 e 255 caracteres.", 400);
  const company = await Company.findByPk(companyId, { include: [{ model: Plan, as: "plan" }] });
  if (!company) throw new AppError("Empresa não encontrada.", 404);
  const [connectionCount, duplicateName] = await Promise.all([
    Whatsapp.count({ where: { companyId } }),
    Whatsapp.findOne({ where: { name: normalizedName } })
  ]);
  if (company.plan?.connections != null && connectionCount >= company.plan.connections) {
    throw new AppError(`Limite de conexões do plano atingido (${company.plan.connections}).`, 403);
  }
  if (duplicateName) {
    throw new AppError("Esse nome já está sendo usado por outra conexão.", 409);
  }
  const connection = await Whatsapp.create({ companyId, name: normalizedName, channel: "whatsapp_wacalls", provider: "wacalls", status: "OPENING" } as any);
  return provisionWacallsConnection(connection);
};

// Reuse the same AstraCalls session provisioning for channels created from
// Canais and from Call Settings. Whatsapp.id remains the shared local identity.
export const provisionWacallsConnection = async (connection: Whatsapp) => {
  const companyId = Number(connection.companyId);
  let sessionId: string | null = null;
  try {
    await assertWacallsPlanAllowed(companyId);
    assertConfigured();
    sessionId = await waCreateSession(`atendzappy-${companyId}-${connection.id}-${connection.name}`.slice(0, 80));
    await connection.update({ wacallsSessionId: sessionId, status: "OPENING" } as any);
    await waPairSession(sessionId);
    await connection.update({ status: "qrcode" } as any);
    return { id: connection.id, sessionId };
  } catch (error) {
    if (!sessionId) await connection.destroy();
    throw error;
  }
};

export const listWacallsConnections = async (companyId: number, includeQr = false) => {
  await assertWacallsPlanAllowed(companyId);
  const [connections, settings] = await Promise.all([
    Whatsapp.findAll({ where: { companyId, channel: "whatsapp_wacalls" }, order: [["id", "ASC"]] }),
    CallProviderSetting.findOne({ where: { companyId } })
  ]);
  const legacySessionId = (settings as any)?.wacallsSessionId;
  let remoteSessions: Awaited<ReturnType<typeof waListSessions>> = [];
  let remoteStatusAvailable = false;
  if ((legacySessionId || connections.some(connection => connection.wacallsSessionId)) && isWaCallsConfigured()) {
    try {
      remoteSessions = await waListSessions();
      remoteStatusAvailable = true;
    } catch { /* mantém os dados locais editáveis */ }
  }
  const mapped: any[] = await Promise.all(connections.map(async connection => {
    const remote = connection.wacallsSessionId ? remoteSessions.find(session => session.id === connection.wacallsSessionId) || null : null;
    const cached = connection.wacallsSessionId ? getWaCallsSessionState(connection.wacallsSessionId) : null;
    const jid = remote?.jid || remote?.lastJid || cached?.jid || "";
    const paired = remote
      ? isWaCallsSessionConnected(remote)
      : isWaCallsSessionConnected(cached);
    const remoteState = String(remote?.state || cached?.state || "").toLowerCase();
    let status = "DISCONNECTED";
    if (paired) status = "CONNECTED";
    else if (cached?.qr || remoteState === "qr") status = "qrcode";
    else if (["opening", "starting", "connecting"].includes(remoteState)) status = "OPENING";
    // Keep the shared channel record in sync so Canais, campaigns and ticket
    // selectors see the same status as the Wacalls webphone.
    if (remoteStatusAvailable && remote) {
      const nextNumber = jid.split("@")[0];
      if (connection.status !== status || (nextNumber && connection.number !== nextNumber)) {
        await connection.update({ status, ...(nextNumber ? { number: nextNumber } : {}) } as any);
      }
    }
    return { id: connection.id, sessionId: connection.wacallsSessionId, name: connection.name, number: jid.split("@")[0], promptId: connection.promptId, status, paired, qr: includeQr ? cached?.qr || "" : "", updatedAt: connection.updatedAt };
  }));
  if (legacySessionId && !connections.some(connection => connection.wacallsSessionId === legacySessionId)) {
    const remote = remoteSessions.find(session => session.id === legacySessionId) || null;
    const cached = getWaCallsSessionState(legacySessionId);
    const jid = remote?.jid || remote?.lastJid || cached?.jid || "";
    const paired = remote
      ? isWaCallsSessionConnected(remote)
      : isWaCallsSessionConnected(cached);
    let status = paired ? "CONNECTED" : "DISCONNECTED";
    if (!paired && cached?.qr) status = "qrcode";
    mapped.unshift({
      id: `legacy-${legacySessionId}`,
      name: "Wacalls voice (legado)",
      number: jid.split("@")[0],
      promptId: null,
      status,
      paired,
      qr: includeQr ? cached?.qr || "" : "",
      updatedAt: settings?.updatedAt
    });
  }
  return mapped;
};

export const pairWacallsConnection = async (companyId: number, connectionId: number) => {
  await assertWacallsPlanAllowed(companyId);
  assertConfigured();
  const connection = await Whatsapp.findOne({ where: { id: connectionId, companyId, channel: "whatsapp_wacalls" } });
  if (!connection) throw new AppError("Canal Wacalls não encontrado.", 404);
  let sessionId = connection.wacallsSessionId;
  if (sessionId && isWaCallsSessionConnected(await waGetSession(sessionId))) {
    await waDeleteSession(sessionId);
    sessionId = null;
    await connection.update({ wacallsSessionId: null, status: "DISCONNECTED" } as any);
  }
  let created = false;
  if (!sessionId || !(await waGetSession(sessionId))) {
    sessionId = await waCreateSession(`atendzappy-${companyId}-${connection.id}-${connection.name}`.slice(0, 80));
    await connection.update({ wacallsSessionId: sessionId } as any);
    created = true;
  }
  try {
    await waPairSession(sessionId);
  } catch (error) {
    if (created) {
      try { await waDeleteSession(sessionId); } catch { /* sessão remota criada parcialmente */ }
      await connection.update({ wacallsSessionId: null, status: "DISCONNECTED" } as any);
    }
    throw error;
  }
  await connection.update({ status: "qrcode" });
};

export const deleteWacallsConnection = async (companyId: number, connectionId: number) => {
  await assertWacallsPlanAllowed(companyId);
  const connection = await Whatsapp.findOne({ where: { id: connectionId, companyId, channel: "whatsapp_wacalls" } });
  if (!connection) throw new AppError("Canal Wacalls não encontrado.", 404);
  if (connection.wacallsSessionId) {
    try { await waDeleteSession(connection.wacallsSessionId); } catch { /* sessão remota ausente */ }
  }
  await connection.destroy();
};

export const renameWacallsConnection = async (companyId: number, connectionId: number, name: string, voiceAgentId?: number | null) => {
  await assertWacallsPlanAllowed(companyId);
  const connection = await Whatsapp.findOne({ where: { id: connectionId, companyId, channel: "whatsapp_wacalls" } });
  if (!connection) throw new AppError("Canal Wacalls não encontrado.", 404);
  const normalizedName = String(name || "").trim();
  if (normalizedName.length < 2 || normalizedName.length > 255) throw new AppError("Nome do canal deve ter entre 2 e 255 caracteres.", 400);
  const duplicateName = await Whatsapp.findOne({ where: { name: normalizedName } });
  if (duplicateName && duplicateName.id !== connection.id) throw new AppError("Esse nome já está sendo usado por outra conexão.", 409);
  if (voiceAgentId) {
    // O seletor da UI lista agentes com config.capabilities.voice — validar só
    // por templateKey recusava esses agentes ao vincular o canal.
    const agent = await import("../VoiceAgentService/FindVoiceAgentService").then(module => module.default(companyId, voiceAgentId));
    if (!agent) throw new AppError("Agente de voz não encontrado.", 404);
  }
  const updates: Record<string, any> = { name: normalizedName };
  if (voiceAgentId !== undefined) updates.promptId = voiceAgentId;
  await connection.update(updates as any);
};

// Garante que a empresa tem uma sessão WaCalls; cria e persiste se não houver.
const ensureSession = async (companyId: number): Promise<string> => {
  const settings = await CallProviderSetting.findOne({ where: { companyId } });
  const existing = (settings as any)?.wacallsSessionId;
  if (existing) {
    // Confirma que a sessão ainda existe no serviço (pode ter sido removida).
    const remote = await waGetSession(existing);
    if (remote) return existing;
  }
  const company = await Company.findByPk(companyId, { attributes: ["id", "name"] });
  const sid = await waCreateSession(`empresa-${companyId}-${company?.name || ""}`.slice(0, 60));
  if (settings) {
    await settings.update({ wacallsSessionId: sid } as any);
  } else {
    await CallProviderSetting.create({ companyId, wacallsSessionId: sid } as any);
  }
  return sid;
};

// Inicia/renova o pareamento: garante sessão + dispara QR novo. O QR chega pelo
// SSE (cache) e é lido em getStatus.
export const startPairing = async (companyId: number): Promise<{ sessionId: string }> => {
  await assertWacallsPlanAllowed(companyId);
  const settings = await CallProviderSetting.findOne({ where: { companyId } });
  if (!(settings as any)?.whatsmeowVoipEnabled) throw new AppError("Ative WhatsApp e Ligações nas Configurações de Chamadas.", 403);
  assertConfigured();
  const sid = await ensureSession(companyId);
  await waPairSession(sid);
  return { sessionId: sid };
};

export const getStatus = async (
  companyId: number,
  includeQr?: boolean
): Promise<{ sessionId: string | null; paired: boolean; qr: string; jid: string; state: string; connections: any[] }> => {
  await assertWacallsPlanAllowed(companyId);
  const settings = await CallProviderSetting.findOne({ where: { companyId } });
  const sid = (settings as any)?.wacallsSessionId || null;
  if (!sid) {
    return { sessionId: null, paired: false, qr: "", jid: "", state: "none", connections: await listWacallsConnections(companyId, Boolean(includeQr)) };
  }
  const remote = await waGetSession(sid);
  const cached = getWaCallsSessionState(sid);
  return {
    sessionId: sid,
    paired: remote
      ? isWaCallsSessionConnected(remote)
      : isWaCallsSessionConnected(cached),
    qr: cached?.qr || "",
    jid: remote?.jid || cached?.jid || "",
    state: remote?.state || cached?.state || "unknown",
    connections: await listWacallsConnections(companyId, Boolean(includeQr))
  };
};

export const logout = async (companyId: number): Promise<void> => {
  await assertWacallsPlanAllowed(companyId);
  const settings = await CallProviderSetting.findOne({ where: { companyId } });
  const sid = (settings as any)?.wacallsSessionId;
  if (sid) {
    try {
      await waDeleteSession(sid);
    } catch {
      /* segue e limpa o vínculo mesmo se o serviço já removeu */
    }
    await settings?.update({ wacallsSessionId: null } as any);
  }
};

// Resolve a sessão pareada da empresa (para discar). Lança se não pareada.
const requirePairedSession = async (companyId: number): Promise<string> => {
  const st = await getStatus(companyId);
  if (!st.sessionId) {
    throw new AppError("Nenhum número de voz pareado para esta empresa.", 409);
  }
  if (!st.paired) {
    throw new AppError("Número de voz ainda não conectado (pareie o chip).", 409);
  }
  return st.sessionId;
};

export const startCall = async (
  companyId: number,
  phone: string,
  clientId: string,
  connectionId: number | undefined,
  video = false
): Promise<{ callId: string; sessionId: string }> => {
  await assertWacallsPlanAllowed(companyId);
  await assertWhatsmeowVoipAllowed(companyId);
  assertConfigured();
  const normalizedPhone = String(phone || "").replace(/\D/g, "");
  if (!normalizedPhone || normalizedPhone.length < 8 || normalizedPhone.length > 15) {
    throw new AppError("Informe um número WhatsApp válido para ligar.", 400);
  }
  let sid: string;
  if (connectionId) {
    const connection = await Whatsapp.findOne({ where: { id: connectionId, companyId, channel: "whatsapp_wacalls" } });
    if (!connection?.wacallsSessionId) throw new AppError("Canal Wacalls sem sessão configurada.", 409);
    const session = await waGetSession(connection.wacallsSessionId);
    if (!isWaCallsSessionConnected(session)) throw new AppError("Canal Wacalls ainda não está conectado.", 409);
    sid = connection.wacallsSessionId;
  } else {
    const legacyStatus = await getStatus(companyId);
    if (!legacyStatus.sessionId || !legacyStatus.paired) throw new AppError("Selecione um número Wacalls pareado para ligar.", 409);
    sid = legacyStatus.sessionId;
  }
  const callId = await waStartCall(sid, normalizedPhone, clientId, video);
  activeCalls.set(activeCallKey(companyId, callId), { sessionId: sid, clientId });
  return { callId, sessionId: sid };
};

// Chamadas conduzidas pela engine de voz encerram pela bridge (DELETE direto
// no provider), nunca por endCall do operador — sem isso a entrada ficaria
// presa no Map para sempre.
export const forgetActiveCall = (companyId: number, callId: string): void => {
  activeCalls.delete(activeCallKey(companyId, callId));
};

export const negotiate = async (
  companyId: number,
  callId: string,
  sdpOffer: string,
  clientId: string,
  requestedSessionId?: string
): Promise<string> => {
  await assertWacallsPlanAllowed(companyId);
  await assertWhatsmeowVoipAllowed(companyId);
  const active = activeCalls.get(activeCallKey(companyId, callId));
  if (active && active.clientId !== clientId) throw new AppError("Chamada pertence a outro operador.", 403);
  let sid = active?.sessionId || "";
  if (requestedSessionId) {
    const ownedChannel = await Whatsapp.findOne({ where: { companyId, channel: "whatsapp_wacalls", wacallsSessionId: requestedSessionId } });
    const legacy = await CallProviderSetting.findOne({ where: { companyId, wacallsSessionId: requestedSessionId } });
    if (!ownedChannel && !legacy) throw new AppError("Sessão Wacalls não pertence a esta empresa.", 403);
    if (sid && sid !== requestedSessionId) throw new AppError("Sessão não corresponde à chamada.", 403);
    sid = requestedSessionId;
  }
  if (!sid) sid = await requirePairedSession(companyId);
  return waWebRTC(sid, callId, sdpOffer, clientId);
};

export const endCall = async (
  companyId: number,
  callId: string,
  clientId: string,
  requestedSessionId?: string
): Promise<void> => {  await assertWacallsPlanAllowed(companyId);
  const active = activeCalls.get(activeCallKey(companyId, callId));
  if (active && active.clientId !== clientId) throw new AppError("Chamada pertence a outro operador.", 403);
  let sid = active?.sessionId || "";
  if (requestedSessionId) {
    const ownedChannel = await Whatsapp.findOne({ where: { companyId, channel: "whatsapp_wacalls", wacallsSessionId: requestedSessionId } });
    const legacy = await CallProviderSetting.findOne({ where: { companyId, wacallsSessionId: requestedSessionId } });
    if (!ownedChannel && !legacy) throw new AppError("Sessão Wacalls não pertence a esta empresa.", 403);
    if (sid && sid !== requestedSessionId) throw new AppError("Sessão não corresponde à chamada.", 403);
    sid = requestedSessionId;
  }
  if (!sid) {
    const settings = await CallProviderSetting.findOne({ where: { companyId } });
    sid = (settings as any)?.wacallsSessionId;
  }
  if (!sid) return;
  await waEndCall(sid, callId, clientId);
  activeCalls.delete(activeCallKey(companyId, callId));
};

export const controlCallVideo = async (
  companyId: number,
  callId: string,
  clientId: string,
  action: "request" | "accept" | "reject" | "stop",
  requestedSessionId?: string
): Promise<void> => {
  await assertWacallsPlanAllowed(companyId);
  await assertWhatsmeowVoipAllowed(companyId);
  const active = activeCalls.get(activeCallKey(companyId, callId));
  if (active && active.clientId !== clientId) throw new AppError("Chamada pertence a outro operador.", 403);
  let sessionId = active?.sessionId || "";
  if (requestedSessionId) {
    const ownedChannel = await Whatsapp.findOne({ where: { companyId, channel: "whatsapp_wacalls", wacallsSessionId: requestedSessionId } });
    const legacy = await CallProviderSetting.findOne({ where: { companyId, wacallsSessionId: requestedSessionId } });
    if (!ownedChannel && !legacy) throw new AppError("Sessão Wacalls não pertence a esta empresa.", 403);
    if (sessionId && sessionId !== requestedSessionId) throw new AppError("Sessão não corresponde à chamada.", 403);
    sessionId = requestedSessionId;
  }
  if (!sessionId) throw new AppError("Sessão da chamada Wacalls não encontrada.", 404);
  await waCallVideoAction(sessionId, callId, clientId, action);
};

// API comum para a central de atendimento, webphone e campanhas. A sessão
// precisa pertencer à empresa e estar pareada antes de qualquer envio.
export const sendWacallsMessage = async (
  companyId: number,
  connectionId: number,
  kind: string,
  payload: Record<string, unknown>
) => {
  const company = await Company.findByPk(companyId, { include: [{ model: Plan, as: "plan" }] });
  if (!(company as any)?.plan?.useWhatsmeowVoip) throw new AppError("WhatsApp e Ligações Wacalls não estão liberados no plano.", 403);
  const settings = await CallProviderSetting.findOne({ where: { companyId } });
  if (!(settings as any)?.whatsmeowVoipEnabled) throw new AppError("Ative WhatsApp e Ligações nas Configurações de Chamadas.", 403);
  assertConfigured();
  const connection = await Whatsapp.findOne({
    where: { id: connectionId, companyId, channel: "whatsapp_wacalls" }
  });
  if (!connection?.wacallsSessionId) throw new AppError("Canal Wacalls não encontrado ou sem sessão.", 404);
  const session = await waGetSession(connection.wacallsSessionId);
  if (!isWaCallsSessionConnected(session)) throw new AppError("Canal Wacalls ainda não está conectado.", 409);
  return waSendMessage(connection.wacallsSessionId, kind, payload);
};

export const getWacallsMessages = async (
  companyId: number,
  connectionId: number,
  params: Record<string, unknown> = {}
) => {
  const company = await Company.findByPk(companyId, { include: [{ model: Plan, as: "plan" }] });
  if (!(company as any)?.plan?.useWhatsmeowVoip) throw new AppError("WhatsApp e Ligações Wacalls não estão liberados no plano.", 403);
  const connection = await Whatsapp.findOne({
    where: { id: connectionId, companyId, channel: "whatsapp_wacalls" }
  });
  if (!connection?.wacallsSessionId) throw new AppError("Canal Wacalls não encontrado ou sem sessão.", 404);
  const session = await waGetSession(connection.wacallsSessionId);
  if (!isWaCallsSessionConnected(session)) throw new AppError("Canal Wacalls ainda não está conectado.", 409);
  return waGetSessionMessages(connection.wacallsSessionId, params);
};
