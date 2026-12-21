import * as Yup from "yup";
import AppError from "../../errors/AppError";
import Prompt from "../../models/Prompt";
import ShowPromptService from "./ShowPromptService";
import SavePromptToolSettingsService from "../PromptToolSettingService/SavePromptToolSettingsService";
import sequelize from "../../database";
import Queue from "../../models/Queue";
import { policyConfig, validateToolSelection } from "../PromptToolSettingService/ToolPolicy";
import SavePromptChannelBindingsService from "../PromptChannelBindingServices/SavePromptChannelBindingsService";
import { createPromptVersion } from "./PromptVersionService";
import SavePromptChannelBindingService from "../PromptChannelBindingServices/SavePromptChannelBindingService";

interface PromptData {
    name: string;
    apiKey?: string;
    prompt: string;
    maxTokens?: number;
    temperature?: number;
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    queueId?: number;
    maxMessages?: number;
    companyId: string | number;
    voice?: string;
    voiceKey?: string;
    voiceRegion?: string;
    provider?: string;
    model?: string;
    aiUsageMode?: string;
    templateKey?: string;
    description?: string;
    toolsEnabled?: string[];
    knowledgeBase?: any[];
    knowledgeSourceMode?: "private" | "company";
    config?: any;
    channelBinding?: any;
    channelBindings?: Array<Record<string, any>>;
    managedChannelTypes?: string[];
    createdByUserId?: number | null;
    versionNote?: string | null;
    createInitialVersion?: boolean;
}


// O Yup devolve o erro como objeto, e ele chegava inteiro na tela: o gestor
// via o prompt de duas mil palavras dentro de um JSON vermelho e nenhuma
// frase dizendo qual campo faltou.
const MENSAGENS_DE_VALIDACAO: Record<string, string> = {
    ERR_PROMPT_NAME_INVALID: "Dê um nome ao agente antes de salvar.",
    ERR_PROMPT_INTELLIGENCE_INVALID: "O prompt do agente está vazio.",
    ERR_PROMPT_PROMPT_INVALID: "O prompt do agente está vazio.",
    ERR_PROMPT_MAX_MESSAGES_INVALID: "Informe quantas mensagens de histórico o agente considera.",
    ERR_PROMPT_PROVIDER_INVALID: "Escolha um provedor de IA válido.",
    ERR_PROMPT_MODEL_INVALID: "Escolha o modelo de IA.",
    ERR_PROMPT_USAGE_MODE_INVALID: "Escolha como o agente usa os créditos de IA.",
    ERR_PROMPT_companyId_INVALID: "Empresa não identificada."
};

const traduzirValidacao = (err: any): AppError => {
    const codigos: string[] = Array.isArray(err?.errors) && err.errors.length
        ? err.errors
        : [String(err?.message || "")];
    const mensagens = codigos.map(codigo => MENSAGENS_DE_VALIDACAO[codigo] || codigo);
    return new AppError(mensagens.join(" "), 400);
};

const CreatePromptService = async (promptData: PromptData): Promise<Prompt> => {
    const {
        name,
        apiKey,
        prompt,
        queueId,
        maxMessages,
        companyId,
        toolsEnabled,
        knowledgeBase,
        knowledgeSourceMode,
        config,
        provider,
        model,
        aiUsageMode,
        templateKey,
        description,
        channelBinding
    } = promptData;
    const normalizedProvider = provider || "openai";
    const normalizedModel = model || "gpt-4o-mini";
    const normalizedMaxMessages = maxMessages || 10;

    const promptSchema = Yup.object().shape({
        name: Yup.string().required("ERR_PROMPT_NAME_INVALID"),
        prompt: Yup.string().required("ERR_PROMPT_INTELLIGENCE_INVALID"),
        queueId: Yup.number().nullable(),
        maxMessages: Yup.number().required("ERR_PROMPT_MAX_MESSAGES_INVALID"),
        companyId: Yup.number().required("ERR_PROMPT_companyId_INVALID"),
        provider: Yup.string().oneOf(["openai", "gemini", "openrouter", "groq", "qwen"]).required("ERR_PROMPT_PROVIDER_INVALID"),
        model: Yup.string().required("ERR_PROMPT_MODEL_INVALID"),
        aiUsageMode: Yup.string().oneOf(["company_default", "system", "own"]).required("ERR_PROMPT_USAGE_MODE_INVALID")
    });

    try {
        await promptSchema.validate({
            name,
            prompt,
            queueId: queueId || null,
            maxMessages: normalizedMaxMessages,
            companyId,
            provider: normalizedProvider,
            model: normalizedModel,
            aiUsageMode: aiUsageMode || "system"
        });
    } catch (err) {
        throw traduzirValidacao(err);
    }

    const safeConfig = policyConfig(config, {}, true);
    if (toolsEnabled !== undefined) validateToolSelection(toolsEnabled);
    const promptId = await sequelize.transaction(async transaction => {
        if (queueId && !await Queue.findOne({ where: { id: queueId, companyId }, transaction, attributes: ["id"] }))
            throw new AppError("Fila não encontrada nesta empresa.", 404);
        const promptTable = await Prompt.create({
            name,
            prompt,
            maxTokens: promptData.maxTokens,
            temperature: promptData.temperature,
            promptTokens: promptData.promptTokens,
            completionTokens: promptData.completionTokens,
            totalTokens: promptData.totalTokens,
            maxMessages: normalizedMaxMessages,
            companyId: Number(companyId),
            voice: promptData.voice,
            voiceKey: promptData.voiceKey,
            voiceRegion: promptData.voiceRegion,
            apiKey: apiKey || "",
            queueId: queueId || null,
            provider: normalizedProvider,
            model: normalizedModel,
            aiUsageMode: aiUsageMode || "system",
            templateKey,
            description,
            knowledgeBase: knowledgeBase || [],
            knowledgeSourceMode: knowledgeSourceMode === "company" ? "company" : "private",
            config: safeConfig
        } as any, { transaction });

        await SavePromptToolSettingsService({
            companyId: Number(companyId),
            promptId: promptTable.id,
            toolsEnabled,
            transaction
        });
        if (Array.isArray(promptData.channelBindings)) {
            await SavePromptChannelBindingsService({
                companyId: Number(companyId),
                promptId: promptTable.id,
                bindings: promptData.channelBindings,
                managedChannelTypes: promptData.managedChannelTypes || [],
                transaction
            });
        } else if (channelBinding?.whatsappId) {
            await SavePromptChannelBindingService({
                ...channelBinding,
                companyId: Number(companyId),
                promptId: promptTable.id,
                transaction
            });
        }
        if (promptData.createInitialVersion) {
            await createPromptVersion({
                companyId: Number(companyId),
                promptId: promptTable.id,
                content: prompt,
                changeNote: promptData.versionNote || "Criação do agente",
                createdByUserId: promptData.createdByUserId || null,
                transaction
            });
        }
        return promptTable.id;
    });
    return ShowPromptService({ promptId, companyId });
};

export default CreatePromptService;
