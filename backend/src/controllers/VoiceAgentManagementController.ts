import crypto from "crypto";
import { Request, Response } from "express";
import { Op } from "sequelize";
import * as Yup from "yup";
import AppError from "../errors/AppError";
import Prompt from "../models/Prompt";
import PromptToolSetting from "../models/PromptToolSetting";
import SipDidRoute from "../models/SipDidRoute";
import Campaign from "../models/Campaign";
import { AI_TOOL_CATALOG } from "../services/IntegrationsServices/AiToolCatalog";
import CreatePromptService from "../services/PromptServices/CreatePromptService";
import DeletePromptService from "../services/PromptServices/DeletePromptService";
import DuplicatePromptService from "../services/PromptServices/DuplicatePromptService";
import ShowPromptService from "../services/PromptServices/ShowPromptService";
import UpdatePromptService from "../services/PromptServices/UpdatePromptService";
import SavePromptToolSettingsService from "../services/PromptToolSettingService/SavePromptToolSettingsService";
import SipCallLog from "../models/SipCallLog";
import { clearVoiceMemory, executeVoiceTurn } from "../services/VoiceAgentService/InternalVoiceAgentService";
import ValidateVoiceAgentService from "../services/CallCenterServices/ValidateVoiceAgentService";
import { prepareVoiceRuntime, voiceExecutionError } from "../services/VoiceAgentService/VoiceContextService";
import { isVoiceCapableAgent } from "../services/VoiceAgentService/FindVoiceAgentService";

const VOICE_LLM_PROVIDERS = ["openai", "gemini", "openrouter", "groq", "claude", "nvidia", "qwen"];
const VOICE_AI_USAGE_MODES = ["company_default", "system", "own"];

const normalizeVoiceAiSettings = (config: Record<string, any> = {}) => {
  const aiUsageMode = config.aiUsageMode;
  const provider = config.provider;
  const model = typeof config.model === "string" ? config.model.trim() : config.model;
  if (aiUsageMode !== undefined && !VOICE_AI_USAGE_MODES.includes(aiUsageMode))
    throw new AppError("Escolha como o agente de voz deve usar a IA.", 400);
  if (provider !== undefined && !VOICE_LLM_PROVIDERS.includes(provider))
    throw new AppError("Provedor de IA inválido para o agente de voz.", 400);
  if (model !== undefined && (typeof model !== "string" || model.length > 160))
    throw new AppError("Modelo de IA inválido para o agente de voz.", 400);
  if (aiUsageMode === "own" && (!provider || !model))
    throw new AppError("Selecione o provedor e o modelo para usar a chave da empresa.", 400);
  return Object.fromEntries(Object.entries({ aiUsageMode, provider, model }).filter(([, value]) => value !== undefined));
};

const redactVoiceConfig = (config: Record<string, any> = {}) => {
  const sanitize = (value: any): any => {
    if (Array.isArray(value)) return value.map(sanitize);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value)
      .filter(([key]) => !/(api.?key|secret|credential|voice.?key|token)/i.test(key))
      .map(([key, entry]) => [key, sanitize(entry)]));
  };
  return sanitize(config);
};

const voiceTestCallId = (companyId: number, agentId: number, sessionId: string): string =>
  crypto.createHash("sha256").update(`${companyId}:${agentId}:voice-agent-test:${sessionId}`).digest("hex");

const agentSchema = Yup.object({
  name: Yup.string().trim().min(2).max(255).required(),
  description: Yup.string().max(4000).nullable(),
  prompt: Yup.string().trim().max(50000).when("sourcePromptId", {
    is: (value: unknown) => !value,
    then: schema => schema.min(1).required(),
    otherwise: schema => schema.nullable()
  }),
  sourcePromptId: Yup.number().transform((value, originalValue) => originalValue === "" ? null : value).integer().positive().nullable(),
  promptMode: Yup.string().oneOf(["shared", "custom"]),
  active: Yup.boolean(),
  voice: Yup.string().trim().max(120).nullable(),
  config: Yup.object()
});

