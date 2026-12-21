import Prompt from "../../models/Prompt";
import PromptToolSetting from "../../models/PromptToolSetting";
import AppError from "../../errors/AppError";

// Read-only impact report; no migration or permission change happens here.
export default async function toolPolicyImpact(companyId: number) {
  if (!Number.isSafeInteger(companyId) || companyId < 1) throw new AppError("Empresa inválida.", 403);
  const [total, agents] = await Promise.all([
    Prompt.count({ where: { companyId } }),
    Prompt.findAll({ where: { companyId }, attributes: ["id", "name", "config"],
      include: [{ model: PromptToolSetting, as: "toolSettings", required: false, where: { companyId, enabled: true } }],
      limit: 200, order: [["id", "ASC"]] })
  ]);
  return { companyId, total, complete: total <= 200, readOnly: true,
    agents: agents.map(agent => ({ id: agent.id, name: agent.name,
      mode: agent.config?.toolPermissionMode || "legacy",
      selected: (agent.toolSettings || []).map(tool => tool.toolName),
      reviewRequired: !["explicit", "inherit"].includes(agent.config?.toolPermissionMode) })) };
}
