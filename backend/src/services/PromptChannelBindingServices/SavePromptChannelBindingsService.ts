import { Op, Transaction } from "sequelize";
import AppError from "../../errors/AppError";
import sequelize from "../../database";
import Company from "../../models/Company";
import Prompt from "../../models/Prompt";
import PromptChannelBinding, { PROMPT_CHANNEL_BINDING_CHANNEL_TYPES } from "../../models/PromptChannelBinding";
import SavePromptChannelBindingService from "./SavePromptChannelBindingService";

interface SavePromptChannelBindingsRequest {
  companyId: number;
  promptId: number;
  bindings: Array<Record<string, any>>;
  managedChannelTypes: string[];
  transaction?: Transaction;
}

const EDITOR_MANAGED_CHANNEL_TYPES = new Set(["whatsapp", "whatsapp_official", "instagram", "facebook", "tiktok"]);

/** Replaces the selected resources only for channel types explicitly managed by this editor. */
const SavePromptChannelBindingsService = async ({
  companyId, promptId, bindings, managedChannelTypes, transaction: outerTransaction
}: SavePromptChannelBindingsRequest) => {
  if (!Array.isArray(bindings) || bindings.length > 50) throw new AppError("Selecione no máximo 50 canais para o agente.", 400);
  const managed = Array.from(new Set((Array.isArray(managedChannelTypes) ? managedChannelTypes : [])
    .map(type => String(type || "").trim())
    .filter(type => PROMPT_CHANNEL_BINDING_CHANNEL_TYPES.includes(type) && EDITOR_MANAGED_CHANNEL_TYPES.has(type))));
  const requested = bindings.filter(binding => binding && (binding.whatsappId || binding.channelId));
  if (requested.some(binding => !binding.whatsappId || binding.channelId)) {
    throw new AppError("Selecione conexões verificadas da empresa para vincular o agente.", 400);
  }
  const keys = requested.map(binding => `${String(binding.channelType || "whatsapp")}:wa:${Number(binding.whatsappId)}`);
  if (new Set(keys).size !== keys.length) throw new AppError("O mesmo canal foi selecionado mais de uma vez.", 400);

  const saveInTransaction = async (transaction: Transaction) => {
    // Serialize binding changes for the company so concurrent saves cannot both pass
    // the application-level active-agent conflict check for the same destination.
    const company = await Company.findByPk(companyId, { transaction, lock: transaction.LOCK.UPDATE, attributes: ["id"] });
    if (!company) throw new AppError("Empresa não encontrada.", 404);
    const prompt = await Prompt.findOne({ where: { id: promptId, companyId }, transaction, attributes: ["id"] });
    if (!prompt) throw new AppError("Agente não encontrado nesta empresa.", 404);

    const saved: PromptChannelBinding[] = [];
    for (const binding of requested) {
      const item = await SavePromptChannelBindingService({
        ...binding,
        companyId,
        promptId,
        transaction,
        preserveOtherBindings: true
      });
      if (item) saved.push(item);
    }

    if (managed.length) {
      const savedIds = saved.map(item => item.id);
      await PromptChannelBinding.update({ isActive: false }, {
        where: {
          companyId,
          promptId,
          channelType: { [Op.in]: managed },
          // This editor only manages WhatsApp connection IDs. Leave bindings
          // attached to other channel resources (channelId) untouched.
          whatsappId: { [Op.not]: null },
          channelId: { [Op.is]: null },
          ...(savedIds.length ? { id: { [Op.notIn]: savedIds } } : {})
        }, transaction
      });
    }
    return saved;
  };
  return outerTransaction ? saveInTransaction(outerTransaction) : sequelize.transaction(saveInTransaction);
};

export default SavePromptChannelBindingsService;
