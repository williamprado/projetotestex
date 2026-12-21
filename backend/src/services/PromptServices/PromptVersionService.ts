import { Transaction } from "sequelize";
import AppError from "../../errors/AppError";
import PromptVersion from "../../models/PromptVersion";
import Prompt from "../../models/Prompt";
import PromptToolSetting from "../../models/PromptToolSetting";
import PromptChannelBinding from "../../models/PromptChannelBinding";
import Queue from "../../models/Queue";
import sequelize from "../../database";
import SavePromptToolSettingsService from "../PromptToolSettingService/SavePromptToolSettingsService";
import SavePromptChannelBindingsService from "../PromptChannelBindingServices/SavePromptChannelBindingsService";
import {
  restoreAvailableKnowledgeReferences,
  sanitizePromptVersionSnapshot,
  SNAPSHOT_SCHEMA_VERSION,
  SAFE_PROMPT_FIELDS,
  MANAGED_BINDING_TYPES
} from "./PromptVersionSnapshot";

const canonicalize = (value: any): any => {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== "object") return value;
  return Object.keys(value).sort().reduce((result: any, key) => {
    result[key] = canonicalize(value[key]);
    return result;
  }, {});
};
const stableJson = (value: any): string => JSON.stringify(canonicalize(value));

async function snapshotCurrent(prompt: Prompt, companyId: number, promptId: number, transaction: Transaction): Promise<any> {
  const [tools, bindings] = await Promise.all([
    PromptToolSetting.findAll({ where: { companyId, promptId }, transaction }),
    PromptChannelBinding.findAll({ where: { companyId, promptId }, transaction })
  ]);
  const knowledgeReferences = (Array.isArray(prompt.knowledgeBase) ? prompt.knowledgeBase : []).map((entry: any) => ({
    id: entry?.id,
    sourceId: entry?.sourceId,
    type: entry?.type || entry?.sourceType,
    title: entry?.title,
    name: entry?.name,
    filename: entry?.filename,
    url: entry?.url
  }));
  return sanitizePromptVersionSnapshot({
    prompt,
    toolsEnabled: tools.filter(item => item.enabled).map(item => item.toolName),
    knowledgeReferences,
    // This writer can safely restore only connections represented by Whatsapp IDs.
    // Channel-ID bindings require a future resource-specific validated adapter.
    // These are the channel types owned by this editor, including currently
    // unselected types. A restore can therefore safely clear later selections
    // while leaving voice, support and other channel-ID bindings untouched.
    managedChannelTypes: MANAGED_BINDING_TYPES,
    bindings: bindings.map(item => ({
      channelType: item.channelType, whatsappId: item.whatsappId,
      isActive: item.isActive, events: item.events
    }))
  });
}

export const listPromptVersions = async (
  companyId: number,
  promptId: number,
  limit?: number,
  transaction?: Transaction
): Promise<PromptVersion[]> => PromptVersion.findAll({
  where: { companyId, promptId }, order: [["version", "DESC"]], limit: limit ?? 30,
  ...(transaction ? { transaction } : {}),
  attributes: ["id", "version", "content", "changeNote", "restoredFromVersionId", "createdAt", "snapshot"]
});

export const createPromptVersion = async (params: {
  companyId: number;
  promptId: number;
  content: string;
  changeNote?: string | null;
  createdByUserId?: number | null;
  restoredFromVersionId?: number | null;
  transaction?: Transaction;
}): Promise<PromptVersion | null> => {
  const content = String(params.content || "").trim();
  if (!content) return null;
  const create = async (transaction: Transaction) => {
    const prompt = await Prompt.findOne({
      where: { id: params.promptId, companyId: params.companyId }, transaction,
      lock: transaction.LOCK.UPDATE
    });
    if (!prompt) throw new AppError("Agente não encontrado nesta empresa.", 404);
    const snapshot = await snapshotCurrent(prompt, params.companyId, params.promptId, transaction);
    const latest = await PromptVersion.findOne({
      where: { companyId: params.companyId, promptId: params.promptId },
      order: [["version", "DESC"]], transaction, lock: transaction.LOCK.UPDATE
    });
    // Backfill a snapshot even if the text did not change; never pretend that an old text-only row is complete.
    if (latest && latest.content === content && latest.snapshot && stableJson(latest.snapshot) === stableJson(snapshot) && !params.restoredFromVersionId) return null;
    return PromptVersion.create({
      companyId: params.companyId, promptId: params.promptId,
      version: (latest?.version || 0) + 1, content, snapshot,
      changeNote: params.changeNote || null,
      restoredFromVersionId: params.restoredFromVersionId || null,
      createdByUserId: params.createdByUserId || null
    } as any, { transaction });
  };
  return params.transaction ? create(params.transaction) : sequelize.transaction(create);
};