const effectiveVoicePrompt = (prompt: any): string => {
  const voiceAgent = prompt.config?.voiceAgent || {};
  const mode = voiceAgent.promptMode || (prompt.templateKey === "voice_agent" ? "custom" : "shared");
  if (mode === "shared") return String(prompt.prompt || "");
  return String(voiceAgent.prompt || (prompt.templateKey === "voice_agent" ? prompt.prompt : ""));
};

const safeAgent = (prompt: any) => ({
  id: prompt.id,
  name: prompt.name,
  description: prompt.description || "",
  prompt: effectiveVoicePrompt(prompt),
  promptMode: prompt.config?.voiceAgent?.promptMode || (prompt.templateKey === "voice_agent" ? "custom" : "shared"),
  sourcePromptId: prompt.templateKey === "voice_agent" ? null : prompt.id,
  knowledgeSourceMode: prompt.config?.voiceAgent?.knowledgeSourceMode || prompt.knowledgeSourceMode || "private",
  active: prompt.config?.voiceAgent?.active !== false,
  hybrid: prompt.templateKey !== "voice_agent",
  voice: prompt.voice || "",
  config: redactVoiceConfig(prompt.config?.voiceAgent || {}),
  knowledgeBase: Array.isArray(prompt.knowledgeBase) ? prompt.knowledgeBase : [],
  toolsEnabled: (prompt.toolSettings || []).filter((item: any) => item.enabled).map((item: any) => item.toolName),
  createdAt: prompt.createdAt,
  updatedAt: prompt.updatedAt
});

const loadAgent = async (companyId: number, id: number) => {
  const prompt = await ShowPromptService({ promptId: id, companyId });
  if (!isVoiceCapableAgent(prompt)) throw new AppError("Agente de voz não encontrado", 404);
  return prompt;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const prompts = await Prompt.findAll({
    where: { companyId },
    include: [{ model: PromptToolSetting, as: "toolSettings", required: false }],
    order: [["name", "ASC"]]
  });
  return res.json(prompts.filter(isVoiceCapableAgent).map(safeAgent));
};

export const chatPrompts = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const prompts = await Prompt.findAll({
    where: { companyId },
    attributes: ["id", "name", "description", "templateKey", "config", "knowledgeSourceMode"],
    order: [["name", "ASC"]]
  });
  return res.json(prompts.filter(prompt => !isVoiceCapableAgent(prompt)).map(prompt => ({
    id: prompt.id, name: prompt.name, description: prompt.description || "",
    knowledgeSourceMode: prompt.config?.voiceAgent?.knowledgeSourceMode || prompt.knowledgeSourceMode || "private"
  })));
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  try { await agentSchema.validate(req.body, { abortEarly: false }); } catch (error: any) { throw new AppError(error.errors.join("; "), 400); }
  const companyId = Number(req.user.companyId);
  const sourcePromptId = req.body.sourcePromptId ? Number(req.body.sourcePromptId) : null;
  const promptMode = req.body.promptMode === "custom" ? "custom" : "shared";
  const knowledgeSourceMode = req.body.knowledgeSourceMode;
  if (knowledgeSourceMode !== undefined && knowledgeSourceMode !== "private" && knowledgeSourceMode !== "company")
    throw new AppError("Escolha uma base de conhecimento válida.", 400);
  const submittedConfig = redactVoiceConfig(req.body.config || {});
  const voiceAiSettings = normalizeVoiceAiSettings(submittedConfig);
  const config = { ...submittedConfig, ...voiceAiSettings, active: req.body.active !== false, promptMode };
  if (knowledgeSourceMode) config.knowledgeSourceMode = knowledgeSourceMode;
  if (sourcePromptId) {
    const source = await Prompt.findOne({ where: { id: sourcePromptId, companyId } });
    if (!source) throw new AppError("Agente de chat não encontrado nesta empresa.", 404);
    if (isVoiceCapableAgent(source)) throw new AppError("Este agente já possui configuração de voz.", 409);
    if (promptMode === "custom" && !String(req.body.prompt || "").trim()) throw new AppError("Informe o prompt personalizado de voz.", 400);
    const voiceConfig = { ...(source.config?.voiceAgent || {}), ...config };
    if (promptMode === "custom") voiceConfig.prompt = String(req.body.prompt).trim();
    else delete voiceConfig.prompt;
    await source.update({
      voice: req.body.voice || source.voice,
      config: { ...(source.config || {}), capabilities: { ...(source.config?.capabilities || {}), voice: true }, voiceAgent: voiceConfig }
    });
    return res.status(201).json(safeAgent(await ShowPromptService({ promptId: source.id, companyId })));
  }
  if (!String(req.body.prompt || "").trim()) throw new AppError("Informe o prompt do agente de voz.", 400);
  config.promptMode = "custom";
  const prompt = await CreatePromptService({
    companyId, name: req.body.name.trim(), description: req.body.description || "", prompt: req.body.prompt,
    voice: req.body.voice || "", templateKey: "voice_agent", aiUsageMode: "company_default",
    toolsEnabled: req.body.toolsEnabled || [], knowledgeBase: req.body.knowledgeBase || [],
    config: { voiceAgent: config }
  });
  return res.status(201).json(safeAgent(prompt));
};

