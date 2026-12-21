import axios, { AxiosInstance } from "axios";
import AppError from "../../errors/AppError";

// Cliente HTTP do voip-bridge-server (fork williamprado/whatsmeow, módulo
// voip/). O bridge conecta uma chamada nativa do WhatsApp a um operador no
// navegador via WebRTC: o backend só faz proxy autenticado — o SDP vem do
// browser e o áudio flui browser↔bridge (SRTP), nunca por aqui.
//
// Envs: WHATSMEOW_VOIP_URL (ex.: http://atendzappy_voip_bridge:8080) e
// WHATSMEOW_VOIP_TOKEN (= AUTH_TOKEN do bridge).

let http: AxiosInstance | null = null;

export const isVoipBridgeConfigured = (): boolean =>
  Boolean(process.env.WHATSMEOW_VOIP_URL);

const getHttp = (): AxiosInstance => {
  if (!isVoipBridgeConfigured()) {
    throw new AppError(
      "Serviço de voz WhatsMeow não configurado neste servidor (WHATSMEOW_VOIP_URL).",
      501
    );
  }
  if (!http) {
    http = axios.create({
      baseURL: process.env.WHATSMEOW_VOIP_URL,
      timeout: 15000,
      headers: process.env.WHATSMEOW_VOIP_TOKEN
        ? { Authorization: `Bearer ${process.env.WHATSMEOW_VOIP_TOKEN}` }
        : undefined
    });
  }
  return http;
};

// Retry-once em erro de REDE (sem response): após restart do bridge, o pool
// keep-alive do axios pode segurar uma conexão morta pro container antigo — a
// 1ª request falha (ECONNRESET/timeout) e a 2ª já reconecta. Só reenvia quando
// NÃO houve resposta HTTP (senão o bridge respondeu erro e nao deve repetir).
const isNetworkError = (err: any): boolean =>
  Boolean(err) && !err.response && !(err instanceof AppError);

const withRetry = async <T>(fn: () => Promise<T>): Promise<T> => {
  try {
    return await fn();
  } catch (err) {
    if (isNetworkError(err)) {
      return await fn();
    }
    throw err;
  }
};

// Converte falhas HTTP do bridge em AppError legível (o bridge responde
// {"error": "..."} com 403 no guard anti-ban e 500 em falha de sinalização).
const rethrow = (err: any): never => {
  if (err instanceof AppError) throw err;
  const status = err?.response?.status;
  const detail = err?.response?.data?.error || err?.message || "erro desconhecido";
  if (status === 403) {
    throw new AppError(`Chamada bloqueada pelo guard anti-ban: ${detail}`, 429);
  }
  if (!status) {
    throw new AppError("Serviço de voz WhatsMeow indisponível.", 503);
  }
  throw new AppError(`Falha no serviço de voz WhatsMeow: ${detail}`, 502);
};

export const bridgeStartCall = async (toNumber: string): Promise<string> => {
  try {
    const { data } = await withRetry(() =>
      getHttp().post("/api/call", { to: toNumber })
    );
    return String(data.call_id);
  } catch (err) {
    return rethrow(err);
  }
};

export const bridgeWebRTC = async (
  callId: string,
  sdpOffer: string
): Promise<string> => {
  try {
    const { data } = await withRetry(() =>
      getHttp().post(`/api/call/${encodeURIComponent(callId)}/webrtc`, {
        sdp_offer: sdpOffer
      })
    );
    return String(data.sdp_answer);
  } catch (err) {
    return rethrow(err);
  }
};

export const bridgeAcceptCall = async (callId: string): Promise<void> => {
  try {
    await withRetry(() =>
      getHttp().post(`/api/call/${encodeURIComponent(callId)}/accept`)
    );
  } catch (err) {
    rethrow(err);
  }
};

export const bridgeRejectCall = async (callId: string): Promise<void> => {
  try {
    await withRetry(() =>
      getHttp().post(`/api/call/${encodeURIComponent(callId)}/reject`)
    );
  } catch (err) {
    rethrow(err);
  }
};

export const bridgeEndCall = async (callId: string): Promise<void> => {
  try {
    await withRetry(() =>
      getHttp().delete(`/api/call/${encodeURIComponent(callId)}`)
    );
  } catch (err) {
    rethrow(err);
  }
};

export const bridgeGetIceServers = async (): Promise<any[]> => {
  try {
    const { data } = await withRetry(() => getHttp().get("/api/config"));
    return Array.isArray(data.ice_servers) ? data.ice_servers : [];
  } catch (err) {
    return rethrow(err);
  }
};
