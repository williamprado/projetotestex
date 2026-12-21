import Prompt from "../../models/Prompt";
import PromptChannelBinding, {
  normalizePromptChannelBindingEvents,
  PromptChannelType
} from "../../models/PromptChannelBinding";
import logger from "../../utils/logger";
import { isContactAllowedForBinding, ContactIdentity } from "./IsContactAllowedForBinding";

interface ResolvePromptChannelBindingRequest {
  companyId: number;
  channelType: PromptChannelType;
  whatsappId?: number | null;
  channelId?: number | null;
  event?: string;
  legacyPromptId?: number | null;
  // Quem está falando. Filtros preenchidos exigem identidade verificável.
  contact?: ContactIdentity | null;
}

export interface PromptChannelBindingDecision {
  prompt: Prompt | null;
  blocked: boolean;
}

// Legacy connection prompts apply only when no active binding denied access.
export const selectPromptForChannel = (decision: PromptChannelBindingDecision, legacyPrompt: Prompt | null | undefined, companyId: number): Prompt | null => {
  if (decision.blocked) return null;
  const selected = decision.prompt || legacyPrompt;
  return selected && Number(selected.companyId) === Number(companyId) ? selected : null;
};

// Apply an agent's own channel policy when that same agent is invoked by a
// queue or flow. Independent inline agents and other prompts remain separate.
export const isPromptAllowedForChannel = async ({
  companyId, channelType, whatsappId, promptId, contact, event = "message_received"
}: ResolvePromptChannelBindingRequest & { promptId: number }): Promise<boolean> => {
  if (!Number.isSafeInteger(companyId) || companyId < 1 || !Number.isSafeInteger(promptId) || promptId < 1 || !Number.isSafeInteger(whatsappId) || Number(whatsappId) < 1) return false;
  const binding = await PromptChannelBinding.findOne({
    where: { companyId, promptId, channelType, whatsappId },
    order: [["updatedAt", "DESC"], ["id", "DESC"]]
  });
  if (!binding) return true;
  if (!normalizePromptChannelBindingEvents(binding.events).includes(event)) return false;
  return binding.isActive === true && isContactAllowedForBinding(binding.allowedContacts, contact);
};

export const resolvePromptChannelBindingDecision = async ({
  companyId,
  channelType,
  whatsappId,
  channelId,
  event = "message_received",
  contact,
  legacyPromptId
}: ResolvePromptChannelBindingRequest): Promise<PromptChannelBindingDecision> => {
  const where: any = {
    companyId,
    channelType,
    isActive: true
  };

  if (typeof whatsappId !== "undefined" && whatsappId !== null) {
    where.whatsappId = whatsappId;
  } else if (typeof channelId !== "undefined" && channelId !== null) {
    where.channelId = channelId;
  }

  const bindings = await PromptChannelBinding.findAll({
    where,
    include: [
      {
        model: Prompt,
        required: false
      }
    ],
    order: [
      ["updatedAt", "DESC"],
      ["id", "DESC"]
    ]
  });

  const validBindings = bindings.filter(binding => {
    const events = normalizePromptChannelBindingEvents(binding.events);
    const prompt = binding.prompt;

    return (
      events.includes(event) &&
      prompt &&
      Number(prompt.companyId) === Number(companyId)
    );
  });

  if (validBindings.length > 1) {
    logger.warn(
      `[PromptChannelBinding] Mais de um agente ativo encontrado para companyId=${companyId}, channelType=${channelType}, whatsappId=${whatsappId}, channelId=${channelId}, event=${event}. Usando o mais recente.`
    );
  }

  const binding = validBindings[0];
  if (!binding) {
    // A configured binding with an absent or foreign prompt is not permission
    // to bypass its policy through an older connection prompt.
    const configuredForEvent = bindings.some(item => normalizePromptChannelBindingEvents(item.events).includes(event));
    if (configuredForEvent) return { prompt: null, blocked: true };
    if (legacyPromptId && whatsappId) {
      const allowed = await isPromptAllowedForChannel({ companyId, channelType, whatsappId, promptId: Number(legacyPromptId), contact, event });
      if (!allowed) return { prompt: null, blocked: true };
    }
    return { prompt: null, blocked: false };
  }

  if (!isContactAllowedForBinding(binding.allowedContacts, contact)) {
    // Só o fim do identificador no log: o suporte confere contra a lista sem
    // despejar telefone inteiro no arquivo.
    logger.info(
      `[PromptChannelBinding] contato fora do filtro do agente promptId=${binding.promptId} ` +
        `channelType=${channelType} whatsappId=${whatsappId ?? "-"} ` +
        `contato=...${String(contact?.number || contact?.username || "").slice(-4)} ` +
        `autorizados=${(binding.allowedContacts || []).length}`
    );
    return { prompt: null, blocked: true };
  }

  return { prompt: binding.prompt || null, blocked: false };
};

const ResolvePromptChannelBindingService = async (request: ResolvePromptChannelBindingRequest): Promise<Prompt | null> =>
  (await resolvePromptChannelBindingDecision(request)).prompt;

export default ResolvePromptChannelBindingService;
