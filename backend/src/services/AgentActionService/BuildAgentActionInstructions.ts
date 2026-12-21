import { AI_TOOL_CATALOG } from "../IntegrationsServices/AiToolCatalog";
import { isAgentActionName } from "./ExecuteAgentActionService";

export type AgentInstructionSurface = "hub" | "voice" | "chat";

const buildAgentActionInstructions = (toolNames: string[], surface: AgentInstructionSurface): string => {
  const enabled = new Set(toolNames);
  const actions = AI_TOOL_CATALOG.filter(tool =>
    enabled.has(tool.name) && (surface === "chat" || isAgentActionName(tool.name) || (surface === "voice" && tool.name === "create_contact_schedule"))
  );
  if (!actions.length) return "";

  const descriptions = actions.map(tool => {
    if (surface === "voice" && tool.name === "create_contact_schedule") {
      return "- create_contact_schedule (compromisso real): quando a empresa solicitar um agendamento e os dados estiverem confirmados, retorne appointment com title, startDatetime (ISO 8601 com fuso), durationMinutes e scheduleId; inclua description, contactId/leadName/leadPhone quando disponíveis. Não invente agenda ou horário. O servidor gera a chave de idempotência a partir dos argumentos e evita duplicar o mesmo pedido.";
    }
    return `- ${tool.name}: ${tool.description} ${tool.whenToUse} ${tool.howToUse}`;
  }).join("\n");
  if (surface === "voice") {
    return [
      "AÇÕES AUTORIZADAS PARA ESTA CHAMADA:",
      "Use somente as ações listadas abaixo. Para CRM e consultas, devolva crm como {\"toolName\":\"nome_da_ação\",\"args\":{...}}. Para criar um compromisso real, use o campo raiz appointment com os dados indicados. Não diga que concluiu uma ação sem resultado confirmado.",
      descriptions
    ].join("\n");
  }

  return [
    "AÇÕES AUTORIZADAS NESTE CANAL:",
    "Use somente as ferramentas habilitadas abaixo quando forem relevantes. Confirme os dados obrigatórios e a intenção antes de mutações; o servidor revalida cada execução. Não afirme que uma ação foi concluída sem resultado confirmado.",
    descriptions
  ].join("\n");
};

export default buildAgentActionInstructions;
