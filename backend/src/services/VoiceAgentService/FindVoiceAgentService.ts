import { Transaction } from "sequelize";
import Prompt from "../../models/Prompt";

interface FindVoiceAgentOptions {
  activeOnly?: boolean;
  transaction?: Transaction;
}

export const isVoiceCapableAgent = (agent: any): boolean =>
  agent?.templateKey === "voice_agent" || agent?.config?.capabilities?.voice === true;

/** Tenant-scoped compatibility resolver for legacy voice-agent prompts. */
const FindVoiceAgentService = async (
  companyId: number,
  agentId: number,
  options: FindVoiceAgentOptions = {}
) => {
  if (!Number.isSafeInteger(Number(companyId)) || Number(companyId) <= 0 ||
      !Number.isSafeInteger(Number(agentId)) || Number(agentId) <= 0) return null;

  const agent = await Prompt.findOne({
    where: { id: Number(agentId), companyId: Number(companyId) },
    transaction: options.transaction
  });
  if (!isVoiceCapableAgent(agent) || (options.activeOnly && agent.config?.voiceAgent?.active === false)) return null;
  return agent;
};

export default FindVoiceAgentService;
