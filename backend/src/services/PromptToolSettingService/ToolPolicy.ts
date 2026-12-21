import AppError from "../../errors/AppError";
import { AI_TOOL_CATALOG } from "../IntegrationsServices/AiToolCatalog";

export const LEGACY_ESSENTIAL_TOOLS = ["format_message", "execute_command", "like_message"];
const catalog = new Set<string>(AI_TOOL_CATALOG.map(tool => tool.name));

export function validateToolSelection(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > catalog.size || value.some(
    tool => typeof tool !== "string" || !catalog.has(tool)
  )) throw new AppError("Seleção de ferramentas inválida.", 400);
  return [...new Set<string>(value)];
}

// Absent mode is legacy; unrelated saves must not silently change permissions.
export function policyConfig(config: any, previous: any = {}, creating = false): any {
  if (config !== undefined && (!config || typeof config !== "object" || Array.isArray(config)))
    throw new AppError("Configuração do agente inválida.", 400);
  const result = { ...(config === undefined ? previous : config) };
  const mode = config?.toolPermissionMode ?? previous?.toolPermissionMode;
  if (mode !== undefined && mode !== "explicit" && mode !== "inherit")
    throw new AppError("Modo de permissão de ferramentas inválido.", 400);
  if (mode !== undefined) result.toolPermissionMode = mode;
  else if (creating) result.toolPermissionMode = "explicit";
  return result;
}

export function resolveToolSelection(mode: unknown, selected: string[], companyTools: string[], surface = "text"): string[] | null {
  if (mode === "explicit") return selected.filter(name => catalog.has(name));
  if (mode === "inherit") return companyTools.filter(name => catalog.has(name));
  if (mode !== undefined && mode !== null) return [];
  if (surface !== "text") return selected;
  const legacy = selected.length ? selected : companyTools;
  return legacy.length ? [...new Set([...legacy, ...LEGACY_ESSENTIAL_TOOLS])] : null;
}

export const permitsTool = (selection: string[] | null, name: string) => selection === null || selection.includes(name);
