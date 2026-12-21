import { createProviderChatClient, QWEN_BASE_URL, QWEN_DEFAULT_MODEL } from "../AIProviderService/QwenChatClient";
import axios from "axios";
import {
  ResolvedAIConfig,
  resolveAIProviderConfig
} from "../AIProviderService/AIProviderService";
import { getStoredProviderModels } from "../AIProviderService/AIModelCatalogService";

// Chamada de IA do Gestor Financeiro. Antes o controller só sabia falar com
// OpenAI, OpenRouter e Gemini: quando o provedor global do SuperAdmin era
// NVIDIA, Groq ou Claude, a chave ia para api.openai.com e voltava 401, e o
// gestor lia "problemas de conexão". Aqui o provedor resolvido pelo módulo
// central (resolveAIProviderConfig) decide a URL, o formato e o modelo.

export interface FinanceChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface FinanceImage {
  mimeType: string;
  base64: string;
}

export interface FinanceRunParams {
  resolved: ResolvedAIConfig;
  model: string;
  systemPrompt: string;
  history?: FinanceChatMessage[];
  userText: string;
  image?: FinanceImage;
  temperature?: number;
  maxTokens?: number;
}

const OPENAI_COMPATIBLE_BASE_URL: Record<string, string | undefined> = {
  openai: undefined,
  openrouter: "https://openrouter.ai/api/v1",
  qwen: QWEN_BASE_URL,
  groq: "https://api.groq.com/openai/v1",
  nvidia: "https://integrate.api.nvidia.com/v1"
};

const HARDCODED_DEFAULT_MODELS: Record<string, string> = {
  openai: "gpt-4o-mini",
  gemini: "gemini-2.5-flash",
  openrouter: "deepseek/deepseek-chat-v3.1:free",
  qwen: QWEN_DEFAULT_MODEL,
  groq: "llama-3.3-70b-versatile",
  claude: "claude-sonnet-4-5",
  nvidia: "meta/llama-3.3-70b-instruct"
};

// Resolve provedor + chave + modelo pela configuração global. O tipo de
// requisição é "crm_assistant" (recurso "general", o mesmo do Copiloto):
// o assistente financeiro não é um agente de atendimento e não deve depender
// da liberação de agentes internos nem da chave "de agentes".
export const resolveFinanceAi = async (
  companyId: number,
  requestedProvider?: string | null,
  requestedModel?: string | null
): Promise<{ resolved: ResolvedAIConfig; model: string }> => {
  const resolved = await resolveAIProviderConfig({
    companyId,
    provider: requestedProvider || null,
    requestType: "crm_assistant",
    model: requestedModel || null
  });
  const model = await pickModel(resolved, requestedModel);
  return { resolved, model };
};

// Modelo: no modo sistema vale o que o SuperAdmin configurou (resolved.model);
// a tela nunca manda por cima. Sem configuração, cai no catálogo salvo do
// provedor e por fim num padrão conhecido do MESMO provedor.
export const pickModel = async (
  resolved: ResolvedAIConfig,
  requestedModel?: string | null
): Promise<string> => {
  const fromResolver = String(resolved.model || "").trim();
  if (resolved.usageMode === "system" && fromResolver) return fromResolver;

  const requested = String(requestedModel || "").trim();
  if (requested) return requested;
  if (fromResolver) return fromResolver;

  const catalog = await getStoredProviderModels(resolved.provider as any).catch(() => []);
  return catalog[0]?.id || HARDCODED_DEFAULT_MODELS[resolved.provider] || "gpt-4o-mini";
};

const runOpenAiCompatible = async (params: FinanceRunParams): Promise<string> => {
  const { default: OpenAI } = await import("openai");
  const { resolved } = params;

  const openai = createProviderChatClient(resolved.provider, {
    apiKey: resolved.apiKey,
    baseURL: OPENAI_COMPATIBLE_BASE_URL[resolved.provider],
    defaultHeaders:
      resolved.provider === "openrouter"
        ? {
            "HTTP-Referer": process.env.FRONTEND_URL || "https://atendzappy.com",
            "X-Title": "AtendZappy Gestor Financeiro IA"
          }
        : undefined
  });

  const userContent: any = params.image
    ? [
        { type: "text", text: params.userText },
        {
          type: "image_url",
          image_url: { url: `data:${params.image.mimeType};base64,${params.image.base64}` }
        }
      ]
    : params.userText;

  const messages: any[] = [
    { role: "system", content: params.systemPrompt },
    ...(params.history || []).map(item => ({ role: item.role, content: item.content })),
    { role: "user", content: userContent }
  ];

  const completion = await openai.chat.completions.create({
    model: params.model,
    messages,
    temperature: params.temperature ?? 0.3,
    max_tokens: params.maxTokens ?? 700
  });

  return completion.choices[0]?.message?.content || "";
};

