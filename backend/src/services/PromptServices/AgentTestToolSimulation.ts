import { FunctionDeclaration } from "@google/generative-ai";
import { AI_TOOL_CATALOG, AiToolSpec } from "../IntegrationsServices/AiToolCatalog";
import {
  buildGeminiToolDeclarationsFromCatalog,
  buildOpenAiToolDeclarationsFromCatalog,
  OpenAiToolDeclaration
} from "../IntegrationsServices/AiToolGenerators";

export type AgentTestToolProvider = "openai" | "openrouter" | "qwen" | "groq" | "nvidia" | "gemini";
export type AgentTestToolProposal = {
  name: string;
  args: Record<string, unknown>;
  status: "proposed_not_executed";
};

const MAX_TEST_TOOL_PROPOSALS = 3;
export const MAX_AGENT_TEST_TOOLS = 30;
const TOOL_NAME_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;
const SENSITIVE_ARGUMENT_KEY = /token|secret|password|authorization|api.?key|email|phone|mobile|number|cpf|document|address|contact|message|text|body|header|name/i;

export const getAgentTestToolCoverage = (allowedTools: string[], provider: string) => {
  const selected = new Set(allowedTools.filter(name => TOOL_NAME_PATTERN.test(name)));
  const providerSupported = ["openai", "openrouter", "qwen", "groq", "nvidia", "gemini"].includes(provider);
  const catalogProvider = provider === "gemini" ? "gemini" : "openai";
  const eligible = AI_TOOL_CATALOG.filter(tool => selected.has(tool.name) && providerSupported && tool.providers.includes(catalogProvider));
  const eligibleNames = new Set<string>(eligible.map(tool => tool.name));
  return {
    tools: eligible.slice(0, MAX_AGENT_TEST_TOOLS),
    omittedByLimit: eligible.slice(MAX_AGENT_TEST_TOOLS).map(tool => tool.name),
    unavailable: Array.from(selected).filter(name => !eligibleNames.has(name))
  };
};

export const selectAgentTestTools = (allowedTools: string[], provider: string): AiToolSpec[] =>
  getAgentTestToolCoverage(allowedTools, provider).tools;

export const presentAgentTestToolCoverage = (coverage: ReturnType<typeof getAgentTestToolCoverage>, routedToSubagent: boolean) =>
  routedToSubagent
    ? { routedToSubagent: true, included: [] as string[], omittedByLimit: [] as string[], unavailable: [] as string[] }
    : { routedToSubagent: false, included: coverage.tools.map(tool => tool.name), omittedByLimit: coverage.omittedByLimit, unavailable: coverage.unavailable };

export function buildAgentTestToolDeclarations(provider: "gemini", names: Set<string>): FunctionDeclaration[];
export function buildAgentTestToolDeclarations(
  provider: Exclude<AgentTestToolProvider, "gemini">,
  names: Set<string>
): OpenAiToolDeclaration[];
export function buildAgentTestToolDeclarations(
  provider: AgentTestToolProvider,
  names: Set<string>
): FunctionDeclaration[] | OpenAiToolDeclaration[] {
  return provider === "gemini"
    ? buildGeminiToolDeclarationsFromCatalog().filter(declaration => names.has(declaration.name || ""))
    : buildOpenAiToolDeclarationsFromCatalog().filter(declaration => names.has(declaration.function.name));
}

const sanitizeValue = (value: unknown, depth = 0): unknown => {
  if (typeof value === "string") return value.slice(0, 300);
  if (value === null || typeof value === "number" || typeof value === "boolean") return value;
  if (depth >= 4) return "[limite de profundidade]";
  if (Array.isArray(value)) return value.slice(0, 10).map(item => sanitizeValue(item, depth + 1));
  if (typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).slice(0, 20).map(([key, nested]) => [
      key,
      SENSITIVE_ARGUMENT_KEY.test(key) ? "[redigido]" : sanitizeValue(nested, depth + 1)
    ]));
  }
  return String(value).slice(0, 100);
};

export const normalizeAgentTestToolProposals = (
  calls: Array<{ name?: string; args?: unknown }>,
  allowedNames: Set<string>
): AgentTestToolProposal[] => calls.slice(0, MAX_TEST_TOOL_PROPOSALS).flatMap(call => {
  const name = String(call?.name || "");
  if (!allowedNames.has(name)) return [];
  let args: Record<string, unknown> = {};
  if (typeof call.args === "string") {
    if (call.args.length > 8192) return [];
    try {
      const parsed = JSON.parse(call.args);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
      args = parsed;
    } catch { return []; }
  } else if (call.args && typeof call.args === "object" && !Array.isArray(call.args)) {
    args = call.args as Record<string, unknown>;
  } else if (call.args !== undefined) {
    return [];
  }
  let safeArgs = sanitizeValue(args) as Record<string, unknown>;
  try {
    if (JSON.stringify(safeArgs).length > 5000) safeArgs = { notice: "Argumentos extensos omitidos da prévia." };
  } catch {
    safeArgs = { notice: "Argumentos omitidos da prévia." };
  }
  return [{ name, args: safeArgs, status: "proposed_not_executed" }];
});
