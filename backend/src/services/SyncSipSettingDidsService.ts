import { Op } from "sequelize";
import SipDid from "../models/SipDid";
import SipSetting from "../models/SipSetting";
import SipDidRoute from "../models/SipDidRoute";
import FindVoiceAgentService from "./VoiceAgentService/FindVoiceAgentService";
import AppError from "../errors/AppError";

type RawDid = {
  number?: string;
  value?: string;
  label?: string;
  name?: string;
  default?: boolean;
  isDefault?: boolean;
  voiceAgentId?: number | null;
};

export type NormalizedSipDid = {
  number: string;
  label: string;
  default: boolean;
  voiceAgentId?: number | null;
};

const SCREEN_PROVIDER_REF = "sip-settings";

export const normalizeSipDid = (did: RawDid | null | undefined): NormalizedSipDid | null => {
  if (!did) {
    return null;
  }

  const number = String(did.number || did.value || "").replace(/\D/g, "");
  if (!number) {
    return null;
  }

  return {
    number,
    label: String(did.label || did.name || number).trim(),
    default: Boolean(did.default || did.isDefault),
    voiceAgentId: did.voiceAgentId ? Number(did.voiceAgentId) : null
  };
};

export const normalizeSipDids = (metadata: any = {}): NormalizedSipDid[] => {
  const dids = Array.isArray(metadata?.dids)
    ? metadata.dids.map(normalizeSipDid).filter(Boolean) as NormalizedSipDid[]
    : [];

  const fallbackDid = normalizeSipDid({
    number: metadata?.trunkDid || metadata?.did || metadata?.defaultDid,
    label: "Principal",
    default: true
  });

  if (!dids.length && fallbackDid) {
    dids.push(fallbackDid);
  }

  if (!dids.length) {
    return [];
  }

  const uniqueDids = dids.reduce<NormalizedSipDid[]>((acc, did) => {
    if (!acc.some(item => item.number === did.number)) {
      acc.push(did);
    }
    return acc;
  }, []);

  const defaultIndex = uniqueDids.findIndex(did => did.default);
  return uniqueDids.map((did, index) => ({
    ...did,
    default: defaultIndex >= 0 ? index === defaultIndex : index === 0
  }));
};

const serializeDid = (did: SipDid): NormalizedSipDid => {
  const plain = did.toJSON() as any;
  return {
    number: plain.normalizedNumber || String(plain.number || "").replace(/\D/g, ""),
    label: plain.name || plain.number,
    default: Boolean(plain.isDefault),
    voiceAgentId: plain.metadata?.voiceAgentId ? Number(plain.metadata.voiceAgentId) : null
  };
};

export const listSipSettingDids = async (
  companyId: number,
  sipSettingId?: number | null
): Promise<NormalizedSipDid[]> => {
  const where: any = {
    companyId,
    isActive: true,
    allowedForOutbound: true
  };

  if (sipSettingId) {
    where.sipSettingId = sipSettingId;
  }

  const dids = await SipDid.findAll({
    where,
    order: [["priority", "ASC"], ["id", "ASC"]]
  });

  if (!dids.length) {
    return [];
  }

  const serialized = dids.map(serializeDid);
  const hasDefault = serialized.some(did => did.default);

  return serialized.map((did, index) => ({
    ...did,
    default: hasDefault ? did.default : index === 0
  }));
};

export const syncSipSettingDids = async (
  setting: SipSetting,
  metadata: any = {}
): Promise<NormalizedSipDid[]> => {
  const normalizedDids = normalizeSipDids(metadata);
  const companyId = Number(setting.companyId);
  const sipSettingId = Number(setting.id);
  const normalizedNumbers = normalizedDids.map(did => did.number);

  if (!normalizedDids.length) {
    await SipDid.update(
      { isActive: false, isDefault: false },
      { where: { companyId, sipSettingId, providerRef: SCREEN_PROVIDER_REF } }
    );
    return [];
  }

  if (normalizedDids.some(did => did.default)) {
    await SipDid.update({ isDefault: false }, { where: { companyId } });
  }

  await Promise.all(normalizedDids.map(async (did, index) => {
    if (did.voiceAgentId) {
      const agent = await FindVoiceAgentService(companyId, Number(did.voiceAgentId), { activeOnly: true });
      if (!agent) throw new AppError("Agente de voz ativo não encontrado para o DID.", 400);
    }
    const existing = await SipDid.findOne({
      where: {
        companyId,
        normalizedNumber: did.number
      }
    });

    const payload: any = {
      companyId,
      sipSettingId,
      name: did.label,
      number: did.number,
      normalizedNumber: did.number,
      type: "both",
      isDefault: did.default,
      isActive: true,
      priority: index,
      allowedForInbound: true,
      allowedForOutbound: true,
      providerRef: SCREEN_PROVIDER_REF,
      metadata: {
        source: SCREEN_PROVIDER_REF,
        label: did.label,
        voiceAgentId: did.voiceAgentId || null,
        outboundEndpoint: `trunk_${companyId}`
      }
    };

    let persisted = existing;
    if (existing) {
      await existing.update(payload);
    } else {
      persisted = await SipDid.create(payload);
    }
    const route = await SipDidRoute.findOne({ where: { companyId, didId: persisted.id, routeType: "voice_agent" } });
    if (did.voiceAgentId) {
      const routePayload = { companyId, didId: persisted.id, routeType: "voice_agent", voiceAgentId: did.voiceAgentId, priority: 0, isActive: true };
      route ? await route.update(routePayload) : await SipDidRoute.create(routePayload as any);
    } else if (route) await route.update({ isActive: false });
  }));

  await SipDid.update(
    { isActive: false, isDefault: false },
    {
      where: {
        companyId,
        sipSettingId,
        providerRef: SCREEN_PROVIDER_REF,
        normalizedNumber: { [Op.notIn]: normalizedNumbers }
      }
    }
  );

  return listSipSettingDids(companyId, sipSettingId);
};

export const ensureSipSettingDids = async (setting: SipSetting): Promise<NormalizedSipDid[]> => {
  const dids = await listSipSettingDids(Number(setting.companyId), Number(setting.id));
  if (dids.length) {
    return dids;
  }

  return syncSipSettingDids(setting, setting.metadata || {});
};