const runClaude = async (params: FinanceRunParams): Promise<string> => {
  const userContent: any = params.image
    ? [
        {
          type: "image",
          source: { type: "base64", media_type: params.image.mimeType, data: params.image.base64 }
        },
        { type: "text", text: params.userText }
      ]
    : params.userText;

  const messages: any[] = [
    ...(params.history || []).map(item => ({ role: item.role, content: item.content })),
    { role: "user", content: userContent }
  ];

  const { data } = await axios.post(
    "https://api.anthropic.com/v1/messages",
    {
      model: params.model,
      max_tokens: params.maxTokens ?? 700,
      temperature: params.temperature ?? 0.3,
      system: params.systemPrompt,
      messages
    },
    {
      headers: {
        "x-api-key": params.resolved.apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json"
      },
      timeout: 120000
    }
  );

  return (data?.content || [])
    .filter((block: any) => block.type === "text")
    .map((block: any) => block.text)
    .join("\n")
    .trim();
};

const runGemini = async (params: FinanceRunParams): Promise<string> => {
  const { GoogleGenerativeAI } = await import("@google/generative-ai");
  const genAI = new GoogleGenerativeAI(params.resolved.apiKey);
  const genModel = genAI.getGenerativeModel({
    model: params.model,
    systemInstruction: params.systemPrompt
  } as any);

  const history = (params.history || [])
    .map(item => `${item.role === "assistant" ? "Assistente" : "Usuário"}: ${item.content}`)
    .join("\n");
  const text = history ? `${history}\nUsuário: ${params.userText}` : params.userText;

  const parts: any[] = [{ text }];
  if (params.image) {
    parts.push({ inlineData: { data: params.image.base64, mimeType: params.image.mimeType } });
  }

  const result = await genModel.generateContent(parts);
  return result.response.text() || "";
};

// ── Agente com ferramentas (tool calling nativo em todos os provedores) ──
// Mesmo desenho do Copiloto: definições neutras em JSON Schema convertidas
// para o formato de cada provedor; o modelo chama a ferramenta, o executor
// roda no servidor (escopo de empresa/usuário forçado) e o resultado volta
// para o modelo até ele responder em texto.

export interface FinanceToolDefinition {
  name: string;
  description: string;
  parameters: { type: "object"; properties: Record<string, any>; required?: string[] };
}

export interface FinanceToolCallRecord {
  name: string;
  args: Record<string, any>;
  result?: any;
}

export interface FinanceAgentParams extends FinanceRunParams {
  tools: FinanceToolDefinition[];
  executeTool: (name: string, args: Record<string, any>) => Promise<any>;
  maxIterations?: number;
}

export interface FinanceAgentResult {
  content: string;
  toolCalls: FinanceToolCallRecord[];
}

const AGENT_MAX_ITERATIONS = 6;
const AGENT_LIMIT_MESSAGE =
  "Não consegui concluir dentro do limite de ações desta resposta. Tente pedir em partes menores.";

const parseToolArgs = (raw: unknown): Record<string, any> => {
  if (raw && typeof raw === "object") return raw as Record<string, any>;
  try {
    const parsed = JSON.parse(String(raw || "{}"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const safeExecute = async (
  params: FinanceAgentParams,
  name: string,
  args: Record<string, any>,
  toolCalls: FinanceToolCallRecord[]
): Promise<any> => {
  let result: any;
  try {
    result = await params.executeTool(name, args);
  } catch (err: any) {
    result = { error: err?.message || "erro desconhecido" };
  }
  toolCalls.push({ name, args, result });
  return result;
};

const runOpenAiAgent = async (
  params: FinanceAgentParams,
  toolCalls: FinanceToolCallRecord[]
): Promise<string> => {
  const { default: OpenAI } = await import("openai");
  const { resolved } = params;
  const openai = createProviderChatClient(resolved.provider, {
    apiKey: resolved.apiKey,
    baseURL: OPENAI_COMPATIBLE_BASE_URL[resolved.provider],
    defaultHeaders:
      resolved.provider === "openrouter"
        ? {
            "HTTP-Referer": process.env.FRONTEND_URL || "https://atendzappy.com",
            "X-Title": "AtendZappy Gestor Financeiro IA"
          }
        : undefined
  });

  const tools = params.tools.map(tool => ({
    type: "function" as const,
    function: { name: tool.name, description: tool.description, parameters: tool.parameters }
  }));

  const messages: any[] = [
    { role: "system", content: params.systemPrompt },
    ...(params.history || []).map(item => ({ role: item.role, content: item.content })),
    { role: "user", content: params.userText }
  ];

  const maxIterations = params.maxIterations ?? AGENT_MAX_ITERATIONS;
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    const completion = await openai.chat.completions.create({
      model: params.model,
      messages,
      tools,
      temperature: params.temperature ?? 0.3,
      max_tokens: params.maxTokens ?? 900
    });
    const choice = completion.choices[0]?.message;
    if (!choice) break;

    if (choice.tool_calls && choice.tool_calls.length > 0) {
      messages.push(choice);
      for (const toolCall of choice.tool_calls) {
        const args = parseToolArgs(toolCall.function.arguments);
        const result = await safeExecute(params, toolCall.function.name, args, toolCalls);
        messages.push({ role: "tool", tool_call_id: toolCall.id, content: JSON.stringify(result) });
      }
      continue;
    }
    return choice.content || "";
  }
  return AGENT_LIMIT_MESSAGE;
};

const runClaudeAgent = async (
  params: FinanceAgentParams,
  toolCalls: FinanceToolCallRecord[]
): Promise<string> => {
  const tools = params.tools.map(tool => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters
  }));
  const messages: any[] = [
    ...(params.history || []).map(item => ({ role: item.role, content: item.content })),
    { role: "user", content: params.userText }
  ];

  const maxIterations = params.maxIterations ?? AGENT_MAX_ITERATIONS;
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    const { data } = await axios.post(
      "https://api.anthropic.com/v1/messages",
      {
        model: params.model,
        max_tokens: params.maxTokens ?? 900,
        temperature: params.temperature ?? 0.3,
        system: params.systemPrompt,
        messages,
        tools
      },
      {
        headers: {
          "x-api-key": params.resolved.apiKey,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json"
        },
        timeout: 120000
      }
    );
    const blocks: any[] = data?.content || [];
    if (data?.stop_reason === "tool_use") {
      messages.push({ role: "assistant", content: blocks });
      const results: any[] = [];
      for (const block of blocks) {
        if (block.type !== "tool_use") continue;
        const result = await safeExecute(params, block.name, block.input || {}, toolCalls);
        results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(result) });
      }
      messages.push({ role: "user", content: results });
      continue;
    }
    return blocks
      .filter((block: any) => block.type === "text")
      .map((block: any) => block.text)
      .join("\n")
      .trim();
  }
  return AGENT_LIMIT_MESSAGE;
};

