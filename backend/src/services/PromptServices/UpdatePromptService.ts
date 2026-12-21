import * as Yup from "yup";
import AppError from "../../errors/AppError";
import Prompt from "../../models/Prompt";
import ShowPromptService from "./ShowPromptService";
import SavePromptToolSettingsService from "../PromptToolSettingService/SavePromptToolSettingsService";
import sequelize from "../../database";
import Queue from "../../models/Queue";
import { policyConfig, validateToolSelection } from "../PromptToolSettingService/ToolPolicy";
import SavePromptChannelBindingsService from "../PromptChannelBindingServices/SavePromptChannelBindingsService";
import SavePromptChannelBindingService from "../PromptChannelBindingServices/SavePromptChannelBindingService";
import { createPromptVersion } from "./PromptVersionService";
import applyVoicePromptVersionTracking from "../VoiceAgentService/VoicePromptVersionTracker";

interface PromptData {
    id?: number;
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
    channelBindings?: Array<Record<string, any>>;
    managedChannelTypes?: string[];
    channelBinding?: any;
    createVersion?: boolean;
    voiceVersionNote?: string | null;
    createdByUserId?: number | null;
    versionNote?: string | null;
}

interface Request {
    promptData: PromptData;
    promptId: string | number;
    companyId: string | number;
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

const UpdatePromptService = async ({
    promptId,
    promptData,
    companyId
}: Request): Promise<Prompt | undefined> => {
    return sequelize.transaction(async transaction => {
        const promptTable = await Prompt.findOne({ where: { id: promptId, companyId }, transaction, lock: transaction.LOCK.UPDATE });
        if (!promptTable) throw new AppError("ERR_NO_PROMPT_FOUND", 404);

        const promptSchema = Yup.object().shape({
            name: Yup.string().required("ERR_PROMPT_NAME_INVALID"),
            prompt: Yup.string().required("ERR_PROMPT_PROMPT_INVALID"),
            queueId: Yup.number().nullable(),
            maxMessages: Yup.number().required("ERR_PROMPT_MAX_MESSAGES_INVALID"),
            provider: Yup.string().oneOf(["openai", "gemini", "openrouter", "groq", "qwen"]).required("ERR_PROMPT_PROVIDER_INVALID"),
            model: Yup.string().required("ERR_PROMPT_MODEL_INVALID"),
            aiUsageMode: Yup.string().oneOf(["company_default", "system", "own"]).required("ERR_PROMPT_USAGE_MODE_INVALID")
        });

        const {
            name,
            apiKey,
            prompt,
            maxTokens,
            temperature,
            promptTokens,
            completionTokens,
            totalTokens,
            queueId,
            maxMessages,
            voice,
            voiceKey,
            voiceRegion,
            provider,
            model,
            aiUsageMode,
            templateKey,
            description,
            toolsEnabled,
            knowledgeBase,
            knowledgeSourceMode,
            config,
            channelBinding
        } = promptData;
        const normalizedProvider = provider || promptTable.provider || "openai";
        const normalizedModel = model || promptTable.model || "gpt-4o-mini";
        const normalizedMaxMessages = maxMessages || promptTable.maxMessages || 10;
        let normalizedKnowledgeSourceMode = promptTable.knowledgeSourceMode || "private";
        if (knowledgeSourceMode === "company" || knowledgeSourceMode === "private") {
            normalizedKnowledgeSourceMode = knowledgeSourceMode;
        }

        try {
            await promptSchema.validate({
                name,
                prompt,
                maxTokens,
                temperature,
                promptTokens,
                completionTokens,
                totalTokens,
                queueId: queueId || null,
                maxMessages: normalizedMaxMessages,
                provider: normalizedProvider,
                model: normalizedModel,
                aiUsageMode: aiUsageMode || promptTable.aiUsageMode || "system"
            });
        } catch (err) {
            throw traduzirValidacao(err);
        }

        const safeConfig = policyConfig(config, promptTable.config);
        // O histórico do prompt de voz vive no config (voiceAgent.versions) e é
        // recalculado no servidor: o texto novo vem do payload, mas a lista de
        // versões vem do estado salvo, para salvamentos concorrentes não
        // sobrescreverem o histórico um do outro.
        const trackedVoiceConfig = applyVoicePromptVersionTracking({
            currentConfig: safeConfig,
            previousConfig: promptTable.config,
            note: promptData.voiceVersionNote ?? null
        });
        if (queueId && !await Queue.findOne({ where: { id: queueId, companyId }, transaction, attributes: ["id"] }))
            throw new AppError("Fila não encontrada nesta empresa.", 404);
        if (toolsEnabled !== undefined) validateToolSelection(toolsEnabled);
        await promptTable.update({
            name,
            apiKey: apiKey || promptTable.apiKey || "",
            prompt,
            maxTokens,
            temperature,
            promptTokens,
            completionTokens,
            totalTokens,
            queueId: queueId || null,
            maxMessages: normalizedMaxMessages,
            voice,
            voiceKey: voiceKey || promptTable.voiceKey,
            voiceRegion,
            provider: normalizedProvider,
            model: normalizedModel,
            aiUsageMode: aiUsageMode || promptTable.aiUsageMode || "system",
            templateKey,
            description,
            knowledgeBase: knowledgeBase || [],
            knowledgeSourceMode: normalizedKnowledgeSourceMode,
            // A configuracao de conversa do agente (dividir respostas, simular
            // digitando, entender audio, aviso de transbordo, site) tinha coluna,
            // tinha tela e nao era gravada em lugar nenhum: o gestor marcava tudo,
            // salvava, reabria e encontrava tudo desmarcado. Ausente no payload
            // preserva o que ja estava, para um salvamento parcial nao apagar
            // ajuste que ninguem mexeu.
            // config: accesso via safeConfig acima; versões do prompt de voz
            // são sobrescritas apenas pelo tracker (fonte: banco).
            config: trackedVoiceConfig.config
        } as any, { transaction });

        await SavePromptToolSettingsService({
            companyId: Number(companyId),
            promptId: Number(promptId),
            toolsEnabled,
            transaction
        });
        if (Array.isArray(promptData.channelBindings)) {
            await SavePromptChannelBindingsService({
                companyId: Number(companyId),
                promptId: Number(promptId),
                bindings: promptData.channelBindings,
                managedChannelTypes: promptData.managedChannelTypes || [],
                transaction
            });
        } else if (Object.prototype.hasOwnProperty.call(promptData, "channelBinding")) {
            await SavePromptChannelBindingService({
                ...(channelBinding || {}),
                companyId: Number(companyId),
                promptId: Number(promptId),
                transaction
            });
        }
        if (promptData.createVersion) {
            await createPromptVersion({
                companyId: Number(companyId),
                promptId: Number(promptId),
                content: prompt,
                changeNote: promptData.versionNote || null,
                createdByUserId: promptData.createdByUserId || null,
                transaction
            });
        }
        return promptTable;
    }).then(() => ShowPromptService({ promptId, companyId }));
};

export default UpdatePromptService;