export const show = async (req: Request, res: Response): Promise<Response> =>
  res.json(safeAgent(await loadAgent(Number(req.user.companyId), Number(req.params.id))));

export const update = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const current = await loadAgent(companyId, Number(req.params.id));
  const promptMode = req.body.promptMode === "shared" || req.body.promptMode === "custom"
    ? req.body.promptMode
    : current.config?.voiceAgent?.promptMode || (current.templateKey === "voice_agent" ? "custom" : "shared");
  const merged = {
    name: req.body.name ?? current.name, description: req.body.description ?? current.description,
    prompt: current.templateKey === "voice_agent" ? (req.body.prompt ?? current.prompt) : current.prompt,
    active: req.body.active ?? current.config?.voiceAgent?.active ?? true,
    voice: req.body.voice ?? current.voice,
    config: { ...(current.config?.voiceAgent || {}), ...redactVoiceConfig(req.body.config || {}), promptMode }
  };
  Object.assign(merged.config, normalizeVoiceAiSettings(merged.config));
  if (req.body.knowledgeSourceMode !== undefined) {
    if (req.body.knowledgeSourceMode !== "private" && req.body.knowledgeSourceMode !== "company")
      throw new AppError("Escolha uma base de conhecimento válida.", 400);
    merged.config.knowledgeSourceMode = req.body.knowledgeSourceMode;
  }
  if (current.templateKey !== "voice_agent" && promptMode === "custom" && !String(req.body.prompt ?? current.config?.voiceAgent?.prompt ?? "").trim())
    throw new AppError("Informe o prompt personalizado de voz.", 400);
  if (current.templateKey !== "voice_agent" && promptMode === "custom") merged.config.prompt = String(req.body.prompt ?? current.config?.voiceAgent?.prompt ?? "").trim();
  if (promptMode === "shared") delete merged.config.prompt;
  try { await agentSchema.validate(merged, { abortEarly: false }); } catch (error: any) { throw new AppError(error.errors.join("; "), 400); }
  const updated = await UpdatePromptService({ companyId, promptId: current.id, promptData: {
    ...current.toJSON(), ...merged, templateKey: current.templateKey, aiUsageMode: "company_default",
    knowledgeBase: req.body.knowledgeBase ?? current.knowledgeBase,
    toolsEnabled: req.body.toolsEnabled,
    config: { ...(current.config || {}), voiceAgent: { ...merged.config, active: merged.active } }
  } as any });
  return res.json(safeAgent(updated));
};

