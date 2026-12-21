import { createProviderChatClient, QWEN_DEFAULT_MODEL } from "./QwenChatClient";
import axios from "axios";
import AppError from "../../errors/AppError";
import { AIProviderName } from "./AIModelCatalogService";
import {
  getProviderDisplayName,
  getSystemProviderKey
} from "./AIProviderService";

// Chat de teste do SuperAdmin: valida se um provedor+modelo respondem de
// verdade com a chave de sistema salva, antes de colocá-los como principal
// ou contingência dos agentes. Sem persistência e sem consumo de créditos
// de empresa — é ferramenta de diagnóstico.

interface TestChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface Request {
  provider: AIProviderName;
  model?: string;
  message: string;
  history?: TestChatMessage[];
  // Chave nomeada específica (tela APIs). Vazio = chave padrão do provedor.
  keyId?: string | number | null;
  // Texto extraído de um arquivo (PDF) anexado ao teste, enviado junto com a
  // mensagem sem passar pelo limite de 4000 caracteres da mensagem.
  context?: string;
}

interface Response {
  reply: string;
  provider: AIProviderName;
  model: string;
  latencyMs: number;
}

const DEFAULT_MODELS: Record<AIProviderName, string> = {
  openai: "gpt-4o-mini",
  gemini: "gemini-2.5-flash",
  openrouter: "openai/gpt-4o-mini",
  qwen: QWEN_DEFAULT_MODEL,
  groq: "llama-3.3-70b-versatile",
  claude: "claude-sonnet-4-5",
  nvidia: "nvidia/llama-3.1-nemotron-70b-instruct",
  elevenlabs: "" // só áudio — bloqueado no controller do chat de teste
};

const SYSTEM_PROMPT =
  "Você é um assistente de teste do AtendZappy. Responda em português brasileiro, de forma curta e direta.";

const MAX_HISTORY = 10;
const MAX_CONTEXT_CHARS = 16000;

const sanitizeHistory = (history?: TestChatMessage[]): TestChatMessage[] =>
  (Array.isArray(history) ? history : [])
    .filter(
      item =>
        (item?.role === "user" || item?.role === "assistant") &&
        typeof item?.content === "string" &&
        item.content.trim()
    )
    .slice(-MAX_HISTORY)
    .map(item => ({ role: item.role, content: item.content.slice(0, 4000) }));

const TestProviderChatService = async ({
  provider,
  model,
  message,
  history,
  keyId,
  context
}: Request): Promise<Response> => {
  const typedMessage = String(message || "").trim().slice(0, 4000);
  const cleanContext = String(context || "").trim().slice(0, MAX_CONTEXT_CHARS);
  if (!typedMessage && !cleanContext) {
    throw new AppError("Informe uma mensagem para o teste.", 400);
  }
  const cleanMessage = cleanContext
    ? `${typedMessage || "Leia o conteúdo do arquivo abaixo e faça um resumo claro do que ele contém."}\n\n--- Conteúdo do arquivo anexado ---\n${cleanContext}`
    : typedMessage;

  const apiKey = await getSystemProviderKey(provider, keyId);
  if (!apiKey) {
    throw new AppError(
      `Nenhuma chave de sistema ${getProviderDisplayName(provider)} configurada. Salve a chave em Administração > APIs.`,
      503
    );
  }

  const resolvedModel = (model || "").trim() || DEFAULT_MODELS[provider];
  const cleanHistory = sanitizeHistory(history);
  const startedAt = Date.now();

  let reply = "";

  if (provider === "gemini") {
    const { GoogleGenerativeAI } = await import("@google/generative-ai");
    const genAI = new GoogleGenerativeAI(apiKey);
    const geminiModel = genAI.getGenerativeModel({
      model: resolvedModel,
      systemInstruction: SYSTEM_PROMPT
    });
    if (cleanHistory.length) {
      const chat = geminiModel.startChat({
        history: cleanHistory.map(item => ({
          role: item.role === "assistant" ? "model" : "user",
          parts: [{ text: item.content }]
        }))
      });
      const result = await chat.sendMessage(cleanMessage);
      reply = result.response.text() || "";
    } else {
      const result = await geminiModel.generateContent(cleanMessage);
      reply = result.response.text() || "";
    }
  } else if (provider === "claude") {
    const { data } = await axios.post(
      "https://api.anthropic.com/v1/messages",
      {
        model: resolvedModel,
        max_tokens: 800,
        system: SYSTEM_PROMPT,
        messages: [...cleanHistory, { role: "user", content: cleanMessage }]
      },
      {
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json"
        },
        timeout: 60000
      }
    );
    reply = data?.content?.find((c: any) => c.type === "text")?.text || "";
  } else {
    const { default: OpenAI } = await import("openai");
    const baseURL =
      provider === "openrouter"
        ? "https://openrouter.ai/api/v1"
        : provider === "groq"
          ? "https://api.groq.com/openai/v1"
          : provider === "nvidia"
            ? "https://integrate.api.nvidia.com/v1"
            : undefined;

    const openai = createProviderChatClient(provider, {
      apiKey,
      baseURL,
      defaultHeaders:
        provider === "openrouter"
          ? {
              "HTTP-Referer": process.env.FRONTEND_URL || "https://atendzappy.com",
              "X-Title": "AtendZappy Teste de Provedor"
            }
          : undefined
    });

    const completion = await openai.chat.completions.create({
      model: resolvedModel,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        ...cleanHistory,
        { role: "user", content: cleanMessage }
      ],
      temperature: 0.5,
      max_tokens: 800
    });
    reply = completion.choices[0]?.message?.content || "";
  }

  if (!reply.trim()) {
    throw new AppError("O provedor respondeu vazio — verifique o modelo selecionado.", 502);
  }

  return {
    reply: reply.trim(),
    provider,
    model: resolvedModel,
    latencyMs: Date.now() - startedAt
  };
};

export default TestProviderChatService;
