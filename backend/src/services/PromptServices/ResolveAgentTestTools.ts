import AppError from "../../errors/AppError";
import PromptToolSetting from "../../models/PromptToolSetting";
import ListPromptToolSettingsService from "../PromptToolSettingService/ListPromptToolSettingsService";
import { resolveToolSelection, validateToolSelection } from "../PromptToolSettingService/ToolPolicy";

export const resolveAgentTestTools = async (companyId: number, promptId: number | null, mode: unknown, allowedTools?: string[], modeProvided = false): Promise<string[] | null> => {
  if (mode !== undefined && mode !== null && mode !== "explicit" && mode !== "inherit") throw new AppError("Modo de permissão de ferramentas inválido.", 400);
  if (allowedTools === undefined && promptId && !modeProvided) return ListPromptToolSettingsService({ companyId, promptId, surface: "text" });
  const selected = allowedTools === undefined && promptId && mode !== "inherit"
    ? (await PromptToolSetting.findAll({ where: { companyId, promptId, enabled: true }, attributes: ["toolName"] })).map(tool => tool.toolName)
    : validateToolSelection(allowedTools ?? []);
  const companyTools = mode === "inherit" || (mode == null && !selected.length)
    ? (await PromptToolSetting.findAll({ where: { companyId, promptId: null, enabled: true }, attributes: ["toolName"] })).map(tool => tool.toolName)
    : [];
  return resolveToolSelection(mode, selected, companyTools, "text");
};
