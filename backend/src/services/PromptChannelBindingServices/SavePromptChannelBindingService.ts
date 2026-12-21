import AppError from "../../errors/AppError";
import { Op, Transaction } from "sequelize";
import sequelize from "../../database";
import Company from "../../models/Company";
import Prompt from "../../models/Prompt";
import Whatsapp from "../../models/Whatsapp";
import PromptChannelBinding, {
  PROMPT_CHANNEL_BINDING_CHANNEL_TYPES,
  normalizePromptChannelBindingEvents
} from "../../models/PromptChannelBinding";
import { normalizeAllowedContacts } from "./NormalizeAllowedContacts";

interface SavePromptChannelBindingRequest {
  companyId: number;
  promptId: number;
  channelType?: string | null;
  channelId?: number | string | null;
  whatsappId?: number | string | null;
  isActive?: boolean;
  events?: string[] | null;
  // undefined preserva a lista atual; [] limpa; itens substituem.
  allowedContacts?: string[] | null;
  transaction?: Transaction;
  preserveOtherBindings?: boolean;
}

const SavePromptChannelBindingService = async (request: SavePromptChannelBindingRequest): Promise<PromptChannelBinding | null> => {
  if (!request.transaction) {
    return sequelize.transaction(async transaction => {
      await Company.findByPk(request.companyId, { transaction, lock: transaction.LOCK.UPDATE, attributes: ["id"] });
      return SavePromptChannelBindingService({ ...request, transaction });
    });
  }
  const {
    companyId,
    promptId,
    channelType = "whatsapp",
    channelId,
    whatsappId,
    isActive = true,
    events,
    allowedContacts,
    transaction,
    preserveOtherBindings = false
  } = request;
  const normalizedChannelType = String(channelType || "whatsapp").trim();
  if (!PROMPT_CHANNEL_BINDING_CHANNEL_TYPES.includes(normalizedChannelType)) {
    throw new AppError("Tipo de canal inválido para o agente.", 400);
  }

  const normalizedWhatsappId =
    whatsappId === "" || whatsappId === null || typeof whatsappId === "undefined"
      ? null
      : Number(whatsappId);
  const normalizedChannelId =
    channelId === "" || channelId === null || typeof channelId === "undefined"
      ? null
      : Number(channelId);

  if (normalizedWhatsappId !== null && Number.isNaN(normalizedWhatsappId)) {
    throw new AppError("Conexão WhatsApp inválida.", 400);
  }
  if (normalizedChannelId !== null && Number.isNaN(normalizedChannelId)) {
    throw new AppError("Canal inválido para o agente.", 400);
  }
  if (normalizedChannelId !== null && (!Number.isSafeInteger(normalizedChannelId) || normalizedChannelId < 1)) {
    throw new AppError("Canal inválido para o agente.", 400);
  }

  const prompt = await Prompt.findOne({ where: { id: promptId, companyId }, transaction });
  if (!prompt) {
    throw new AppError("ERR_NO_PROMPT_FOUND", 404);
  }
  if (normalizedWhatsappId !== null) {
    if (!Number.isSafeInteger(normalizedWhatsappId) || normalizedWhatsappId < 1) {
      throw new AppError("Conexão WhatsApp inválida.", 400);
    }
    const connection = await Whatsapp.findOne({
      where: { id: normalizedWhatsappId, companyId },
      attributes: ["id", "channel", "provider", "zernioAccountId"],
      transaction
    });
    if (!connection) throw new AppError("Conexão não encontrada nesta empresa.", 404);
    const connectionChannel = String((connection as any).channel || "").toLowerCase();
    const actualChannelType = connectionChannel === "instagram"
      ? "instagram"
      : connectionChannel === "facebook"
        ? "facebook"
        : connectionChannel === "tiktok"
          ? "tiktok"
          // AstraCalls/WaCalls roda por cima do WhatsApp: o agente grava como
          // "whatsapp" e o fluxo de mensagens do wacalls resolve o vínculo
          // nesse mesmo tipo.
          : connectionChannel === "whatsapp_wacalls"
            ? "whatsapp"
            : connectionChannel === "whatsapp_oficial" || (connectionChannel === "whatsapp" && ((connection as any).provider === "zernio" || Boolean((connection as any).zernioAccountId)))
              ? "whatsapp_official"
              : connectionChannel === "whatsapp" || !connectionChannel
                ? "whatsapp"
                : null;
    if (!actualChannelType || actualChannelType !== normalizedChannelType) {
      throw new AppError("O tipo de canal não corresponde à conexão selecionada.", 400);
    }
  }

  const resourceWhere: any = normalizedWhatsappId !== null
    ? { whatsappId: normalizedWhatsappId, channelId: { [Op.is]: null } }
    : { whatsappId: { [Op.is]: null }, channelId: normalizedChannelId === null ? { [Op.is]: null } : normalizedChannelId };
  const binding = await PromptChannelBinding.findOne({
    where: {
      companyId,
      promptId,
      channelType: normalizedChannelType,
      ...resourceWhere
    }, transaction,
    order: [["updatedAt", "DESC"]]
  });

  if (!normalizedWhatsappId && !normalizedChannelId && !binding) {
    return null;
  }

  const payload: any = {
    companyId,
    promptId,
    channelType: normalizedChannelType,
    whatsappId: normalizedWhatsappId,
    channelId: normalizedChannelId,
    isActive: Boolean((normalizedWhatsappId || normalizedChannelId) && isActive),
    events: normalizePromptChannelBindingEvents(events)
  };
  if (typeof allowedContacts !== "undefined") {
    payload.allowedContacts = normalizeAllowedContacts(allowedContacts);
  }

  try {
    if (!preserveOtherBindings) {
      await PromptChannelBinding.update({ isActive: false }, {
        where: {
          companyId,
          promptId,
          channelType: normalizedChannelType,
          ...(binding ? { id: { [Op.ne]: binding.id } } : {})
        }, transaction
      });
    }
    if (binding) {
      await binding.update(payload, { transaction });
      return binding.reload({ transaction });
    }

    return PromptChannelBinding.create(payload, { transaction });
  } catch (error: any) {
    if (String(error?.message || "").startsWith("ERR_PROMPT_CHANNEL_BINDING_DUPLICATE_ACTIVE_AGENT")) {
      throw new AppError("Já existe um agente ativo nesta conexão.", 400);
    }
    throw error;
  }
};

export default SavePromptChannelBindingService;