// Gemini rejeita union de tipos (["number","string"]) e schema sem properties.
const sanitizeForGemini = (schema: any): any => {
  if (Array.isArray(schema)) return schema.map(sanitizeForGemini);
  if (schema && typeof schema === "object") {
    const result: any = {};
    for (const [key, value] of Object.entries(schema)) {
      result[key] = key === "type" && Array.isArray(value) ? "string" : sanitizeForGemini(value);
    }
    return result;
  }
  return schema;
};

const runGeminiAgent = async (
  params: FinanceAgentParams,
  toolCalls: FinanceToolCallRecord[]
): Promise<string> => {
  const { GoogleGenerativeAI } = await import("@google/generative-ai");
  const genAI = new GoogleGenerativeAI(params.resolved.apiKey);
  const functionDeclarations = params.tools.map(tool => {
    const hasProperties = Object.keys(tool.parameters.properties || {}).length > 0;
    return {
      name: tool.name,
      description: tool.description,
      ...(hasProperties ? { parameters: sanitizeForGemini(tool.parameters) } : {})
    };
  });
  const genModel = genAI.getGenerativeModel({
    model: params.model,
    systemInstruction: params.systemPrompt,
    tools: [{ functionDeclarations: functionDeclarations as any }]
  } as any);

  const chat = genModel.startChat({
    history: (params.history || []).map(item => ({
      role: item.role === "user" ? "user" : "model",
      parts: [{ text: item.content }]
    }))
  });

  let result = await chat.sendMessage(params.userText);
  const maxIterations = params.maxIterations ?? AGENT_MAX_ITERATIONS;
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    const calls = result.response.functionCalls();
    if (!calls || calls.length === 0) break;
    const responses: any[] = [];
    for (const call of calls) {
      const toolResult = await safeExecute(params, call.name, (call.args || {}) as any, toolCalls);
      responses.push({ functionResponse: { name: call.name, response: { result: toolResult } } });
    }
    result = await chat.sendMessage(responses);
  }
  return result.response.text().trim();
};

export const runFinanceAgent = async (params: FinanceAgentParams): Promise<FinanceAgentResult> => {
  const toolCalls: FinanceToolCallRecord[] = [];
  const provider = params.resolved.provider;
  let content: string;
  if (provider === "claude") content = await runClaudeAgent(params, toolCalls);
  else if (provider === "gemini") content = await runGeminiAgent(params, toolCalls);
  else if (provider in OPENAI_COMPATIBLE_BASE_URL) content = await runOpenAiAgent(params, toolCalls);
  else throw new Error(`Provedor de IA "${provider}" não é suportado pelo Gestor Financeiro IA.`);
  return { content, toolCalls };
};

export const runFinanceCompletion = async (params: FinanceRunParams): Promise<string> => {
  const provider = params.resolved.provider;
  if (provider === "claude") return runClaude(params);
  if (provider === "gemini") return runGemini(params);
  if (provider in OPENAI_COMPATIBLE_BASE_URL) return runOpenAiCompatible(params);
  throw new Error(`Provedor de IA "${provider}" não é suportado pelo Gestor Financeiro IA.`);
};

export default { resolveFinanceAi, pickModel, runFinanceCompletion, runFinanceAgent };