export const duplicate = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  await loadAgent(companyId, Number(req.params.id));
  const clone = await DuplicatePromptService({ promptId: Number(req.params.id), companyId });
  return res.status(201).json(safeAgent(clone));
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const current = await loadAgent(companyId, Number(req.params.id));
  if (current.templateKey !== "voice_agent") {
    const [route, campaign] = await Promise.all([
      SipDidRoute.findOne({ where: { companyId, voiceAgentId: current.id, isActive: true } }),
      Campaign.findOne({ where: { companyId, voiceAgentId: current.id, campaignType: "voice", status: { [Op.in]: ["PROGRAMADA", "EM_ANDAMENTO"] } } })
    ]);
    if (route || campaign) {
      throw new AppError("Desvincule este agente das rotas SIP e campanhas de voz antes de removê-lo dos canais de voz.", 409);
    }
    await UpdatePromptService({
      companyId,
      promptId: current.id,
      promptData: { ...current.toJSON(), config: { ...(current.config || {}), capabilities: { ...(current.config?.capabilities || {}), voice: false } } } as any
    });
    return res.status(204).send();
  }
  await DeletePromptService(req.params.id, companyId);
  return res.status(204).send();
};

export const test = async (req: Request, res: Response): Promise<Response> => {
  // A sandbox test must be available before enabling an agent for real calls.
  const agent = await ShowPromptService({ promptId: Number(req.params.id), companyId: Number(req.user.companyId) });
  try {
    const { runtime } = await prepareVoiceRuntime(Number(req.user.companyId), agent);
    const validation = ValidateVoiceAgentService(agent);
    const canTest = Boolean(String(agent.prompt || "").trim()) && agent.config?.voiceAgent?.active !== false && runtime.contextFits !== false;
    return res.json({ ...validation, runtime, ready: isVoiceCapableAgent(agent) && validation.ready && runtime.contextFits !== false, sandboxReady: canTest,
      message: runtime.contextFits === false ? "Revise o contexto antes de testar o agente." : validation.message,
      checks: [...validation.checks, { label: "Contexto do modelo efetivo", ready: runtime.contextFits !== false,
        detail: runtime.contextFits === false ? "Contexto estimado acima do limite. Reduza as instruções ou revise o modelo global." : "Estimativa inicial; o contexto é verificado novamente a cada turno." }],
      warnings: [...validation.warnings, ...(!isVoiceCapableAgent(agent) ? ["Teste em modo seguro: habilite a capacidade de voz e salve antes de usar este agente em chamadas reais."] : []), ...(runtime.contextWindow ? [] : ["O provedor não informa o limite de contexto deste modelo. A validação final depende da resposta da IA."])] });
  } catch (error) { throw voiceExecutionError(error); }
};

export const testTurn = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const agent = await ShowPromptService({ promptId: Number(req.params.id), companyId });
  if (agent.config?.voiceAgent?.active === false) throw new AppError("Ative o agente antes de iniciar o teste.", 409);
  const transcript = String(req.body?.transcript || "").trim();
  const sessionId = String(req.body?.sessionId || "").trim();
  if (!transcript || transcript.length > 8000 || !/^[A-Za-z0-9_-]{8,80}$/.test(sessionId)) throw new AppError("Fala de teste inválida.", 400);
  const callId = voiceTestCallId(companyId, agent.id, sessionId);
  await SipCallLog.findOrCreate({ where: { companyId, callId }, defaults: { companyId, callId, direction: "test", status: "active", fromNumber: "browser-test", toNumber: "agent-test", startedAt: new Date(), metadata: { voiceAgentId: agent.id, test: true } } as any });
  const result = await executeVoiceTurn({ tenantId: String(companyId), companyId, agentId: agent.id, callId, transcript, safeMode: true });
  return res.json({ response: result.response, audio: result.audio, audioContentType: result.audioContentType, intent: result.intent });
};

export const endTestTurn = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const agent = await ShowPromptService({ promptId: Number(req.params.id), companyId });
  const sessionId = String(req.params.sessionId || "");
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(sessionId)) throw new AppError("Sessão de teste inválida.", 400);
  const callId = voiceTestCallId(companyId, agent.id, sessionId);
  clearVoiceMemory(companyId, agent.id, callId);
  await SipCallLog.destroy({ where: { companyId, callId, direction: "test" } });
  return res.status(204).send();
};

