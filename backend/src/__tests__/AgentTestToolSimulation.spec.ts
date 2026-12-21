import {
  buildAgentTestToolDeclarations,
  normalizeAgentTestToolProposals,
  selectAgentTestTools,
  getAgentTestToolCoverage,
  presentAgentTestToolCoverage,
  MAX_AGENT_TEST_TOOLS
} from "../services/PromptServices/AgentTestToolSimulation";
import { AI_TOOL_CATALOG } from "../services/IntegrationsServices/AiToolCatalog";

describe("agent test tool simulation", () => {
  it("reports provider omissions and separates tools omitted by the limit", () => {
    const names = AI_TOOL_CATALOG.map(tool => tool.name);
    const coverage = getAgentTestToolCoverage([...names, "unknown_tool"], "openai");
    expect(coverage.tools.length).toBeLessThanOrEqual(MAX_AGENT_TEST_TOOLS);
    expect(coverage.unavailable).toContain("unknown_tool");
    const eligible = AI_TOOL_CATALOG.filter(tool => tool.providers.includes("openai"));
    expect(coverage.omittedByLimit).toEqual(eligible.slice(MAX_AGENT_TEST_TOOLS).map(tool => tool.name));
    expect(getAgentTestToolCoverage(["send_product"], "claude").unavailable).toEqual(["send_product"]);
    expect(getAgentTestToolCoverage([], "openai")).toEqual({ tools: [], omittedByLimit: [], unavailable: [] });
    expect(presentAgentTestToolCoverage(coverage, true)).toEqual({ routedToSubagent: true, included: [], omittedByLimit: [], unavailable: [] });
    expect(presentAgentTestToolCoverage(coverage, false).included).toEqual(coverage.tools.map(tool => tool.name));
  });
  it("offers only selected tools supported by the provider", () => {
    const selected = selectAgentTestTools(["get_company_schedule", "create_contact_schedule", "unknown"], "openai");
    const names = new Set(selected.map(tool => tool.name));
    expect(names).toEqual(new Set(["get_company_schedule", "create_contact_schedule"]));
    expect(buildAgentTestToolDeclarations("openai", names)).toHaveLength(2);
    expect(selectAgentTestTools(["list_professionals"], "openrouter")).toHaveLength(1);
    expect(selectAgentTestTools(["list_professionals"], "groq")).toHaveLength(1);
    expect(selectAgentTestTools(["list_professionals"], "nvidia")).toHaveLength(1);
    const geminiTools = selectAgentTestTools(["get_company_schedule"], "gemini");
    expect(geminiTools).toHaveLength(1);
    const geminiDeclarations = buildAgentTestToolDeclarations("gemini", new Set(geminiTools.map(tool => tool.name)));
    expect(geminiDeclarations[0]).toHaveProperty("name", "get_company_schedule");
    expect(geminiDeclarations[0]).not.toHaveProperty("function");
    expect(selectAgentTestTools(["list_professionals"], "claude")).toHaveLength(0);
  });

  it("limits proposals and redacts personal or secret values, including nested fields", () => {
    const allowed = new Set(["update_contact_info"]);
    const proposals = normalizeAgentTestToolProposals([
      { name: "update_contact_info", args: JSON.stringify({ name: "Ana", email: "ana@example.com", extra_info: { phone: "5511999999999", city: "Recife" }, token: "secret" }) },
      { name: "not_selected", args: "{}" },
      { name: "update_contact_info", args: "{}" },
      { name: "update_contact_info", args: "{}" },
      { name: "update_contact_info", args: "{}" }
    ], allowed);
    // O limite é aplicado às três primeiras chamadas recebidas; uma delas não é autorizada.
    expect(proposals).toHaveLength(2);
    expect(proposals[0].status).toBe("proposed_not_executed");
    expect(JSON.stringify(proposals[0].args)).not.toContain("ana@example.com");
    expect(JSON.stringify(proposals[0].args)).not.toContain("5511999999999");
    expect(JSON.stringify(proposals[0].args)).not.toContain("secret");
    expect(proposals[0].args.extra_info).toEqual({ phone: "[redigido]", city: "Recife" });
  });

  it("drops malformed or oversized JSON arguments instead of failing the test", () => {
    const allowed = new Set(["send_product"]);
    expect(normalizeAgentTestToolProposals([
      { name: "send_product", args: "null" },
      { name: "send_product", args: "[]" },
      { name: "send_product", args: null },
      { name: "send_product", args: "x".repeat(8193) },
      { name: "send_product", args: "{bad json" }
    ], allowed)).toEqual([]);
  });
});
