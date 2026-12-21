import AppError from "../../errors/AppError";
import Prompt from "../../models/Prompt";
import PromptToolSetting from "../../models/PromptToolSetting";
import ShowPromptService from "./ShowPromptService";
import SavePromptToolSettingsService from "../PromptToolSettingService/SavePromptToolSettingsService";
import sequelize from "../../database";

interface DuplicatePromptRequest {
  promptId: string | number;
  companyId: string | number;
}

const DuplicatePromptService = async ({
  promptId,
  companyId
}: DuplicatePromptRequest): Promise<Prompt> => {
  const id = await sequelize.transaction(async transaction => {
    const source = await Prompt.findOne({
      where: { id: promptId, companyId }, transaction, lock: transaction.LOCK.UPDATE
    });

    if (!source) {
      throw new AppError("ERR_NO_PROMPT_FOUND", 404);
    }

    const clone = await Prompt.create({
      name: `Cópia de ${source.name}`.slice(0, 255),
      prompt: source.prompt,
      apiKey: source.apiKey || "",
      maxMessages: source.maxMessages,
      maxTokens: source.maxTokens,
      temperature: source.temperature,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      voice: source.voice,
      voiceKey: source.voiceKey,
      voiceRegion: source.voiceRegion,
      provider: source.provider,
      model: source.model,
      aiUsageMode: source.aiUsageMode,
      templateKey: source.templateKey,
      description: source.description,
      queueId: source.queueId,
      companyId: Number(companyId),
      knowledgeBase: source.knowledgeBase || [],
      knowledgeSourceMode: source.knowledgeSourceMode || "private",
      // A configuração de conversa vai junto: duplicar um agente para ajustar o
      // prompt e receber a cópia com tudo desligado é o contrário do esperado.
      config: source.config || {}
    }, { transaction });

    const tools = await PromptToolSetting.findAll({
      where: {
        companyId,
        promptId: source.id,
        enabled: true
      }, transaction
    });

    await SavePromptToolSettingsService({
      companyId: Number(companyId),
      promptId: clone.id,
      toolsEnabled: tools.map(tool => tool.toolName),
      transaction
    });
    return clone.id;
  });
  return ShowPromptService({ promptId: id, companyId });
};

export default DuplicatePromptService;
