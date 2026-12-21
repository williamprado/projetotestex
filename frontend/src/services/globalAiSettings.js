import api from "./api";

export const getGlobalAiSettings = async () => {
  const { data } = await api.get("/admin/ai-settings");
  return data;
};

export const updateGlobalAiSettings = async payload => {
  const { data } = await api.put("/admin/ai-settings", payload);
  return data;
};

export const syncGlobalAiModels = async (provider, apiKey) => {
  const { data } = await api.post(`/admin/ai-settings/${provider}/sync-models`, { apiKey });
  return data;
};

// Remove definitivamente a chave do provedor (e o catálogo de modelos
// sincronizado) da base — retorna as configurações atualizadas.
export const deleteGlobalAiProviderKey = async provider => {
  const { data } = await api.delete(`/admin/ai-settings/${provider}/key`);
  return data;
};

// ── Várias chaves nomeadas por provedor (tela APIs) ─────────────────────────
export const createGlobalAiProviderKey = async (provider, payload) => {
  const { data } = await api.post(`/admin/ai-settings/${provider}/keys`, payload);
  return data; // { key, syncError, settings }
};

export const updateGlobalAiProviderKey = async (id, payload) => {
  const { data } = await api.put(`/admin/ai-settings/keys/${id}`, payload);
  return data; // { key, settings }
};

export const deleteGlobalAiProviderKeyById = async id => {
  const { data } = await api.delete(`/admin/ai-settings/keys/${id}`);
  return data; // { settings }
};

export const syncGlobalAiProviderKeyModels = async id => {
  const { data } = await api.post(`/admin/ai-settings/keys/${id}/sync-models`);
  return data; // { key, settings }
};

// Chat de teste com arquivo (PDF, imagem ou áudio). `formData` com file,
// provider, model, keyId, message e history (JSON).
export const testGlobalAiProviderMedia = async formData => {
  const { data } = await api.post("/admin/ai-settings/test-media", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 180000
  });
  return data;
};

export const testGlobalAiSpeech = async text => api.post(
  "/admin/ai-settings/test-speech",
  { text },
  { responseType: "blob", timeout: 120000 }
);
