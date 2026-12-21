jest.mock("../models/PromptToolSetting", () => ({ __esModule: true, default: { findAll: jest.fn() } }));
jest.mock("../services/PromptToolSettingService/ListPromptToolSettingsService", () => ({ __esModule: true, default: jest.fn() }));
import PromptToolSetting from "../models/PromptToolSetting";
import listSaved from "../services/PromptToolSettingService/ListPromptToolSettingsService";
import { resolveAgentTestTools } from "../services/PromptServices/ResolveAgentTestTools";
import { resolveToolSelection, validateToolSelection } from "../services/PromptToolSettingService/ToolPolicy";
import { selectAgentTestTools } from "../services/PromptServices/AgentTestToolSimulation";

describe("política de ferramentas no teste do agente", () => {
  it("consulta a política salva com escopo da empresa quando a seleção é omitida, distinguindo lista vazia", async () => {
    (listSaved as jest.Mock).mockResolvedValue(["send_product"]);
    expect(await resolveAgentTestTools(7, 42, undefined)).toEqual(["send_product"]);
    expect(listSaved).toHaveBeenCalledWith({ companyId: 7, promptId: 42, surface: "text" });
    expect(await resolveAgentTestTools(7, 42, "explicit", [])).toEqual([]);
  });

  it("busca defaults apenas da empresa autenticada para seleção herdada", async () => {
    (PromptToolSetting.findAll as jest.Mock).mockResolvedValue([{ toolName: "get_company_schedule" }]);
    expect(await resolveAgentTestTools(8, 42, "inherit", ["send_product"])).toEqual(["get_company_schedule"]);
    expect(PromptToolSetting.findAll).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId: 8, promptId: null, enabled: true } }));
    expect(await resolveAgentTestTools(8, 42, "inherit", undefined, true)).toEqual(["get_company_schedule"]);
  });
  it("usa a seleção do rascunho no modo explícito, inclusive seleção vazia", () => {
    expect(resolveToolSelection("explicit", validateToolSelection(["send_product"]), ["get_company_schedule"])).toEqual(["send_product"]);
    expect(resolveToolSelection("explicit", [], ["send_product"])).toEqual([]);
  });

  it("usa somente ferramentas da empresa no modo herdado", () => {
    expect(resolveToolSelection("inherit", ["send_product"], ["get_company_schedule"])).toEqual(["get_company_schedule"]);
    expect(resolveToolSelection("inherit", ["send_product"], [])).toEqual([]);
  });

  it("preserva seleção legada e limita declaração ao provedor", () => {
    const effective = resolveToolSelection(undefined, ["send_product"], [], "text");
    expect(effective).toContain("send_product");
    expect(selectAgentTestTools(effective || [], "openai").map(tool => tool.name)).toContain("send_product");
    expect(resolveToolSelection(undefined, [], [], "text")).toBeNull();
  });
});
