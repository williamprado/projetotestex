import { Op } from "sequelize";
import AiSubagent from "../../models/AiSubagent";
import MediaFile from "../../models/MediaFile";
import UserSchedule from "../../models/UserSchedule";
import AppError from "../../errors/AppError";

export type AiSubagentType = "scheduling" | "media" | "language" | "fact_check" | "custom";
export type AiScope = "agent" | "copilot";

export const AI_SUBAGENT_TYPES: Record<AiSubagentType, { name: string; description: string; scope: AiScope[] }> = {
  scheduling: {
    name: "Agendamento",
    description: "Recebe pedidos de horário, consulta a agenda escolhida, oferece horários livres e registra o compromisso.",
    scope: ["agent", "copilot"]
  },
  media: {
    name: "Mídia e catálogo",
    description: "Quando o cliente pede catálogo, tabela, fotos ou documentos, escolhe e envia os arquivos cadastrados neste subagente.",
    scope: ["agent"]
  },
  language: {
    name: "Idioma",
    description: "Revisa a resposta antes do envio e garante que saia no idioma configurado (ou no idioma do cliente).",
    scope: ["agent", "copilot"]
  },
  fact_check: {
    name: "Anti-alucinação",
    description: "Confere a resposta contra o prompt, o conhecimento e a conversa; corrige afirmações sem base antes do envio.",
    scope: ["agent", "copilot"]
  },
  custom: {
    name: "Personalizado",
    description: "Especialista com instruções próprias, chamado pelo orquestrador quando o assunto for o dele.",
    scope: ["agent", "copilot"]
  }
};

export const SUPPORTED_LANGUAGES: Record<string, string> = {
  "pt-BR": "português do Brasil",
  "en": "inglês",
  "es": "espanhol",
  "fr": "francês",
  "it": "italiano",
  "de": "alemão"
};

export interface AiSubagentInput {
  key?: string;
  type?: string;
  name?: string;
  description?: string | null;
  instructions?: string | null;
  config?: Record<string, any>;
  toolNames?: string[];
  scope?: string[];
  active?: boolean;
  order?: number;
}

const slugify = (value: string): string =>
  String(value || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || `subagente-${Date.now()}`;

const MAX_SUBAGENTS_PER_COMPANY = 100;
const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

const normalizeScope = (value: any, type: AiSubagentType): AiScope[] => {
  const allowed = AI_SUBAGENT_TYPES[type].scope;
  const list = Array.isArray(value) ? value : [];
  const clean = list.filter(item => allowed.includes(item)) as AiScope[];
  return clean.length ? Array.from(new Set(clean)) : allowed;
};

const clampInt = (value: any, min: number, max: number, fallback: number): number => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
};

// Normaliza o config por tipo e valida os ids como da empresa.
const normalizeConfig = async (
  companyId: number,
  type: AiSubagentType,
  raw: Record<string, any> | undefined
): Promise<Record<string, any>> => {
  const config = raw && typeof raw === "object" ? raw : {};

  if (type === "scheduling") {
    const scheduleId = Number(config.scheduleId) || null;
    if (scheduleId) {
      const schedule = await UserSchedule.findOne({ where: { id: scheduleId, companyId }, attributes: ["id"] });
      if (!schedule) throw new AppError("Agenda não encontrada nesta empresa.", 400);
    }
    return {
      scheduleId,
      durationMinutes: clampInt(config.durationMinutes, 10, 480, 60),
      daysAhead: clampInt(config.daysAhead, 1, 60, 14),
      slotStepMinutes: clampInt(config.slotStepMinutes, 10, 240, 30),
      title: String(config.title || "").trim().slice(0, 120) || "",
      askName: config.askName !== false
    };
  }

  if (type === "media") {
    const items = Array.isArray(config.items) ? config.items : [];
    const ids = items.map((item: any) => Number(item?.mediaFileId)).filter((id: number) => Number.isInteger(id) && id > 0);
    const files = ids.length
      ? await MediaFile.findAll({ where: { id: ids, companyId }, attributes: ["id", "originalName", "customName", "mimeType"] })
      : [];
    const byId = new Map(files.map(file => [file.id, file]));
    const cleanItems = items
      .filter((item: any) => byId.has(Number(item?.mediaFileId)))
      .slice(0, 60)
      .map((item: any) => {
        const file = byId.get(Number(item.mediaFileId))!;
        return {
          mediaFileId: file.id,
          title: String(item.title || file.customName || file.originalName || "").trim().slice(0, 120),
          description: String(item.description || "").trim().slice(0, 400),
          keywords: String(item.keywords || "").trim().slice(0, 300)
        };
      });
    return { items: cleanItems, maxFilesPerReply: clampInt(config.maxFilesPerReply, 1, 5, 3) };
  }

  if (type === "language") {
    const target = String(config.targetLanguage || "pt-BR");
    return {
      targetLanguage: hasOwn(SUPPORTED_LANGUAGES, target) ? target : "pt-BR",
      mode: config.mode === "follow_customer" ? "follow_customer" : "fixed"
    };
  }

  if (type === "fact_check") {
    const strictness = ["low", "medium", "high"].includes(String(config.strictness)) ? String(config.strictness) : "medium";
    return { strictness, rewrite: config.rewrite !== false };
  }

  return {};
};

