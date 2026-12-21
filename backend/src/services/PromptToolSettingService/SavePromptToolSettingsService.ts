import PromptToolSetting from "../../models/PromptToolSetting";
import Prompt from "../../models/Prompt";
import sequelize from "../../database";
import { Transaction } from "sequelize";
import AppError from "../../errors/AppError";
import { validateToolSelection } from "./ToolPolicy";

interface SavePromptToolSettingsRequest {
  companyId: number;
  promptId?: number | null;
  toolsEnabled?: string[] | null;
  transaction?: Transaction;
  permissionMode?: "explicit" | "inherit";
}

const SavePromptToolSettingsService = async ({
  companyId,
  promptId,
  toolsEnabled,
  transaction,
  permissionMode
}: SavePromptToolSettingsRequest): Promise<void> => {
  if (typeof toolsEnabled === "undefined") {
    return;
  }

  const normalizedPromptId = promptId ?? null;
  if (!Number.isSafeInteger(companyId) || companyId < 1) throw new AppError("Empresa inválida.", 403);
  const uniqueTools = validateToolSelection(toolsEnabled);
  const save = async (tx: Transaction) => {
    if (normalizedPromptId !== null) {
      const prompt = await Prompt.findOne({ where: { id: normalizedPromptId, companyId }, transaction: tx, lock: tx.LOCK.UPDATE });
      if (!prompt) throw new AppError("Agente não encontrado nesta empresa.", 404);
      if (permissionMode) await prompt.update({ config: { ...(prompt.config || {}), toolPermissionMode: permissionMode } }, { transaction: tx });
    }

    await PromptToolSetting.destroy({
      where: {
        companyId,
        promptId: normalizedPromptId
      },
      transaction: tx
    });

    if (uniqueTools.length === 0) {
      return;
    }

    await PromptToolSetting.bulkCreate(
      uniqueTools.map(toolName => ({
        companyId,
        promptId: normalizedPromptId,
        toolName,
        enabled: true
      })),
      { transaction: tx }
    );
  };
  if (transaction) await save(transaction);
  else await sequelize.transaction(save);
};

export default SavePromptToolSettingsService;
