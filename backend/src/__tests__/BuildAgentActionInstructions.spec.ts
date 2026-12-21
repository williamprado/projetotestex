jest.mock("../services/AgentActionService/ExecuteAgentActionService", () => ({
  isAgentActionName: (name: string) => name === "list_professionals" || name === "get_crm_context"
}));
import buildAgentActionInstructions from "../services/AgentActionService/BuildAgentActionInstructions";

describe("instruções de ações por canal", () => {
  it("inclui no chat somente ferramentas habilitadas e distingue mensagem programada de compromisso", () => {
    const text = buildAgentActionInstructions(["send_product", "create_contact_schedule"], "chat");
    expect(text).toContain("send_product");
    expect(text).toContain("productId");
    expect(text).toContain("datetime e message");
    expect(text).toContain("não reserva consulta");
    expect(text).not.toContain("update_contact_info");
    expect(buildAgentActionInstructions([], "chat")).toBe("");
  });

  it("mantém contrato separado de compromisso na voz e não amplia ações do Hub", () => {
    expect(buildAgentActionInstructions(["create_contact_schedule"], "voice")).toContain("appointment");
    expect(buildAgentActionInstructions(["send_product", "create_contact_schedule"], "hub")).toBe("");
  });
});
