import api from "./api";

export const callProviderOptions = [
  { value: "sip", label: "SIP" },
  { value: "whatsmeow", label: "Wacalls (WhatsApp)" },
  { value: "manual", label: "Manual" },
  { value: "unknown", label: "Desconhecido" },
];

export const callProviderMap = callProviderOptions.reduce((acc, option) => {
  acc[option.value] = option;
  return acc;
}, {});

export const getCallProvider = (record = {}) => {
  const provider = String(record.provider || record.callProvider || "").toLowerCase();

  if (callProviderMap[provider]) {
    return callProviderMap[provider];
  }

  const source = String(record.source || "").toLowerCase();
  if (source === "sip" || source === "webphone") {
    return callProviderMap.sip;
  }
  // Wavoip is legacy-only: historic records remain readable as unknown.
  if (source === "wavoip" || source === "whatsapp") return callProviderMap.unknown;
  if (source === "sequence" || source === "manual") {
    return callProviderMap.manual;
  }

  return callProviderMap.unknown;
};

export const defaultCallProviderSettings = {
  defaultProvider: "sip",
  sipEnabled: true,
  whatsmeowVoipEnabled: false,
  rejectCallsDefault: false,
  callRejectMessagePt: "",
  callRejectMessageEn: "",
  businessHoursEnabled: false,
  settings: {},
};

export const getCallProviderSettings = async () => {
  const { data } = await api.get("/call-providers/settings");
  if (data?.defaultProvider === "wacalls") data.defaultProvider = "whatsmeow";
  return {
    ...defaultCallProviderSettings,
    ...(data || {}),
    };
};

export const updateCallProviderSettings = async (payload) => {
  const normalizedPayload = { ...payload, defaultProvider: payload.defaultProvider === "wacalls" ? "whatsmeow" : payload.defaultProvider };
  const { data } = await api.put("/call-providers/settings", normalizedPayload);
  return {
    ...defaultCallProviderSettings,
    ...(data || {}),
    };
};

export const startProviderCall = async (payload) => {
  const { data } = await api.post("/call-providers/start", payload);
  return data;
};

// --- WaCalls: número de voz próprio da empresa (pareamento self-service) ---
export const pairWaCallsVoice = async (name = "Wacalls voice") => {
  const { data } = await api.post("/call-providers/wacalls/pair", { name });
  return data; // { id, sessionId }
};

export const getWaCallsVoiceStatus = async () => {
  const { data } = await api.get("/call-providers/wacalls/status");
  return data; // sessão legada e a lista multi-canal em connections
};

export const logoutWaCallsVoice = async () => {
  const { data } = await api.post("/call-providers/wacalls/logout");
  return data;
};

export const listWacallsConnections = async () => (await api.get("/call-providers/wacalls/connections")).data;
export const pairWacallsConnection = async id => api.post(`/call-providers/wacalls/connections/${id}/pair`);
export const renameWacallsConnection = async (id, name, voiceAgentId = null) => api.put(`/call-providers/wacalls/connections/${id}`, { name, voiceAgentId });
export const deleteWacallsConnection = async id => api.delete(`/call-providers/wacalls/connections/${id}`);
export const sendWacallsMessage = async (connectionId, kind, payload) =>
  (await api.post(`/call-providers/wacalls/connections/${connectionId}/messages/${kind}`, payload)).data;
export const listWacallsMessages = async (connectionId, params = {}) =>
  (await api.get(`/call-providers/wacalls/connections/${connectionId}/messages`, { params })).data;
