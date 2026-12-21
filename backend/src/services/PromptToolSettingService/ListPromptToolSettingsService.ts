import PromptToolSetting from "../../models/PromptToolSetting";
import Prompt from "../../models/Prompt";
import AppError from "../../errors/AppError";
import { resolveToolSelection } from "./ToolPolicy";

interface ListPromptToolSettingsRequest {
  companyId: number;
  promptId?: number | null;
  surface?: "text" | "hub" | "voice";
}

const ListPromptToolSettingsService = async ({
  companyId,
  promptId,
  surface = "text"
}: ListPromptToolSettingsRequest): Promise<string[] | null> => {
  if (!Number.isSafeInteger(companyId) || companyId < 1) throw new AppError("Empresa inválida.", 403);
  const normalizedPromptId = promptId ?? null;
  let mode: unknown;
  if (normalizedPromptId !== null) {
    if (!Number.isSafeInteger(normalizedPromptId) || normalizedPromptId < 1) throw new AppError("Agente inválido.", 404);
    const agent = await Prompt.findOne({ where: { id: normalizedPromptId, companyId }, attributes: ["id", "config"] });
    if (!agent) throw new AppError("Agente não encontrado nesta empresa.", 404);
    mode = agent.config?.toolPermissionMode;
  }

  const toolNames = await PromptToolSetting.findAll({
    where: {
      companyId,
      promptId: normalizedPromptId,
      enabled: true
    },
    order: [["toolName", "ASC"]]
  });

  let companyTools: string[] = [];
  if (mode === "inherit" || (mode == null && surface === "text" && !toolNames.length && normalizedPromptId !== null)) {
    const fallbackTools = await PromptToolSetting.findAll({
      where: {
        companyId,
        promptId: null,
        enabled: true
      },
      order: [["toolName", "ASC"]]
    });

    companyTools = fallbackTools.map(tool => tool.toolName);
  }
  return resolveToolSelection(mode, toolNames.map(tool => tool.toolName), companyTools, surface);
};

export default ListPromptToolSettingsService;