export const knowledgeIndex = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const search = String(req.query.search || "").toLowerCase();
  const prompts = (await Prompt.findAll({ where: { companyId }, attributes: ["id", "name", "knowledgeBase", "templateKey", "config"] })).filter(isVoiceCapableAgent);
  const entries = new Map<string, any>();
  prompts.forEach(agent => (Array.isArray(agent.knowledgeBase) ? agent.knowledgeBase : []).forEach((entry: any) => {
    if (!search || `${entry.title} ${entry.content}`.toLowerCase().includes(search)) {
      const item = entries.get(entry.id) || { ...entry, agentIds: [], agents: [] };
      item.agentIds.push(agent.id); item.agents.push(agent.name); entries.set(entry.id, item);
    }
  }));
  return res.json(Array.from(entries.values()));
};

export const knowledgeSave = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const schema = Yup.object({ title: Yup.string().trim().required().max(255), content: Yup.string().trim().required().max(100000), active: Yup.boolean(), agentIds: Yup.array().of(Yup.number().integer().positive()).min(1).required() });
  try { await schema.validate(req.body, { abortEarly: false }); } catch (error: any) { throw new AppError(error.errors.join("; "), 400); }
  const id = req.params.id || `kb-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const agentIds: number[] = Array.from(new Set<number>(req.body.agentIds.map(Number)));
  const agents = (await Prompt.findAll({ where: { id: { [Op.in]: agentIds }, companyId } })).filter(isVoiceCapableAgent);
  if (agents.length !== agentIds.length) throw new AppError("Um ou mais agentes não pertencem à empresa", 404);
  const allAgents = (await Prompt.findAll({ where: { companyId } })).filter(isVoiceCapableAgent);
  await Promise.all(allAgents.map(async agent => {
    const base = (Array.isArray(agent.knowledgeBase) ? agent.knowledgeBase : []).filter((entry: any) => entry.id !== id);
    if (agentIds.includes(agent.id)) base.push({ id, title: req.body.title.trim(), content: req.body.content.trim(), active: req.body.active !== false });
    await agent.update({ knowledgeBase: base });
  }));
  return res.status(req.params.id ? 200 : 201).json({ id });
};

export const knowledgeRemove = async (req: Request, res: Response): Promise<Response> => {
  const agents = (await Prompt.findAll({ where: { companyId: Number(req.user.companyId) } })).filter(isVoiceCapableAgent);
  await Promise.all(agents.map(agent => agent.update({ knowledgeBase: (agent.knowledgeBase || []).filter((entry: any) => entry.id !== req.params.id) })));
  return res.status(204).send();
};

export const tools = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const settings = await PromptToolSetting.findAll({ where: { companyId }, include: [{ model: Prompt, where: { companyId }, attributes: ["id", "name", "templateKey", "config"] }] });
  return res.json(AI_TOOL_CATALOG.map(tool => ({ ...tool, schema: tool.openaiParameters, agents: settings.filter(item => item.toolName === tool.name && item.enabled && isVoiceCapableAgent(item.prompt)).map(item => ({ id: item.promptId, name: item.prompt?.name })) })));
};

export const saveTools = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const agent = await loadAgent(companyId, Number(req.params.id));
  const allowed = new Set(AI_TOOL_CATALOG.map(tool => tool.name));
  const toolsEnabled = Array.from(new Set(Array.isArray(req.body.toolsEnabled) ? req.body.toolsEnabled : []));
  if (toolsEnabled.some(tool => !allowed.has(tool as any))) throw new AppError("Ferramenta fora do catálogo autorizado", 400);
  await SavePromptToolSettingsService({ companyId, promptId: agent.id, toolsEnabled: toolsEnabled as string[], permissionMode: "explicit" });
  return res.json({ agentId: agent.id, toolsEnabled });
};