const normalizeType = (value: any): AiSubagentType => {
  const type = String(value || "custom") as AiSubagentType;
  if (!hasOwn(AI_SUBAGENT_TYPES, type)) throw new AppError("Tipo de subagente inválido.", 400);
  return type;
};

const uniqueKey = async (companyId: number, base: string, ignoreId?: number): Promise<string> => {
  let key = base;
  let attempt = 1;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    // eslint-disable-next-line no-await-in-loop
    const existing = await AiSubagent.findOne({
      where: { companyId, key, ...(ignoreId ? { id: { [Op.ne]: ignoreId } } : {}) },
      attributes: ["id"]
    });
    if (!existing) return key;
    attempt += 1;
    key = attempt > 3 ? `${base}-${Date.now().toString(36)}` : `${base}-${attempt}`;
  }
};

const normalizeToolNames = (value: any): string[] =>
  Array.isArray(value)
    ? Array.from(new Set(value.map(item => String(item || "").trim()).filter(item => /^[a-z0-9_]+$/i.test(item)))).slice(0, 40)
    : [];

export const listSubagents = async (companyId: number, scope?: string): Promise<AiSubagent[]> => {
  const rows = await AiSubagent.findAll({ where: { companyId }, order: [["order", "ASC"], ["name", "ASC"]] });
  if (!scope) return rows;
  return rows.filter(row => (row.scope || []).includes(scope));
};

export const createSubagent = async (companyId: number, input: AiSubagentInput): Promise<AiSubagent> => {
  const type = normalizeType(input.type);
  const name = String(input.name || "").trim().slice(0, 120) || AI_SUBAGENT_TYPES[type].name;
  const total = await AiSubagent.count({ where: { companyId } });
  if (total >= MAX_SUBAGENTS_PER_COMPANY) {
    throw new AppError(`Limite de ${MAX_SUBAGENTS_PER_COMPANY} subagentes por empresa atingido.`, 400);
  }
  const key = await uniqueKey(companyId, slugify(input.key || name));
  return AiSubagent.create({
    companyId,
    key,
    type,
    name,
    description: String(input.description || "").trim().slice(0, 500) || null,
    instructions: String(input.instructions || "").trim().slice(0, 6000) || null,
    config: await normalizeConfig(companyId, type, input.config),
    toolNames: normalizeToolNames(input.toolNames),
    scope: normalizeScope(input.scope, type),
    active: input.active !== false,
    order: clampInt(input.order, 0, 999, 0)
  } as any);
};

export const updateSubagent = async (companyId: number, id: number, input: AiSubagentInput): Promise<AiSubagent> => {
  const subagent = await AiSubagent.findOne({ where: { id, companyId } });
  if (!subagent) throw new AppError("Subagente não encontrado.", 404);
  const type = input.type ? normalizeType(input.type) : (subagent.type as AiSubagentType);

  const patch: Record<string, any> = { type };
  if (typeof input.name === "string" && input.name.trim()) patch.name = input.name.trim().slice(0, 120);
  if (input.description !== undefined) patch.description = String(input.description || "").trim().slice(0, 500) || null;
  if (input.instructions !== undefined) patch.instructions = String(input.instructions || "").trim().slice(0, 6000) || null;
  if (input.config !== undefined || input.type) {
    patch.config = await normalizeConfig(companyId, type, input.config ?? subagent.config);
  }
  if (input.toolNames !== undefined) patch.toolNames = normalizeToolNames(input.toolNames);
  if (input.scope !== undefined || input.type) patch.scope = normalizeScope(input.scope ?? subagent.scope, type);
  if (typeof input.active === "boolean") patch.active = input.active;
  if (input.order !== undefined) patch.order = clampInt(input.order, 0, 999, 0);
  if (typeof input.key === "string" && input.key.trim()) patch.key = await uniqueKey(companyId, slugify(input.key), subagent.id);

  await subagent.update(patch);
  return subagent;
};

export const deleteSubagent = async (companyId: number, id: number): Promise<void> => {
  const subagent = await AiSubagent.findOne({ where: { id, companyId } });
  if (!subagent) throw new AppError("Subagente não encontrado.", 404);
  await subagent.destroy();
};

// Subagentes ativos de uma lista de ids, dentro do escopo.
export const loadSubagents = async (
  companyId: number,
  ids: Array<number | string> | null | undefined,
  scope: AiScope
): Promise<AiSubagent[]> => {
  const clean = (Array.isArray(ids) ? ids : []).map(item => Number(item)).filter(item => Number.isInteger(item) && item > 0);
  if (!clean.length) return [];
  const rows = await AiSubagent.findAll({
    where: { companyId, id: clean, active: true },
    order: [["order", "ASC"], ["name", "ASC"]]
  }).catch(() => [] as AiSubagent[]);
  return rows.filter(row => (row.scope || []).includes(scope));
};
