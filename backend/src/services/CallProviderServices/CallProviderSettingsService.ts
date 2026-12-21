import * as Yup from "yup";
import CallProviderSetting from "../../models/CallProviderSetting";

export type SerializedCallProviderSettings = {
  id: number | null;
  companyId: number;
  defaultProvider: string;
  sipEnabled: boolean;
  whatsmeowVoipEnabled: boolean;
  rejectCallsDefault: boolean;
  callRejectMessagePt: string;
  callRejectMessageEn: string;
  businessHoursEnabled: boolean;
  settings: Record<string, any>;
  createdAt?: Date | null;
  updatedAt?: Date | null;
};

type UpsertCallProviderSettingsRequest = {
  companyId: number;
  defaultProvider?: string;
  sipEnabled?: boolean;
  whatsmeowVoipEnabled?: boolean;
  rejectCallsDefault?: boolean;
  callRejectMessagePt?: string | null;
  callRejectMessageEn?: string | null;
  businessHoursEnabled?: boolean;
  settings?: Record<string, any> | null;
};

const defaultPayload = (companyId: number): SerializedCallProviderSettings => ({
  id: null,
  companyId,
  defaultProvider: "sip",
  sipEnabled: true,
  whatsmeowVoipEnabled: false,
  rejectCallsDefault: false,
  callRejectMessagePt: "",
  callRejectMessageEn: "",
  businessHoursEnabled: false,
  settings: {}
});

const normalizeOptionalString = (value?: string | null): string | null => {
  if (value === undefined || value === null) {
    return null;
  }

  const normalized = String(value).trim();
  return normalized || null;
};


export const serializeCallProviderSettings = (
  record: CallProviderSetting | null,
  companyId: number
): SerializedCallProviderSettings => {
  if (!record) {
    return defaultPayload(companyId);
  }

  return {
    id: record.id,
    companyId,
    defaultProvider: "sip",
    sipEnabled: record.sipEnabled !== false,
    whatsmeowVoipEnabled: record.whatsmeowVoipEnabled === true,
    rejectCallsDefault: Boolean(record.rejectCallsDefault),
    callRejectMessagePt: record.callRejectMessagePt || "",
    callRejectMessageEn: record.callRejectMessageEn || "",
    businessHoursEnabled: Boolean(record.businessHoursEnabled),
    settings: record.settings || {},
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
};

export const getCallProviderSettings = async (
  companyId: number
): Promise<SerializedCallProviderSettings> => {
  const record = await CallProviderSetting.findOne({ where: { companyId } });
  return serializeCallProviderSettings(record, companyId);
};

const schema = Yup.object().shape({
  companyId: Yup.number().required(),
  defaultProvider: Yup.string().oneOf(["sip", "whatsmeow", "wacalls"]).default("sip"),
  sipEnabled: Yup.boolean().default(true),
  whatsmeowVoipEnabled: Yup.boolean().default(false),
  rejectCallsDefault: Yup.boolean().default(false),
  callRejectMessagePt: Yup.string().nullable(),
  callRejectMessageEn: Yup.string().nullable(),
  businessHoursEnabled: Yup.boolean().default(false),
  settings: Yup.object().nullable()
});

export const upsertCallProviderSettings = async (
  params: UpsertCallProviderSettingsRequest
): Promise<SerializedCallProviderSettings> => {
  const payload = await schema.validate(params, { abortEarly: false, stripUnknown: true });

  let record = await CallProviderSetting.findOne({ where: { companyId: payload.companyId } });
  const currentSettings = record?.settings || {};

  const nextPayload: any = {
    companyId: payload.companyId,
    defaultProvider: "sip",
    sipEnabled: payload.sipEnabled !== false,
    whatsmeowVoipEnabled: Boolean(payload.whatsmeowVoipEnabled),
    rejectCallsDefault: Boolean(payload.rejectCallsDefault),
    callRejectMessagePt: normalizeOptionalString(payload.callRejectMessagePt),
    callRejectMessageEn: normalizeOptionalString(payload.callRejectMessageEn),
    businessHoursEnabled: Boolean(payload.businessHoursEnabled),
    settings: {
      ...currentSettings,
      ...(payload.settings || {})
    }
  };

  if (record) {
    if (payload.whatsmeowVoipEnabled === undefined) {
      nextPayload.whatsmeowVoipEnabled = Boolean(record.whatsmeowVoipEnabled);
    }
    await record.update(nextPayload);
  } else {
    record = await CallProviderSetting.create(nextPayload);
  }

  return serializeCallProviderSettings(record, payload.companyId);
};

export const getRawCallProviderSettings = async (
  companyId: number
): Promise<CallProviderSetting | null> => CallProviderSetting.findOne({ where: { companyId } });
