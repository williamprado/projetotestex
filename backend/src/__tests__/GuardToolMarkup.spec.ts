import { guardToolMarkup, TOOL_MARKUP_FALLBACK } from "../helpers/guardToolMarkup";

describe("guardToolMarkup", () => {
  it.each([
    "]<]minimax[>[<tool_call>\n{\"name\":\"list_professionals\"}\n</tool_call>",
    "Vou verificar. <tool_call>{\"name\":\"get_crm_context\"}",
    "<tool_call",
    "<tool_cal",
    "<function_cal",
    "]<]minimax[>",
    "{\"name\":\"list_professionals\"}",
    "{\"name\": \"get_crm_context\"}",
    "{\"arguments\":{},\"name\":\"list_professionals\"}",
    "</tool_call>",
    "<|tool_call_begin|>conteúdo",
    "<function_call>{\"name\":\"create_contact_schedule\"}</function_call>"
  ])("replaces raw or incomplete tool markup without revealing it: %s", text => {
    expect(guardToolMarkup(text)).toBe(TOOL_MARKUP_FALLBACK);
  });

  it.each([
    "Olá! Qual dia seria melhor para você?",
    "Consultei os profissionais e encontrei Ana.",
    "Você quer agendar um horário?"
  ])("preserves normal replies: %s", text => {
    expect(guardToolMarkup(text)).toBe(text);
  });
});
