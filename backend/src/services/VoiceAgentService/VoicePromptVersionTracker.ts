// Versionamento do prompt de voz em cima do JSONB config.voiceAgent.
// Servidor é a fonte da verdade: a lista de versões vem SEMPRE do estado salvo
// no banco, nunca do payload do cliente, para dois salvamentos concorrentes
// não perderem histórico um do outro. Sem tabela nova — o padrão criado a
// partir do PromptVersionService mas sem snapshot, porque o único dado que um
// prompt de voz carrega é o próprio texto.
export const VOICE_PROMPT_VERSIONS_LIMIT = 10;

interface VoicePromptVersionEntry {
  version: number;
  content: string;
  changeNote: string | null;
  restoredFromVersionId: number | null;
  createdAt: string;
}

interface TrackingInput {
  currentConfig: any;
  previousConfig: any;
  note?: string | null;
}

interface TrackingResult {
  config: any;
  versionsCreated: number;
}

const sanitizeVersions = (raw: unknown): VoicePromptVersionEntry[] => {
  if (!Array.isArray(raw)) return [];
  const entries = raw.filter(item =>
    item && typeof item === "object" && !Array.isArray(item) &&
    typeof (item as any).content === "string" && (item as any).content.trim()
  ).map((item: any): VoicePromptVersionEntry => ({
    version: Number.isSafeInteger(item.version) && item.version > 0 ? item.version : 1,
    content: item.content,
    changeNote: typeof item.changeNote === "string" ? item.changeNote : null,
    restoredFromVersionId: Number.isSafeInteger(item.restoredFromVersionId) ? item.restoredFromVersionId : null,
    createdAt: typeof item.createdAt === "string" ? item.createdAt : ""
  }));
  return entries.sort((a, b) => b.version - a.version);
};

export const applyVoicePromptVersionTracking = ({ currentConfig, previousConfig, note }: TrackingInput): TrackingResult => {
  const base = currentConfig && typeof currentConfig === "object" && !Array.isArray(currentConfig)
    ? currentConfig : {};
  const voiceAgent = { ...(base.voiceAgent && typeof base.voiceAgent === "object" ? base.voiceAgent : {}) };

  const nextText = String(voiceAgent.prompt || "").trim();
  const previousVoiceAgent = previousConfig && typeof previousConfig === "object" ? previousConfig.voiceAgent : null;
  const previousText = String(previousVoiceAgent?.prompt || "").trim();

  // Marcador de restauração vem do cliente, mas só vale se a versão existir
  // no histórico salvo no servidor.
  const restoreFromVersion = Number(voiceAgent.restoreFromVersion);
  delete voiceAgent.restoreFromVersion;

  const versions = sanitizeVersions(previousVoiceAgent?.versions);
  const highestVersion = versions.length ? versions[0].version : 0;
  const validRestore = Number.isSafeInteger(restoreFromVersion) && restoreFromVersion > 0 &&
    versions.some(entry => entry.version === restoreFromVersion)
    ? restoreFromVersion : null;

  // Sem prompt, não há o que versionar; o marcador de restauração é limpo.
  // A lista de versões é SEMPRE regravada da fonte do servidor: o cliente
  // navega com um espelho desatualizado e, sem isso, um caller que não
  // ecoe versions apagaria o histórico (ou gravaria o próprio).
  if (!nextText) {
    voiceAgent.versions = versions;
    return { config: { ...base, voiceAgent }, versionsCreated: 0 };
  }

  const shouldCreate = Boolean(validRestore) || nextText !== previousText || versions.length === 0;
  if (!shouldCreate) {
    voiceAgent.versions = versions;
    return { config: { ...base, voiceAgent }, versionsCreated: 0 };
  }

  const created: VoicePromptVersionEntry = {
    version: highestVersion + 1,
    content: nextText,
    changeNote: validRestore
      ? `Restaurada a partir da versão ${validRestore}`
      : (typeof note === "string" && note.trim() ? note.trim() : null),
    restoredFromVersionId: validRestore,
    createdAt: new Date().toISOString()
  };

  voiceAgent.versions = [created, ...versions].slice(0, VOICE_PROMPT_VERSIONS_LIMIT);
  return { config: { ...base, voiceAgent }, versionsCreated: 1 };
};

export default applyVoicePromptVersionTracking;