export const restorePromptVersion = async (params: {
  companyId: number;
  promptId: number;
  versionId: number;
  userId?: number | null;
  transaction?: Transaction;
}): Promise<{ prompt: Prompt; version: PromptVersion; knowledgeRestore: ReturnType<typeof restoreAvailableKnowledgeReferences> }> => {
  const restore = async (transaction: Transaction) => {
    const prompt = await Prompt.findOne({ where: { id: params.promptId, companyId: params.companyId }, transaction, lock: transaction.LOCK.UPDATE });
    if (!prompt) throw new AppError("Agente não encontrado.", 404);
    const version = await PromptVersion.findOne({ where: {
      id: params.versionId, companyId: params.companyId, promptId: params.promptId
    }, transaction, lock: transaction.LOCK.UPDATE });
    if (!version) throw new AppError("Versão não encontrada.", 404);

    const { snapshot } = version;
    let knowledgeRestore: ReturnType<typeof restoreAvailableKnowledgeReferences> = null;
    const updates: any = { prompt: version.content };
    const validSnapshot = snapshot?.schemaVersion === SNAPSHOT_SCHEMA_VERSION && snapshot.prompt && typeof snapshot.prompt === "object";
    if (validSnapshot) {
      SAFE_PROMPT_FIELDS.forEach(field => {
        if (field === "queueId" || field === "knowledgeSourceMode") return;
        if (Object.prototype.hasOwnProperty.call(snapshot.prompt, field)) updates[field] = snapshot.prompt[field];
      });
      // Current knowledge documents and binary payloads are intentionally retained; snapshots only preserve references.
      if (snapshot.prompt.knowledgeSourceMode === "private" || snapshot.prompt.knowledgeSourceMode === "company") {
        updates.knowledgeSourceMode = snapshot.prompt.knowledgeSourceMode;
      }
      if (snapshot.prompt.knowledgeSourceMode === "private") {
        knowledgeRestore = restoreAvailableKnowledgeReferences(snapshot, prompt.knowledgeBase || []);
        if (knowledgeRestore) updates.knowledgeBase = knowledgeRestore.knowledgeBase;
      }
      if (snapshot.prompt.queueId !== null && typeof snapshot.prompt.queueId !== "undefined") {
        const queue = await Queue.findOne({ where: { id: snapshot.prompt.queueId, companyId: params.companyId }, transaction });
        if (!queue) throw new AppError("A fila salva nessa versão não existe mais nesta empresa.", 400);
        updates.queueId = queue.id;
      } else if (snapshot.prompt.queueId === null) updates.queueId = null;
      if (Array.isArray(snapshot.toolsEnabled)) {
        const requestedMode = snapshot.prompt.config?.toolPermissionMode;
        const permissionMode = requestedMode === "inherit" ? "inherit" : "explicit";
        await SavePromptToolSettingsService({ companyId: params.companyId, promptId: prompt.id, toolsEnabled: snapshot.toolsEnabled, permissionMode, transaction });
      }
      const managed = Array.isArray(snapshot.managedChannelTypes)
        ? snapshot.managedChannelTypes.filter((type: string) => MANAGED_BINDING_TYPES.includes(type)) : [];
      if (managed.length && Array.isArray(snapshot.bindings)) {
        const bindings = snapshot.bindings.filter((binding: any) => managed.includes(binding.channelType) && binding.whatsappId).map((binding: any) => ({
          channelType: binding.channelType, whatsappId: binding.whatsappId,
          isActive: Boolean(binding.isActive), events: binding.events
        }));
        await SavePromptChannelBindingsService({
          companyId: params.companyId, promptId: prompt.id,
          bindings, managedChannelTypes: managed, transaction
        });
      }
    }
    await prompt.update(updates, { transaction });
    const newVersion = await createPromptVersion({
      companyId: params.companyId, promptId: params.promptId, content: version.content,
      changeNote: `Restaurada a partir da versão ${version.version}${validSnapshot ? " (configuração validada)" : " (texto legado)"}`,
      createdByUserId: params.userId || null, restoredFromVersionId: version.id, transaction
    });
    return { prompt, version: newVersion || version, knowledgeRestore };
  };
  return params.transaction ? restore(params.transaction) : sequelize.transaction(restore);
};
