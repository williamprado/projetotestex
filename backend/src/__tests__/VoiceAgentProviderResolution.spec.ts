jest.mock("../services/AIProviderService/AIProviderService", () => ({
  resolveAIProviderConfig: jest.fn(),
  getCategoryAiChain: jest.fn()
}));
jest.mock("../services/PromptToolSettingService/ListPromptToolSettingsService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../services/AgentActionService/BuildAgentActionInstructions", () => ({ __esModule: true, default: jest.fn(() => "") }));
jest.mock("../services/CompanyKnowledgeService/CompanyKnowledgeService", () => ({ resolveAgentKnowledgeBase: jest.fn(async () => []) }));
jest.mock("../services/KnowledgeBaseService/KnowledgeBaseProcessor", () => ({ processKnowledgeBaseItems: jest.fn(async () => []) }));

import { getCategoryAiChain, resolveAIProviderConfig } from "../services/AIProviderService/AIProviderService";
import { prepareVoiceRuntime } from "../services/VoiceAgentService/VoiceContextService";

describe("voice agent provider selection", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (resolveAIProviderConfig as jest.Mock).mockResolvedValue({ provider: "openrouter", model: "vendor/model", apiKey: "secret", usageMode: "own" });
    (getCategoryAiChain as jest.Mock).mockResolvedValue([]);
  });

  it("resolves own provider and model from voice-scoped settings", async () => {
    const agent: any = { id: 12, companyId: 7, config: { voiceAgent: { aiUsageMode: "own", provider: "openrouter", model: "vendor/model" } }, knowledgeBase: [] };
    const prepared = await prepareVoiceRuntime(7, agent);

    expect(resolveAIProviderConfig).toHaveBeenCalledWith({
      companyId: 7, requestType: "external_agent", promptUsageMode: "own", provider: "openrouter", model: "vendor/model"
    });
    expect(prepared.runtime).toEqual(expect.objectContaining({ provider: "openrouter", model: "vendor/model", usageMode: "own" }));
  });

  it("preserves legacy company-default resolution when voice settings are absent", async () => {
    await prepareVoiceRuntime(7, { id: 13, companyId: 7, config: { voiceAgent: { aiUsageMode: "company_default", provider: "openai", model: "gpt-4o-mini" } }, knowledgeBase: [] });
    expect(resolveAIProviderConfig).toHaveBeenCalledWith({
      companyId: 7, requestType: "external_agent", promptUsageMode: "company_default", provider: null, model: null
    });
  });

  it("does not override the company-preferred provider when inheriting company settings", async () => {
    await prepareVoiceRuntime(7, { id: 14, companyId: 7, provider: "openai", model: "gpt-4o-mini", config: { voiceAgent: { aiUsageMode: "company_default", provider: "openai", model: "gpt-4o-mini" } }, knowledgeBase: [] });
    expect(resolveAIProviderConfig).toHaveBeenCalledWith(expect.objectContaining({
      companyId: 7, promptUsageMode: "company_default", provider: null, model: null
    }));
  });
});
