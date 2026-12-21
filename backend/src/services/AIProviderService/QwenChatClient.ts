import AppError from "../../errors/AppError";
import OpenAI, { ClientOptions } from "openai";
import { FinalRequestOptions } from "openai/core";

export const QWEN_BASE_URL = "https://llm.wapainel.com.br/v1";
export const QWEN_DEFAULT_MODEL = "qwen3.5-2b-instruct";

export const isStandaloneGreeting = (message: string): boolean =>
  /^(oi|ol[aá]|bom dia|boa tarde|boa noite|hey|hello|hi)[!.?\s]*$/iu.test(message.trim());

type ContextMessage = { role: string };

export const compactQwenHistory = (messages: ContextMessage[]): ContextMessage[] => {
  const firstUser = messages.findIndex(message => message.role === "user");
  const lastUser = messages.map(message => message.role).lastIndexOf("user");
  if (firstUser < 0 || firstUser === lastUser) return messages;

  // Keep system/developer instructions and the current turn, including tool calls and results.
  const instructions = messages.slice(firstUser, lastUser).filter(
    message => message.role === "system" || message.role === "developer"
  );
  if (instructions.length) return messages;

  const historicalBudget = 2400;
  let start = lastUser;
  let remaining = historicalBudget;
  for (let end = lastUser; end > firstUser;) {
    let previous = end - 1;
    while (messages[previous].role !== "user") previous -= 1;
    const size = Buffer.byteLength(JSON.stringify(messages.slice(previous, end)), "utf8");
    if (size > remaining) break;
    remaining -= size;
    start = previous;
    end = previous;
  }
  return [...messages.slice(0, firstUser), ...messages.slice(start)];
};

const MAX_REQUEST_BYTES = 6500;

export class QwenRequestBudgetError extends AppError {
  constructor() {
    super("Esta consulta tem contexto demais para o Qwen. Faça uma pergunta mais específica ou selecione um trecho menor do anexo.", 422);
  }
}

export const prepareQwenRequest = <T extends { messages: { role: string }[] }>(body: T): T => {
  const request = { ...body, messages: compactQwenHistory(body.messages) };
  if (Buffer.byteLength(JSON.stringify(request), "utf8") <= MAX_REQUEST_BYTES) return request;

  const firstUser = request.messages.findIndex(message => message.role === "user");
  const lastUser = request.messages.map(message => message.role).lastIndexOf("user");
  const history = request.messages.slice(firstUser, lastUser);
  if (firstUser >= 0 && !history.some(message => message.role === "system" || message.role === "developer")) {
    request.messages = [...request.messages.slice(0, firstUser), ...request.messages.slice(lastUser)];
  }
  if (Buffer.byteLength(JSON.stringify(request), "utf8") > MAX_REQUEST_BYTES) {
    throw new QwenRequestBudgetError();
  }
  return request;
};

export const isQwenCapacityError = (error: any): boolean =>
  error instanceof QwenRequestBudgetError ||
  error?.name === "APIConnectionTimeoutError" ||
  error?.status === 524 ||
  (error?.status === 400 && /exceeds the available context size/i.test(error?.message || ""));

class QwenChatClient extends OpenAI {
  fetchWithTimeout(...[url, init, timeout, controller]: Parameters<OpenAI["fetchWithTimeout"]>) {
    const request = Object.assign({}, init, { redirect: "error" as const });
    return super.fetchWithTimeout(url, request, timeout, controller);
  }

  protected async prepareOptions(options: FinalRequestOptions): Promise<void> {
    await super.prepareOptions(options);
    if (options.path !== "/chat/completions" || !options.body) return;

    const body = options.body as Record<string, unknown>;
    const maxTokens = body.max_tokens;
    options.body = {
      ...body,
      ...(Array.isArray(body.messages) ? { messages: compactQwenHistory(body.messages) } : {}),
      max_tokens: typeof maxTokens === "number" && maxTokens > 0
        ? Math.min(maxTokens, 512)
        : 512,
      chat_template_kwargs: { enable_thinking: false }
    };
  }
}

export const createProviderChatClient = (
  provider: string | undefined,
  options: ClientOptions
): OpenAI => provider === "qwen"
  ? new QwenChatClient({ ...options, baseURL: QWEN_BASE_URL, timeout: options.timeout ?? 60000, maxRetries: 0 })
  : new OpenAI(options);
