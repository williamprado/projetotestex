import AppError from "../../errors/AppError";
import GetDefaultWhatsApp from "../../helpers/GetDefaultWhatsApp";
import {
  normalizePhoneNumber,
  stripCompanionDeviceSuffix
} from "../../helpers/normalizeContactNumber";
import { getWbot } from "../../libs/wbot";
import Whatsapp from "../../models/Whatsapp";
import { ProviderFactory } from "../whatsapp/providers/ProviderFactory";
import {
  waCheckContact,
  waGetSession,
  isWaCallsSessionConnected
} from "../CallProviderServices/WaCallsClient";

const buildWhatsAppNumberCandidates = (rawNumber: string): string[] => {
  const digits = String(rawNumber || "")
    .replace(/\D/g, "")
    .replace(/^0+/, "");
  const normalized = normalizePhoneNumber(digits) || digits;
  const candidates = new Set<string>();

  const appendCandidate = (value?: string | null) => {
    const candidate = String(value || "").replace(/\D/g, "");
    if (candidate.length >= 10 && candidate.length <= 13) {
      candidates.add(candidate);
    }
  };

  appendCandidate(normalized);
  appendCandidate(digits);

  const national = normalized.startsWith("55")
    ? normalized.slice(2)
    : normalized;

  // Brasil: tenta automaticamente com e sem o nono dígito.
  if (national.length === 11 && national[2] === "9") {
    appendCandidate(`55${national.slice(0, 2)}${national.slice(3)}`);
    appendCandidate(`${national.slice(0, 2)}${national.slice(3)}`);
  }

  if (national.length === 10) {
    appendCandidate(`55${national.slice(0, 2)}9${national.slice(2)}`);
    appendCandidate(`${national.slice(0, 2)}9${national.slice(2)}`);
  }

  return Array.from(candidates);
};

// Engine whatsmeow: valida os candidatos pelo provider (serviço Go) — a
// sessão não vive em memória, então não há wbot.onWhatsApp. Retorna o número
// canônico (dígitos do JID) ou lança, igual ao caminho Baileys.
const checkViaWhatsMeow = async (
  whatsapp: Whatsapp,
  number: string,
  isGroup: boolean
): Promise<string> => {
  const provider = ProviderFactory.createProvider(
    whatsapp,
    null,
    whatsapp.companyId
  ) as any;

  if (isGroup) {
    // grupo: o JID já é o identificador; não passa por onWhatsApp
    return number.split("@")[0];
  }

  const candidates = buildWhatsAppNumberCandidates(number);
  if (candidates.length === 0) {
    throw new AppError("Este número não está cadastrado no whatsapp");
  }

  const results = await provider.checkNumbers(candidates);
  const found = (results || []).find((r: any) => r?.exists && r?.jid);
  if (!found) {
    throw new AppError("Este número não está cadastrado no whatsapp");
  }
  return String(found.jid).split("@")[0];
};

const checkViaWacalls = async (
  whatsapp: Whatsapp,
  number: string,
  isGroup: boolean
): Promise<string> => {
  if (isGroup) return number.split("@")[0];
  const sessionId = String((whatsapp as any)?.wacallsSessionId || "");
  if (!sessionId)
    throw new AppError("Canal Wacalls sem sessão conectada.", 409);
  const session = await waGetSession(sessionId);
  if (!isWaCallsSessionConnected(session)) {
    throw new AppError("Canal Wacalls ainda não está conectado.", 409);
  }

  const candidates = buildWhatsAppNumberCandidates(number);
  if (candidates.length === 0) {
    throw new AppError("Número inválido para consulta.", 400);
  }

  // AstraCalls resolve o nono dígito, mas alguns números legados só são
  // encontrados na segunda forma enviada (com/sem o nono dígito). Percorre
  // as mesmas variantes do provider Baileys/WhatsMeow até confirmar um JID.
  for (const candidate of candidates) {
    const result = await waCheckContact(sessionId, candidate);
    if (result.exists) {
      // Algumas versões AstraCalls devolvem o LID em jid E number mesmo
      // quando a consulta por telefone foi confirmada. LID não é telefone.
      const jid = stripCompanionDeviceSuffix(result.jid);
      if (jid.endsWith("@lid")) {
        return normalizePhoneNumber(candidate) || candidate;
      }
      const canonical = stripCompanionDeviceSuffix(
        result.number || jid || candidate
      ).split("@")[0];
      const digits = normalizePhoneNumber(canonical);
      if (digits) return digits;
      return normalizePhoneNumber(candidate) || candidate;
    }
  }
  throw new AppError("Este número não está cadastrado no whatsapp");
};

const CheckContactNumber = async (
  number: string,
  companyId: number,
  isGroup: boolean = false,
  whatsappId?: number
): Promise<string> => {
  // Resolve a conexão-alvo primeiro para saber a engine.
  let connection: Whatsapp | null = null;
  if (whatsappId) {
    connection = await Whatsapp.findByPk(whatsappId);
  } else {
    connection = await GetDefaultWhatsApp(null, companyId);
  }

  const isWhatsMeow =
    connection?.provider === "whatsmeow" ||
    (connection as any)?.channel === "whatsapp_whatsmeow";
  if (connection && isWhatsMeow) {
    return checkViaWhatsMeow(connection, number, isGroup);
  }

  const isWacalls =
    connection?.provider === "wacalls" ||
    (connection as any)?.channel === "whatsapp_wacalls";
  if (connection && isWacalls) {
    return checkViaWacalls(connection, number, isGroup);
  }

  const wbot = getWbot(connection ? connection.id : whatsappId);

  let numberArray;

  if (isGroup) {
    const grupoMeta = await wbot.groupMetadata(number);
    numberArray = [
      {
        jid: grupoMeta.id,
        exists: true
      }
    ];
  } else {
    const candidates = buildWhatsAppNumberCandidates(number);

    if (candidates.length === 0) {
      throw new AppError("Este número não está cadastrado no whatsapp");
    }

    for (const candidate of candidates) {
      numberArray = await wbot.onWhatsApp(`${candidate}@s.whatsapp.net`);
      if (numberArray?.[0]?.exists) {
        return numberArray[0].jid.split("@")[0];
      }
    }
  }

  const isNumberExit = numberArray;

  if (!isNumberExit[0]?.exists) {
    throw new AppError("Este número não está cadastrado no whatsapp");
  }

  return isGroup ? number.split("@")[0] : isNumberExit[0].jid.split("@")[0];
};

export default CheckContactNumber;
