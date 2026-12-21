import { Op, fn, col, literal } from "sequelize";
import CrmLead from "../../models/CrmLead";
import Opportunity from "../../models/Opportunity";
import Pipeline from "../../models/Pipeline";
import PipelineStage from "../../models/PipelineStage";
import Ticket from "../../models/Ticket";
import User from "../../models/User";
import Queue from "../../models/Queue";
import Campaign from "../../models/Campaign";
import CampaignShipping from "../../models/CampaignShipping";
import Contact from "../../models/Contact";
import ContactList from "../../models/ContactList";
import ContactListItem from "../../models/ContactListItem";
import Tag from "../../models/Tag";
import Whatsapp from "../../models/Whatsapp";
import {
  saveMemory,
  searchMemories
} from "./AiCopilotMemoryService";
import { proposeAction, type CopilotActionType } from "./AiCopilotActionService";
import Prompt from "../../models/Prompt";
import PromptChannelBinding from "../../models/PromptChannelBinding";
import UserSchedule from "../../models/UserSchedule";
import Appointment from "../../models/Appointment";
import FollowUpCampaign from "../../models/FollowUpCampaign";
import FollowUpStage from "../../models/FollowUpStage";
import { getAiFollowUpOverview } from "../AiFollowUpService/AiFollowUpOverviewService";
import AiFollowUpTask from "../../models/AiFollowUpTask";
import { getCompanyTimezone } from "../../helpers/GetCompanyTimezone";
import {
  getFinanceSnapshot,
  listInvoices,
  searchClients
} from "../GestorFinancasIaService/GestorFinancasActionService";

// Status de leads mapeados (suporte a legado inglês + português) — mesmo padrão do CrmAiController
const ACTIVE_STATUSES = ["novo", "new", "contactado", "qualificado", "reuniao_agendada", "nao_qualificado"];
const CONVERTED_STATUSES = ["convertido", "won", "converted"];
const LOST_STATUSES = ["perdido", "lost"];

export interface CopilotToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, any>;
    required?: string[];
  };
}

// Definições em JSON Schema — formato neutro, convertido por provedor no chat service.
// Todas as tools são READ-ONLY: o Copiloto Fase 1 consulta, não altera dados.
export const COPILOT_TOOLS: CopilotToolDefinition[] = [
  {
    name: "get_crm_overview",
    description:
      "Retorna visão geral do CRM da empresa: total de leads, ativos, convertidos, perdidos, valor em pipeline, valor convertido, taxa de conversão, leads com SLA atrasado e distribuição por estágio do funil.",
    parameters: { type: "object", properties: {} }
  },
  {
    name: "get_stale_leads",
    description:
      "Lista os leads ativos mais tempo sem atualização (esfriando), com nome, valor, estágio e dias parados. Use para priorizar follow-ups.",
    parameters: {
      type: "object",
      properties: {
        days: { type: ["number", "string"], description: "Mínimo de dias sem atualização (padrão 3)" },
        limit: { type: ["number", "string"], description: "Quantidade máxima de leads (padrão 10, máximo 25)" }
      }
    }
  },
  {
    name: "get_ticket_stats",
    description:
      "Estatísticas de atendimento: tickets abertos/pendentes/resolvidos no período, tickets aguardando agora, e distribuição por fila/departamento.",
    parameters: {
      type: "object",
      properties: {
        days: { type: ["number", "string"], description: "Período em dias para tickets criados (padrão 7)" }
      }
    }
  },
  {
    name: "get_attendant_performance",
    description:
      "Desempenho dos atendentes no período: tickets resolvidos e tickets em aberto por atendente.",
    parameters: {
      type: "object",
      properties: {
        days: { type: ["number", "string"], description: "Período em dias (padrão 7)" }
      }
    }
  },
  {
    name: "get_campaign_stats",
    description:
      "Resultados das campanhas de disparo mais recentes: status, mensagens entregues, falhas e confirmações.",
    parameters: {
      type: "object",
      properties: {
        limit: { type: ["number", "string"], description: "Quantidade de campanhas (padrão 5, máximo 15)" }
      }
    }
  },
  {
    name: "search_leads",
    description:
      "Busca leads pelo nome (busca parcial, sem diferenciar maiúsculas). Retorna id, nome, status, valor, estágio e última atualização.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Texto a buscar no nome do lead" },
        limit: { type: ["number", "string"], description: "Quantidade máxima (padrão 10, máximo 25)" }
      },
      required: ["query"]
    }
  },
  {
    name: "get_users",
    description:
      "Lista os usuários/atendentes da empresa com seus IDs. Use antes de propor atribuir um ticket ou definir responsável de tarefa.",
    parameters: { type: "object", properties: {} }
  },
  {
    name: "get_open_tickets",
    description:
      "Lista os atendimentos (tickets) abertos e pendentes agora, com ID, contato, fila, atendente e última mensagem. Use para identificar tickets que precisam de atenção ou redistribuição.",
    parameters: {
      type: "object",
      properties: {
        limit: { type: ["number", "string"], description: "Quantidade máxima (padrão 15, máximo 30)" }
      }
    }
  },
  {
    name: "get_contact_lists",
    description:
      "Lista as listas de contatos da empresa (usadas em campanhas), com ID, nome e quantidade de contatos. Use antes de propor criar campanha.",
    parameters: { type: "object", properties: {} }
  },
  {
    name: "get_pipeline_stages",
    description:
      "Lista todos os funis (pipelines) da empresa com seus estágios e IDs. Use SEMPRE antes de propor mover um lead, para obter o stageId correto do estágio de destino.",
    parameters: { type: "object", properties: {} }
  },
  {
    name: "get_kanban_opportunities",
    description:
      "Oportunidades do Kanban de CRM: total em aberto, ganhas e perdidas, valor somado, distribuição por funil e estágio e as maiores em aberto. É ESTA a ferramenta para 'quantas oportunidades tenho no Kanban', 'como está meu funil' e 'quanto tem em negociação'. Não confunda com get_crm_overview (cadastro de leads) nem com get_ticket_stats (conversas de atendimento): são três números diferentes.",
    parameters: {
      type: "object",
      properties: {
        days: {
          type: "number",
          description:
            "Recorte de período em dias pela data de criação da oportunidade. Omita para considerar todas."
        },
        pipelineId: {
          type: "number",
          description: "Limita a um funil específico. Omita para todos."
        }
      }
    }
  },
  {
    name: "get_whatsapps",
    description:
      "Lista as conexões de WhatsApp da empresa (ID, nome, status). Use só se o usuário nomear uma conexão para a campanha — normalmente a conexão é escolhida pelo usuário no card de confirmação.",
    parameters: { type: "object", properties: {} }
  },
  {
    name: "propose_move_lead",
    description:
      "PROPÕE mover um lead para outro estágio do funil (cria o card no Kanban se ele ainda não existir). Use leadId real (de get_stale_leads/search_leads/propose_create_lead) e stageId real (de get_pipeline_stages) — nunca invente IDs.",
    parameters: {
      type: "object",
      properties: {
        leadId: { type: ["number", "string"], description: "ID do lead" },
        stageId: { type: ["number", "string"], description: "ID do estágio de destino" }
      },
      required: ["leadId", "stageId"]
    }
  },
  {
    name: "propose_add_lead_note",
    description:
      "PROPÕE adicionar uma nota a um lead. A ação fica pendente até o usuário aprovar na tela.",
    parameters: {
      type: "object",
      properties: {
        leadId: { type: ["number", "string"], description: "ID do lead" },
        note: { type: "string", description: "Texto da nota" }
      },
      required: ["leadId", "note"]
    }
  },
  {
    name: "propose_mark_lead_won",
    description:
      "PROPÕE marcar um lead como GANHO/convertido. A ação fica pendente até o usuário aprovar na tela.",
    parameters: {
      type: "object",
      properties: {
        leadId: { type: ["number", "string"], description: "ID do lead" }
      },
      required: ["leadId"]
    }
  },
  {
    name: "propose_mark_lead_lost",
    description:
      "PROPÕE marcar um lead como PERDIDO. A ação fica pendente até o usuário aprovar na tela.",
    parameters: {
      type: "object",
      properties: {
        leadId: { type: ["number", "string"], description: "ID do lead" },
        reason: { type: "string", description: "Motivo da perda (opcional)" }
      },
      required: ["leadId"]
    }
  },
  {
    name: "get_tags",
    description:
      "Lista as etiquetas (tags) da empresa com IDs e cores. Use antes de propor automações que adicionam/removem etiquetas.",
    parameters: { type: "object", properties: {} }
  },
  {
    name: "propose_create_tag",
    description:
      "PROPÕE criar uma etiqueta (tag) nova. Fica pendente até aprovação (ou executa direto no modo autônomo).",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nome da etiqueta" },
        color: { type: "string", description: "Cor hex #RRGGBB (opcional)" }
      },
      required: ["name"]
    }
  },
  {
    name: "propose_create_pipeline",
    description:
      "PROPÕE criar um funil (pipeline) novo com seus estágios em ordem. Fica pendente até o usuário aprovar.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nome do funil" },
        stages: {
          type: "array",
          items: { type: "string" },
          description: "Nomes dos estágios em ordem (2 a 12)"
        }
      },
      required: ["name", "stages"]
    }
  },
  {
    name: "propose_create_automation",
    description:
      "PROPÕE criar uma automação (criada DESATIVADA para revisão na tela de Automações). Gatilhos: crm_stage (lead entra em estágio — triggerConfig.stageId), kanban_stage, kanban_time, no_response, birthday. Ações: send_message (actionConfig.message), add_tag/remove_tag (actionConfig.tagId — use get_tags), move_lead (actionConfig.stageId), create_task (actionConfig.title).",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nome da automação" },
        description: { type: "string", description: "O que ela faz (opcional)" },
        triggerType: {
          type: "string",
          description: "crm_stage | kanban_stage | kanban_time | no_response | birthday"
        },
        triggerConfig: {
          type: "object",
          description: "Configuração do gatilho, ex.: {\"stageId\": 12}"
        },
        actions: {
          type: "array",
          description:
            "Lista de ações em ordem: [{\"actionType\":\"send_message\",\"actionConfig\":{\"message\":\"...\"},\"delayMinutes\":0}]",
          items: { type: "object" }
        }
      },
      required: ["name", "triggerType", "actions"]
    }
  },
  {
    name: "propose_create_campaign_from_stage",
    description:
      "PROPÕE criar uma campanha de disparo para TODOS os leads de um estágio do funil: gera a lista de contatos automaticamente a partir dos leads (com telefone) e cria a campanha com a mensagem informada. Use get_pipeline_stages para o stageId. Escreva você mesmo a copy da mensagem, personalizada ao contexto. NÃO invente conexão nem data: a CONEXÃO (número de WhatsApp) e o AGENDAMENTO são escolhidos pelo usuário no card de confirmação. Só preencha whatsappId/scheduledAt se o usuário já tiver dito explicitamente.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nome da campanha" },
        message: { type: "string", description: "Copy da mensagem do disparo" },
        stageId: { type: ["number", "string"], description: "ID do estágio de origem dos leads" },
        whatsappId: {
          type: ["number", "string"],
          description: "ID da conexão de WhatsApp (opcional — o usuário escolhe no card). Use get_whatsapps só se o usuário nomear a conexão."
        },
        scheduledAt: {
          type: "string",
          description: "Data/hora ISO do disparo (opcional — o usuário escolhe no card)"
        }
      },
      required: ["name", "message", "stageId"]
    }
  },
  {
    name: "propose_create_routine",
    description:
      "PROPÕE criar uma rotina agendada do Copiloto (relatório recorrente que a IA monta e entrega). Templates: morning_briefing, eod_summary, weekly_summary ou custom (com prompt próprio).",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nome da rotina" },
        template: {
          type: "string",
          description: "morning_briefing | eod_summary | weekly_summary | custom"
        },
        prompt: {
          type: "string",
          description: "Prompt da rotina (obrigatório quando template=custom)"
        },
        time: { type: "string", description: "Horário HH:MM (Brasília)" },
        frequency: { type: "string", description: "daily | weekdays | weekly" },
        weekday: { type: ["number", "string"], description: "0-6 (obrigatório se weekly)" },
        deliveryChannel: { type: "string", description: "whatsapp | none" },
        whatsappNumber: {
          type: "string",
          description: "Número com DDI (obrigatório se deliveryChannel=whatsapp)"
        }
      },
      required: ["name", "template", "time", "frequency", "deliveryChannel"]
    }
  },
  {
    name: "propose_send_whatsapp_message",
    description:
      "PROPÕE enviar uma mensagem de WhatsApp para um número (cliente/lead). Fica pendente até o usuário aprovar — nunca é enviada direto. Escreva você a copy da mensagem, personalizada ao contexto.",
    parameters: {
      type: "object",
      properties: {
        number: { type: "string", description: "Número com DDI+DDD (ex: 5577988272902)" },
        whatsappId: {
          type: ["number", "string"],
          description: "Conexão de envio (get_whatsapps). Opcional: sem ela sai pela conexão padrão."
        },
        message: { type: "string", description: "Texto da mensagem a enviar" }
      },
      required: ["number", "message"]
    }
  },
  {
    name: "propose_update_lead",
    description:
      "PROPÕE atualizar campos do card de um lead (preencher informações). Campos aceitos em fields: value, email, phone, temperature (frio|morno|quente), companyName, position, product, source.",
    parameters: {
      type: "object",
      properties: {
        leadId: { type: ["number", "string"], description: "ID do lead" },
        fields: {
          type: "object",
          description: "Campos a atualizar, ex.: {\"temperature\":\"quente\",\"value\":5000}"
        }
      },
      required: ["leadId", "fields"]
    }
  },
  {
    name: "propose_add_mcp_server",
    description:
      "PROPÕE conectar um servidor MCP externo (integração). A aprovação exige um administrador.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nome da integração" },
        url: { type: "string", description: "URL HTTPS do servidor MCP" },
        authToken: { type: "string", description: "Token Bearer (opcional)" }
      },
      required: ["name", "url"]
    }
  },
  {
    name: "propose_create_lead",
    description:
      "PROPÕE criar um novo lead no CRM. Com stageId (get_pipeline_stages), o lead já nasce na etapa e ganha o card no Kanban; sem stageId, fica só no cadastro de leads, fora do funil.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nome do lead" },
        phone: { type: "string", description: "Telefone com DDI (opcional)" },
        email: { type: "string", description: "E-mail (opcional)" },
        notes: { type: "string", description: "Observações iniciais (opcional)" },
        source: { type: "string", description: "Origem (site, instagram, indicação...). Opcional." },
        stageId: { type: ["number", "string"], description: "Etapa do funil onde o card deve nascer (get_pipeline_stages). Opcional." }
      },
      required: ["name"]
    }
  },
  {
    name: "propose_create_task",
    description:
      "PROPÕE criar uma tarefa no quadro de tarefas da empresa. Fica pendente até o usuário aprovar na tela.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Título da tarefa" },
        description: { type: "string", description: "Descrição (opcional)" },
        priority: {
          type: "string",
          description: "Prioridade: baixa, media ou alta (opcional)"
        },
        dueDate: {
          type: "string",
          description: "Prazo no formato ISO YYYY-MM-DD (opcional)"
        },
        responsibleId: {
          type: ["number", "string"],
          description: "ID do usuário responsável (opcional — use get_users)"
        },
        leadId: { type: ["number", "string"], description: "ID do lead relacionado (opcional)" }
      },
      required: ["title"]
    }
  },
  {
    name: "propose_assign_ticket",
    description:
      "PROPÕE atribuir/transferir um atendimento (ticket) para um atendente e/ou fila. Fica pendente até o usuário aprovar. Use get_open_tickets para o ticketId e get_users para o assignUserId.",
    parameters: {
      type: "object",
      properties: {
        ticketId: { type: ["number", "string"], description: "ID do ticket" },
        assignUserId: {
          type: ["number", "string"],
          description: "ID do atendente de destino (opcional se informar queueId)"
        },
        queueId: {
          type: ["number", "string"],
          description: "ID da fila de destino (opcional se informar assignUserId)"
        }
      },
      required: ["ticketId"]
    }
  },
  {
    name: "propose_create_campaign_draft",
    description:
      "PROPÕE criar uma campanha de disparo. Use get_contact_lists para obter o contactListId. NÃO invente conexão nem data: a CONEXÃO (número de WhatsApp) e o AGENDAMENTO são escolhidos pelo usuário no card de confirmação. Só preencha whatsappId/scheduledAt se o usuário já tiver dito explicitamente.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nome da campanha" },
        message: { type: "string", description: "Mensagem principal do disparo" },
        contactListId: {
          type: ["number", "string"],
          description: "ID da lista de contatos (opcional — pode ser definida depois)"
        },
        whatsappId: {
          type: ["number", "string"],
          description: "ID da conexão de WhatsApp (opcional — o usuário escolhe no card). Use get_whatsapps só se o usuário nomear a conexão."
        },
        scheduledAt: {
          type: "string",
          description: "Data/hora ISO do disparo (opcional — o usuário escolhe no card)"
        }
      },
      required: ["name", "message"]
    }
  },
  // ===================== Superpoderes: leitura dos módulos =====================
  {
    name: "get_social_accounts",
    description:
      "Lista as contas de redes sociais conectadas (Instagram, Facebook, TikTok...) que podem receber publicações pelo módulo Postagens. Use ANTES de propose_create_social_post para obter os accountIds.",
    parameters: { type: "object", properties: {} }
  },
  {
    name: "get_ai_agents",
    description:
      "Lista os agentes de IA de atendimento da empresa (nome, canal vinculado, ativo, modelo, tamanho do prompt). Use antes de propose_update_ai_agent para achar o promptId.",
    parameters: { type: "object", properties: {} }
  },
  {
    name: "get_schedules",
    description:
      "Lista as agendas (calendários) da empresa, com o profissional responsável. Use antes de propose_create_appointment para escolher o scheduleId.",
    parameters: { type: "object", properties: {} }
  },
  {
    name: "get_appointments",
    description:
      "Lista os próximos compromissos agendados (título, data, agenda, contato). Use para checar disponibilidade ou responder sobre a agenda.",
    parameters: {
      type: "object",
      properties: {
        days: { type: "number", description: "Janela em dias a partir de hoje (padrão 7, máx 60)" },
        scheduleId: { type: ["number", "string"], description: "Filtrar por agenda (opcional)" }
      }
    }
  },
  {
    name: "get_recovery_campaigns",
    description:
      "Lista as campanhas de recuperação de venda (follow-up automático) existentes, com gatilho, público-alvo, etapas e se estão ativas.",
    parameters: { type: "object", properties: {} }
  },
  {
    name: "get_ai_followup_overview",
    description:
      "Resumo do follow-up autônomo com IA (módulo Follow-ups > IA Autônoma): se está ligado, horários de análise e disparo, tickets abertos, quantos clientes precisam de follow-up, enviados, respostas, negócios ganhos após follow-up e as últimas execuções. Use quando perguntarem sobre follow-ups automáticos, recuperação de vendas ou leads parados.",
    parameters: {
      type: "object",
      properties: {
        days: { type: "number", description: "Período em dias para as métricas (padrão 30)." },
        includePending: { type: "boolean", description: "Se true, lista até 20 follow-ups pendentes (cliente, etapa, prioridade, mensagem sugerida)." }
      }
    }
  },
  {
    name: "get_queues",
    description: "Lista as filas/departamentos de atendimento da empresa (id e nome).",
    parameters: { type: "object", properties: {} }
  },
  // ===================== Superpoderes: ações (aprovação no card) =====================
  {
    name: "propose_create_appointment",
    description:
      "Propõe criar um compromisso na Agenda da empresa (reunião, demonstração, visita). Use get_schedules para escolher a agenda; sem scheduleId, usa a agenda do gestor ou a primeira ativa. Respeita o horário de trabalho do profissional.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Título do compromisso" },
        startDatetime: { type: "string", description: "Início em ISO 8601 com fuso, ex.: 2026-09-22T14:00:00-03:00" },
        durationMinutes: { type: "number", description: "Duração em minutos (padrão 60)" },
        scheduleId: { type: ["number", "string"], description: "ID da agenda (get_schedules)" },
        contactId: { type: ["number", "string"], description: "ID do contato/lead vinculado (opcional)" },
        leadName: { type: "string", description: "Nome de quem participa (opcional)" },
        leadPhone: { type: "string", description: "Telefone de quem participa, com DDI+DDD (opcional)" },
        clientEmail: { type: "string", description: "E-mail do participante para convite (opcional)" },
        description: { type: "string", description: "Descrição/pauta (opcional)" },
        meetingLink: { type: "string", description: "Link da reunião (opcional)" }
      },
      required: ["title", "startDatetime"]
    }
  },
  {
    name: "propose_send_email",
    description:
      "Propõe enviar um e-mail pelo SMTP configurado da empresa. Escreva assunto e corpo completos (texto simples ou HTML).",
    parameters: {
      type: "object",
      properties: {
        to: { type: "string", description: "E-mail do destinatário" },
        subject: { type: "string", description: "Assunto" },
        body: { type: "string", description: "Corpo do e-mail" }
      },
      required: ["to", "subject", "body"]
    }
  },
  {
    name: "propose_send_internal_chat_message",
    description:
      "Propõe enviar uma mensagem no chat interno da empresa para um usuário/atendente (use get_users para o userId). A mensagem sai em nome do gestor que está conversando com você.",
    parameters: {
      type: "object",
      properties: {
        userId: { type: ["number", "string"], description: "ID do usuário destinatário (get_users)" },
        message: { type: "string", description: "Texto da mensagem" }
      },
      required: ["userId", "message"]
    }
  },
  {
    name: "propose_create_recovery_campaign",
    description:
      "Propõe criar uma campanha de recuperação de venda (follow-up automático em etapas pelo WhatsApp). Escreva as mensagens de cada etapa. Público: todos, por etiquetas (get_tags) ou por etapa do funil (get_pipeline_stages). Gatilho padrão: no_reply (cliente parou de responder).",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nome da campanha" },
        description: { type: "string", description: "Objetivo (opcional)" },
        whatsappId: { type: ["number", "string"], description: "Conexão de envio (get_whatsapps). Opcional." },
        targetMode: { type: "string", enum: ["all", "tags", "pipeline_stage"], description: "Público-alvo" },
        tagIds: { type: "array", items: { type: ["number", "string"] }, description: "Etiquetas, quando targetMode=tags" },
        pipelineStageId: { type: ["number", "string"], description: "Etapa do funil, quando targetMode=pipeline_stage" },
        triggerType: {
          type: "string",
          enum: ["no_reply", "time_in_crm_stage", "tag_added", "stage_change", "unread_after_hours", "message_sent"],
          description: "Gatilho de entrada na campanha"
        },
        triggerConfig: { type: "object", description: "Parâmetros do gatilho, ex.: { hours: 24 } (opcional)" },
        aiEnabled: { type: "boolean", description: "IA adapta a mensagem ao contexto do cliente" },
        recoveryInstruction: { type: "string", description: "Instrução para a IA na recuperação (opcional)" },
        stages: {
          type: "array",
          description: "Etapas em ordem: cada uma com delayMinutes (a partir da anterior) e message",
          items: {
            type: "object",
            properties: {
              title: { type: "string" },
              delayMinutes: { type: "number" },
              message: { type: "string" }
            },
            required: ["message"]
          }
        }
      },
      required: ["name", "stages"]
    }
  },
  {
    name: "propose_create_ai_agent",
    description:
      "Propõe criar um agente de IA de atendimento já configurado (créditos do sistema, respostas divididas, digitando, áudio, ferramentas de CRM ligadas e conhecimento da empresa). Escreva o prompt completo (persona, objetivo, regras, etapas da conversa). Com whatsappId, o agente já nasce ativo naquele canal (WhatsApp, Instagram ou Facebook via get_whatsapps).",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nome do agente" },
        prompt: { type: "string", description: "Prompt/instruções completas do agente" },
        description: { type: "string", description: "Descrição curta (opcional)" },
        whatsappId: { type: ["number", "string"], description: "Conexão para ativar o agente (opcional)" },
        queueId: { type: ["number", "string"], description: "Fila padrão (get_queues, opcional)" },
        config: { type: "object", description: "Ajustes de conversa (splitMessagesEnabled, maxMessagesPerReply, maxCharsPerMessage, typingSimulationEnabled, audioEnabled). Opcional." }
      },
      required: ["name", "prompt"]
    }
  },
  {
    name: "propose_update_ai_agent",
    description:
      "Propõe alterar um agente de IA existente (get_ai_agents): nome, prompt, description, maxTokens, temperature, maxMessages, queueId ou config (dividir mensagens, digitando, áudio, transbordo).",
    parameters: {
      type: "object",
      properties: {
        promptId: { type: ["number", "string"], description: "ID do agente" },
        fields: { type: "object", description: "Campos a alterar" }
      },
      required: ["promptId", "fields"]
    }
  },
  {
    name: "propose_create_social_post",
    description:
      "Propõe uma publicação no Instagram/Facebook pelo módulo Postagens: escreva a legenda, escolha as contas (get_social_accounts) e, se o usuário mandou imagem em anexo, passe a URL dela em mediaUrls. publishMode: now (publicar), schedule (agendar com scheduledFor) ou draft (rascunho para revisar depois).",
    parameters: {
      type: "object",
      properties: {
        content: { type: "string", description: "Legenda/texto do post" },
        accountIds: { type: "array", items: { type: "string" }, description: "IDs das contas (get_social_accounts)" },
        mediaUrls: { type: "array", items: { type: "string" }, description: "URLs das imagens/vídeos (anexos do chat ou URLs públicas)" },
        publishMode: { type: "string", enum: ["now", "schedule", "draft"] },
        scheduledFor: { type: "string", description: "Data/hora ISO quando publishMode=schedule" },
        contentFormat: { type: "string", enum: ["post", "story", "reel", "carousel"], description: "Formato (padrão post)" }
      },
      required: ["content", "publishMode"]
    }
  },
  {
    name: "save_memory",
    description:
      "Salva um fato importante na memória permanente (do agente atual e da empresa): decisões, metas, preferências do gestor, contexto do negócio. O agente geral salva na memória da empresa (compartilhada com todos); um agente especialista salva na memória dele. Use quando o usuário compartilhar algo que deve ser lembrado em conversas futuras, ou pedir explicitamente para lembrar.",
    parameters: {
      type: "object",
      properties: {
        content: {
          type: "string",
          description: "O fato a memorizar, em uma frase objetiva e autocontida"
        }
      },
      required: ["content"]
    }
  },
  {
    name: "search_memory",
    description:
      "Busca na memória permanente do agente atual e da empresa fatos salvos anteriormente (decisões, metas, preferências, contexto). Use quando precisar de contexto histórico que não está na conversa atual.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "O que procurar na memória"
        }
      },
      required: ["query"]
    }
  },
  // ── Financeiro: faturas da empresa + Gestor Financeiro do usuário ──
  {
    name: "get_finance_overview",
    description:
      "Visão financeira REAL: faturas da empresa (abertas, vencidas, pagas, recebido no mês) e o Gestor Financeiro do usuário (receitas e despesas do mês, categorias com ids, metas, dívidas). Consulte antes de falar de dinheiro ou de propor lançamentos.",
    parameters: { type: "object", properties: {} }
  },
  {
    name: "get_invoices",
    description: "Lista faturas (cobranças) da empresa com status, vencimento, valor, cliente e link de pagamento.",
    parameters: {
      type: "object",
      properties: {
        status: { type: "string", description: "aberta, paga, vencida ou cancelada (opcional)" },
        search: { type: "string", description: "Texto na descrição ou cliente (opcional)" },
        limit: { type: "number", description: "Máximo de itens (padrão 20)" }
      }
    }
  },
  {
    name: "search_clients",
    description: "Busca clientes e leads do CRM por nome, e-mail ou telefone (para vincular uma fatura).",
    parameters: {
      type: "object",
      properties: { search: { type: "string", description: "Nome, e-mail ou telefone" } },
      required: ["search"]
    }
  },
  {
    name: "propose_create_invoice",
    description:
      "PROPÕE gerar uma fatura (cobrança) para um cliente ou lead do CRM. Informe o cliente por nome (clienteNome) ou clientId/leadId (use search_clients). Pode ter recorrência e link de pagamento no gateway.",
    parameters: {
      type: "object",
      properties: {
        clienteNome: { type: "string", description: "Nome do cliente ou lead (opcional se informar id)" },
        clientId: { type: ["number", "string"], description: "Id do cliente (opcional)" },
        leadId: { type: ["number", "string"], description: "Id do lead (opcional)" },
        descricao: { type: "string", description: "Descrição da fatura" },
        valor: { type: ["number", "string"], description: "Valor em reais" },
        dataVencimento: { type: "string", description: "DD/MM/AAAA" },
        tipoRecorrencia: { type: "string", description: "unica (padrão), semanal, mensal, trimestral, anual ou ilimitado" },
        quantidadeCiclos: { type: "number", description: "Ciclos quando recorrente (opcional)" },
        formaPagamento: { type: "string", description: "pix, cartao ou boleto (opcional)" },
        paymentProvider: { type: "string", description: "asaas, mercadopago ou infinitepay para gerar link (opcional)" },
        observacoes: { type: "string", description: "Observações (opcional)" }
      },
      required: ["descricao", "valor", "dataVencimento"]
    }
  },
  {
    name: "propose_update_invoice_status",
    description: "PROPÕE alterar o status de uma fatura (aberta, paga, vencida ou cancelada). Use get_invoices para o id.",
    parameters: {
      type: "object",
      properties: {
        invoiceId: { type: ["number", "string"], description: "Id da fatura" },
        status: { type: "string", description: "aberta, paga, vencida ou cancelada" },
        dataPagamento: { type: "string", description: "DD/MM/AAAA quando paga (opcional)" }
      },
      required: ["invoiceId", "status"]
    }
  },
  {
    name: "propose_send_invoice_charge",
    description:
      "PROPÕE enviar pelo WhatsApp uma cobrança/lembrete de fatura para o cliente ou lead vinculado (com link de pagamento quando houver).",
    parameters: {
      type: "object",
      properties: {
        invoiceId: { type: ["number", "string"], description: "Id da fatura" },
        mensagem: { type: "string", description: "Texto personalizado (opcional). Variáveis: {{firstName}}, {{invoiceValue}}, {{invoiceDueDate}}, {{paymentLink}}" },
        whatsappId: { type: ["number", "string"], description: "Conexão de WhatsApp (opcional; get_whatsapps)" }
      },
      required: ["invoiceId"]
    }
  },
  {
    name: "propose_create_finance_transaction",
    description: "PROPÕE lançar uma receita ou despesa no Gestor Financeiro do usuário (categoria criada se não existir).",
    parameters: {
      type: "object",
      properties: {
        tipo: { type: "string", description: "receita ou despesa" },
        descricao: { type: "string", description: "Descrição" },
        valor: { type: ["number", "string"], description: "Valor em reais" },
        data: { type: "string", description: "DD/MM/AAAA (opcional, padrão hoje)" },
        categoriaNome: { type: "string", description: "Categoria (opcional)" }
      },
      required: ["tipo", "descricao", "valor"]
    }
  },
  {
    name: "propose_create_finance_category",
    description: "PROPÕE criar uma categoria de receita ou despesa no Gestor Financeiro do usuário.",
    parameters: {
      type: "object",
      properties: {
        nome: { type: "string", description: "Nome da categoria" },
        tipo: { type: "string", description: "receita ou despesa" },
        cor: { type: "string", description: "Cor hex #RRGGBB (opcional)" }
      },
      required: ["nome", "tipo"]
    }
  },
  {
    name: "propose_create_finance_goal",
    description: "PROPÕE criar uma meta financeira (economia, receita, despesa ou investimento) com valor alvo e data limite.",
    parameters: {
      type: "object",
      properties: {
        titulo: { type: "string", description: "Título da meta" },
        tipo: { type: "string", description: "economia, receita, despesa ou investimento (padrão economia)" },
        valorAlvo: { type: ["number", "string"], description: "Valor alvo em reais" },
        valorAtual: { type: ["number", "string"], description: "Quanto já tem (opcional)" },
        dataLimite: { type: "string", description: "DD/MM/AAAA" },
        descricao: { type: "string", description: "Descrição (opcional)" }
      },
      required: ["titulo", "valorAlvo", "dataLimite"]
    }
  },
  {
    name: "propose_create_finance_debt",
    description: "PROPÕE cadastrar uma dívida (credor, valor total, vencimento, parcelas) no Gestor Financeiro do usuário.",
    parameters: {
      type: "object",
      properties: {
        descricao: { type: "string", description: "Descrição da dívida" },
        credor: { type: "string", description: "Credor (opcional)" },
        valorTotal: { type: ["number", "string"], description: "Valor total em reais" },
        valorPago: { type: ["number", "string"], description: "Quanto já foi pago (opcional)" },
        dataVencimento: { type: "string", description: "DD/MM/AAAA" },
        parcelas: { type: "number", description: "Parcelas (opcional, padrão 1)" }
      },
      required: ["descricao", "valorTotal", "dataVencimento"]
    }
  }
];

const clampLimit = (value: any, fallback: number, max: number): number => {
  const parsed = parseInt(String(value ?? ""), 10);
  if (Number.isNaN(parsed) || parsed <= 0) return fallback;
  return Math.min(parsed, max);
};

const getCrmOverview = async (companyId: number) => {
  const where = { companyId };

  const [totalLeads, activeLeads, convertedLeads, lostLeads] = await Promise.all([
    CrmLead.count({ where }).catch(() => 0),
    CrmLead.count({ where: { ...where, status: { [Op.in]: ACTIVE_STATUSES } } }).catch(() => 0),
    CrmLead.count({ where: { ...where, status: { [Op.in]: CONVERTED_STATUSES } } }).catch(() => 0),
    CrmLead.count({ where: { ...where, status: { [Op.in]: LOST_STATUSES } } }).catch(() => 0)
  ]);

  const valueStats = (await CrmLead.findOne({
    attributes: [
      [fn("COALESCE", fn("SUM", col("value")), 0), "totalValue"],
      [
        literal(
          `COALESCE(SUM(CASE WHEN status IN ('convertido','won','converted') THEN COALESCE(value,0) ELSE 0 END), 0)`
        ),
        "convertedValue"
      ]
    ],
    where,
    raw: true
  }).catch(() => null)) as any;

  const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  const staleCount = await CrmLead.count({
    where: {
      ...where,
      status: { [Op.in]: ACTIVE_STATUSES },
      updatedAt: { [Op.lt]: threeDaysAgo }
    }
  }).catch(() => 0);

  const pipelines = await Pipeline.findAll({
    where: { companyId },
    include: [{ model: PipelineStage, as: "stages" }]
  }).catch(() => [] as Pipeline[]);

  const stageBreakdown: Array<{
    pipeline: string;
    stageId: number;
    stage: string;
    leads: number;
  }> = [];
  for (const pipeline of pipelines as any[]) {
    for (const stage of pipeline.stages || []) {
      const count = await CrmLead.count({
        where: { ...where, stageId: stage.id }
      }).catch(() => 0);
      if (count > 0) {
        stageBreakdown.push({
          pipeline: pipeline.name,
          stageId: stage.id,
          stage: stage.name,
          leads: count
        });
      }
    }
  }

  return {
    totalLeads,
    activeLeads,
    convertedLeads,
    lostLeads,
    totalPipelineValue: parseFloat(valueStats?.totalValue || "0"),
    convertedValue: parseFloat(valueStats?.convertedValue || "0"),
    conversionRatePercent:
      totalLeads > 0 ? Number(((convertedLeads / totalLeads) * 100).toFixed(1)) : 0,
    staleLeadsOver3Days: staleCount,
    stageBreakdown
  };
};

const getStaleLeads = async (companyId: number, args: any) => {
  const days = clampLimit(args?.days, 3, 90);
  const limit = clampLimit(args?.limit, 10, 25);
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const leads = await CrmLead.findAll({
    where: {
      companyId,
      status: { [Op.in]: ACTIVE_STATUSES },
      updatedAt: { [Op.lt]: cutoff }
    },
    attributes: ["id", "name", "status", "stageId", "value", "updatedAt"],
    include: [{ model: PipelineStage, as: "stage", attributes: ["name"], required: false }],
    order: [["updatedAt", "ASC"]],
    limit
  }).catch(() => [] as CrmLead[]);

  return leads.map((lead: any) => ({
    id: lead.id,
    name: lead.name,
    status: lead.status,
    stageId: lead.stageId,
    stage: lead.stage?.name || null,
    value: parseFloat(lead.value || 0),
    daysWithoutUpdate: Math.floor(
      (Date.now() - new Date(lead.updatedAt).getTime()) / (24 * 60 * 60 * 1000)
    )
  }));
};

const getUsers = async (companyId: number) => {
  const users = await User.findAll({
    where: { companyId },
    attributes: ["id", "name", "profile"],
    order: [["name", "ASC"]],
    limit: 100
  }).catch(() => [] as User[]);

  return users.map((user: any) => ({
    id: user.id,
    name: user.name,
    profile: user.profile
  }));
};

const getOpenTickets = async (companyId: number, args: any) => {
  const limit = clampLimit(args?.limit, 15, 30);

  const tickets = await Ticket.findAll({
    where: { companyId, status: { [Op.in]: ["open", "pending"] } },
    attributes: ["id", "status", "lastMessage", "updatedAt", "userId", "queueId"],
    include: [
      { model: Contact, as: "contact", attributes: ["name"], required: false },
      { model: User, as: "user", attributes: ["name"], required: false },
      { model: Queue, as: "queue", attributes: ["name"], required: false }
    ],
    order: [["updatedAt", "ASC"]],
    limit
  }).catch(() => [] as Ticket[]);

  return tickets.map((ticket: any) => ({
    ticketId: ticket.id,
    status: ticket.status,
    contact: ticket.contact?.name || null,
    attendant: ticket.user?.name || null,
    queue: ticket.queue?.name || "Sem fila",
    lastMessage: String(ticket.lastMessage || "").slice(0, 120),
    lastUpdate: ticket.updatedAt
  }));
};

const getContactLists = async (companyId: number) => {
  const lists = await ContactList.findAll({
    where: { companyId },
    attributes: ["id", "name"],
    order: [["name", "ASC"]],
    limit: 50
  }).catch(() => [] as ContactList[]);

  return Promise.all(
    lists.map(async (list: any) => ({
      id: list.id,
      name: list.name,
      contacts: await ContactListItem.count({
        where: { contactListId: list.id }
      }).catch(() => 0)
    }))
  );
};

const getWhatsapps = async (companyId: number) => {
  const whatsapps = await Whatsapp.findAll({
    where: { companyId },
    attributes: ["id", "name", "status", "isDefault"],
    order: [["name", "ASC"]],
    limit: 50
  }).catch(() => [] as Whatsapp[]);

  return (whatsapps as any[]).map(w => ({
    id: w.id,
    name: w.name,
    status: w.status,
    connected: w.status === "CONNECTED",
    isDefault: Boolean(w.isDefault)
  }));
};

// Oportunidades do Kanban. Vem da tabela Opportunities, que é a mesma que o
// quadro do CRM desenha na tela — o gestor pergunta "quantas oportunidades eu
// tenho" olhando para os cards, e a resposta tem que bater com o que ele vê.
// Antes disto a única leitura de funil era por contagem de leads, um número
// sempre maior (o lead existe mesmo sem card no quadro).
const getKanbanOpportunities = async (companyId: number, args: any) => {
  const where: any = { companyId };

  const days = Number(args?.days);
  let periodo = "todo o período";
  if (Number.isFinite(days) && days > 0) {
    where.createdAt = { [Op.gte]: new Date(Date.now() - days * 24 * 60 * 60 * 1000) };
    periodo = `últimos ${days} dia(s)`;
  }

  const pipelineId = Number(args?.pipelineId);
  if (Number.isFinite(pipelineId) && pipelineId > 0) {
    where.pipelineId = pipelineId;
  }

  const [abertas, ganhas, perdidas] = await Promise.all([
    Opportunity.count({ where: { ...where, status: "OPEN" } }).catch(() => 0),
    Opportunity.count({ where: { ...where, status: "WON" } }).catch(() => 0),
    Opportunity.count({ where: { ...where, status: "LOST" } }).catch(() => 0)
  ]);

  const valores = (await Opportunity.findOne({
    attributes: [
      [
        literal(
          `COALESCE(SUM(CASE WHEN status = 'OPEN' THEN COALESCE(value,0) ELSE 0 END), 0)`
        ),
        "valorAberto"
      ],
      [
        literal(
          `COALESCE(SUM(CASE WHEN status = 'WON' THEN COALESCE(value,0) ELSE 0 END), 0)`
        ),
        "valorGanho"
      ]
    ],
    where,
    raw: true
  }).catch(() => null)) as any;

  const pipelines = await Pipeline.findAll({
    where: { companyId },
    include: [{ model: PipelineStage, as: "stages" }]
  }).catch(() => [] as Pipeline[]);

  const porEstagio: Array<{
    funil: string;
    estagio: string;
    stageId: number;
    oportunidades: number;
  }> = [];

  for (const pipeline of pipelines as any[]) {
    if (where.pipelineId && pipeline.id !== where.pipelineId) continue;
    for (const stage of pipeline.stages || []) {
      const total = await Opportunity.count({
        where: { ...where, stageId: stage.id, status: "OPEN" }
      }).catch(() => 0);
      if (total > 0) {
        porEstagio.push({
          funil: pipeline.name,
          estagio: stage.name,
          stageId: stage.id,
          oportunidades: total
        });
      }
    }
  }

  const maiores = await Opportunity.findAll({
    where: { ...where, status: "OPEN" },
    attributes: ["id", "title", "value", "temperature", "stageId"],
    order: [["value", "DESC"]],
    limit: 10
  }).catch(() => [] as Opportunity[]);

  const decididas = ganhas + perdidas;

  return {
    periodo,
    totalNoQuadro: abertas + ganhas + perdidas,
    abertas,
    ganhas,
    perdidas,
    valorEmAberto: Number(valores?.valorAberto || 0),
    valorGanho: Number(valores?.valorGanho || 0),
    // Conversão sobre o que já foi decidido. Dividir pelo total incluiria as
    // oportunidades ainda em aberto e faria a taxa parecer pior do que é.
    taxaConversao:
      decididas > 0 ? Number(((ganhas / decididas) * 100).toFixed(1)) : 0,
    porEstagio,
    maioresEmAberto: (maiores as any[]).map(item => ({
      id: item.id,
      titulo: item.title,
      valor: Number(item.value || 0),
      temperatura: item.temperature,
      stageId: item.stageId
    }))
  };
};

const getPipelineStages = async (companyId: number) => {
  const pipelines = await Pipeline.findAll({
    where: { companyId },
    include: [{ model: PipelineStage, as: "stages" }]
  }).catch(() => [] as Pipeline[]);

  return (pipelines as any[]).map(pipeline => ({
    pipelineId: pipeline.id,
    pipeline: pipeline.name,
    stages: (pipeline.stages || [])
      .sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0))
      .map((stage: any) => ({ stageId: stage.id, name: stage.name }))
  }));
};

const getTicketStats = async (companyId: number, args: any) => {
  const days = clampLimit(args?.days, 7, 90);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const [createdInPeriod, closedInPeriod, openNow, pendingNow] = await Promise.all([
    Ticket.count({ where: { companyId, createdAt: { [Op.gte]: since } } }).catch(() => 0),
    Ticket.count({
      where: { companyId, status: "closed", updatedAt: { [Op.gte]: since } }
    }).catch(() => 0),
    Ticket.count({ where: { companyId, status: "open" } }).catch(() => 0),
    Ticket.count({ where: { companyId, status: "pending" } }).catch(() => 0)
  ]);

  const byQueueRaw = (await Ticket.findAll({
    attributes: ["queueId", [fn("COUNT", col("Ticket.id")), "count"]],
    where: { companyId, createdAt: { [Op.gte]: since } },
    include: [{ model: Queue, as: "queue", attributes: ["name"], required: false }],
    group: ["Ticket.queueId", "queue.id", "queue.name"],
    raw: true,
    nest: true
  }).catch(() => [])) as any[];

  return {
    periodDays: days,
    ticketsCreatedInPeriod: createdInPeriod,
    ticketsClosedInPeriod: closedInPeriod,
    ticketsOpenNow: openNow,
    ticketsPendingNow: pendingNow,
    byQueue: byQueueRaw.map(row => ({
      queue: row.queue?.name || "Sem fila",
      tickets: parseInt(row.count, 10)
    }))
  };
};

const getAttendantPerformance = async (companyId: number, args: any) => {
  const days = clampLimit(args?.days, 7, 90);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const users = await User.findAll({
    where: { companyId },
    attributes: ["id", "name"]
  }).catch(() => [] as User[]);

  const performance = await Promise.all(
    users.map(async user => {
      const [closed, open] = await Promise.all([
        Ticket.count({
          where: {
            companyId,
            userId: user.id,
            status: "closed",
            updatedAt: { [Op.gte]: since }
          }
        }).catch(() => 0),
        Ticket.count({
          where: { companyId, userId: user.id, status: "open" }
        }).catch(() => 0)
      ]);
      return { attendant: user.name, ticketsClosedInPeriod: closed, ticketsOpenNow: open };
    })
  );

  return {
    periodDays: days,
    attendants: performance
      .filter(item => item.ticketsClosedInPeriod > 0 || item.ticketsOpenNow > 0)
      .sort((a, b) => b.ticketsClosedInPeriod - a.ticketsClosedInPeriod)
  };
};

const getCampaignStats = async (companyId: number, args: any) => {
  const limit = clampLimit(args?.limit, 5, 15);

  const campaigns = await Campaign.findAll({
    where: { companyId },
    attributes: ["id", "name", "status", "scheduledAt", "completedAt"],
    order: [["createdAt", "DESC"]],
    limit
  }).catch(() => [] as Campaign[]);

  const results = await Promise.all(
    campaigns.map(async campaign => {
      const [delivered, failed, confirmed] = await Promise.all([
        CampaignShipping.count({
          where: { campaignId: campaign.id, deliveredAt: { [Op.ne]: null } }
        }).catch(() => 0),
        CampaignShipping.count({
          where: { campaignId: campaign.id, failedAt: { [Op.ne]: null } }
        }).catch(() => 0),
        CampaignShipping.count({
          where: { campaignId: campaign.id, confirmedAt: { [Op.ne]: null } }
        }).catch(() => 0)
      ]);

      return {
        id: campaign.id,
        name: campaign.name,
        status: campaign.status,
        scheduledAt: campaign.scheduledAt,
        completedAt: campaign.completedAt,
        delivered,
        failed,
        confirmed
      };
    })
  );

  return results;
};

const searchLeads = async (companyId: number, args: any) => {
  const query = String(args?.query || "").trim();
  if (!query) return [];
  const limit = clampLimit(args?.limit, 10, 25);

  const leads = await CrmLead.findAll({
    where: {
      companyId,
      name: { [Op.iLike]: `%${query}%` }
    },
    attributes: ["id", "name", "status", "stageId", "value", "updatedAt"],
    include: [{ model: PipelineStage, as: "stage", attributes: ["name"], required: false }],
    order: [["updatedAt", "DESC"]],
    limit
  }).catch(() => [] as CrmLead[]);

  return leads.map((lead: any) => ({
    id: lead.id,
    name: lead.name,
    status: lead.status,
    stageId: lead.stageId,
    stage: lead.stage?.name || null,
    value: parseFloat(lead.value || 0),
    lastUpdate: lead.updatedAt
  }));
};

// ===================== Superpoderes: leituras =====================

const getSocialAccounts = async (companyId: number) => {
  const { getEnabledHubSetting } = await import("../ChannelHubService/GetEnabledHubSetting");
  const { listAccounts } = await import("../ChannelHubService/ZernioService");
  const { POST_PLATFORMS } = await import("../ChannelHubService/ZernioPostService");
  try {
    const setting = await getEnabledHubSetting(companyId);
    const accounts = ((await listAccounts(setting)) as any[])
      .map(account => ({
        id: String(account._id || account.id || ""),
        platform: String(account.platform || "").toLowerCase(),
        username: account.username || account.name || "",
        status: account.status || "connected"
      }))
      .filter(account => account.id && (POST_PLATFORMS as readonly string[]).includes(account.platform));
    return { enabled: true, accounts };
  } catch (err: any) {
    return {
      enabled: false,
      accounts: [],
      info: `Módulo Postagens indisponível: ${err?.message || "hub de canais não configurado"}`
    };
  }
};

const getAiAgents = async (companyId: number) => {
  const prompts = await Prompt.findAll({
    where: { companyId },
    attributes: ["id", "name", "description", "model", "provider", "aiUsageMode", "prompt", "maxTokens", "maxMessages", "queueId", "config"],
    order: [["name", "ASC"]],
    limit: 50
  }).catch(() => [] as Prompt[]);
  const bindings = await PromptChannelBinding.findAll({
    where: { companyId },
    include: [{ model: Whatsapp, as: "whatsapp", attributes: ["id", "name", "channel"] }]
  }).catch(() => [] as any[]);

  return prompts.map((prompt: any) => {
    const canais = bindings
      .filter((binding: any) => Number(binding.promptId) === Number(prompt.id))
      .map((binding: any) => ({
        whatsappId: binding.whatsappId,
        connection: binding.whatsapp?.name || null,
        channelType: binding.channelType,
        active: Boolean(binding.isActive)
      }));
    return {
      promptId: prompt.id,
      name: prompt.name,
      description: prompt.description || null,
      provider: prompt.provider,
      model: prompt.model,
      aiUsageMode: prompt.aiUsageMode,
      promptLength: String(prompt.prompt || "").length,
      promptPreview: String(prompt.prompt || "").slice(0, 200),
      maxTokens: prompt.maxTokens,
      maxMessages: prompt.maxMessages,
      queueId: prompt.queueId,
      config: prompt.config || {},
      channels: canais
    };
  });
};

const getSchedules = async (companyId: number) => {
  const schedules = await UserSchedule.findAll({
    where: { companyId },
    include: [{ model: User, as: "user", attributes: ["id", "name", "startWork", "endWork", "workDays"] }],
    order: [["name", "ASC"]],
    limit: 50
  }).catch(() => [] as any[]);
  return schedules.map((schedule: any) => ({
    scheduleId: schedule.id,
    name: schedule.name,
    active: Boolean(schedule.active),
    professional: schedule.user?.name || null,
    workHours: schedule.user ? `${schedule.user.startWork || "00:00"}-${schedule.user.endWork || "23:59"}` : null,
    workDays: schedule.user?.workDays || null
  }));
};

const getAppointments = async (companyId: number, args: any) => {
  const days = clampLimit(args?.days, 7, 60);
  const from = new Date();
  const to = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const where: any = {
    companyId,
    startDatetime: { [Op.between]: [from, to] },
    status: { [Op.in]: ["scheduled", "confirmed"] }
  };
  if (args?.scheduleId) where.scheduleId = Number(args.scheduleId);
  const items = await Appointment.findAll({
    where,
    include: [
      { model: UserSchedule, as: "schedule", attributes: ["id", "name"] },
      { model: Contact, as: "contact", attributes: ["id", "name", "number"] }
    ],
    order: [["startDatetime", "ASC"]],
    limit: 50
  }).catch(() => [] as any[]);
  return items.map((item: any) => ({
    appointmentId: item.id,
    title: item.title,
    startDatetime: item.startDatetime,
    durationMinutes: item.durationMinutes,
    status: item.status,
    schedule: item.schedule?.name || null,
    contact: item.contact?.name || item.leadName || null,
    phone: item.contact?.number || item.leadPhone || null,
    meetingLink: item.meetingLink || item.googleMeetLink || null
  }));
};

const getRecoveryCampaigns = async (companyId: number) => {
  const campaigns = await FollowUpCampaign.findAll({
    where: { companyId },
    include: [{ model: FollowUpStage, as: "stages", attributes: ["id", "order", "title", "delayMinutes", "message", "isActive"] }],
    order: [["createdAt", "DESC"]],
    limit: 30
  }).catch(() => [] as any[]);
  return campaigns.map((campaign: any) => ({
    campaignId: campaign.id,
    name: campaign.name,
    active: Boolean(campaign.isActive),
    triggerType: campaign.triggerType,
    targetMode: campaign.targetMode,
    pipelineStageId: campaign.pipelineStageId,
    tagIds: campaign.tagIds || [],
    aiEnabled: Boolean(campaign.aiEnabled),
    stages: (campaign.stages || [])
      .sort((a: any, b: any) => Number(a.order) - Number(b.order))
      .map((stage: any) => ({
        order: stage.order,
        title: stage.title,
        delayMinutes: stage.delayMinutes,
        message: String(stage.message || "").slice(0, 160)
      }))
  }));
};

const getQueues = async (companyId: number) => {
  const queues = await Queue.findAll({
    where: { companyId },
    attributes: ["id", "name", "color"],
    order: [["name", "ASC"]],
    limit: 100
  }).catch(() => [] as Queue[]);
  return queues.map((queue: any) => ({ id: queue.id, name: queue.name, color: queue.color }));
};

export interface CopilotToolContext {
  userId?: number | null;
  conversationId?: number | null;
  // Agente dono do turno (memória por agente): "geral" = memória da empresa.
  agentKey?: string | null;
  // Webhook/automação: tipos de ação que executam sem aprovação.
  autoExecuteTypes?: string[] | null;
}

const PROPOSE_TOOL_TYPE_MAP: Record<string, CopilotActionType> = {
  propose_move_lead: "move_lead",
  propose_add_lead_note: "add_lead_note",
  propose_mark_lead_won: "mark_lead_won",
  propose_mark_lead_lost: "mark_lead_lost",
  propose_create_lead: "create_lead",
  propose_create_task: "create_task",
  propose_assign_ticket: "assign_ticket",
  propose_create_campaign_draft: "create_campaign_draft",
  propose_create_tag: "create_tag",
  propose_create_pipeline: "create_pipeline",
  propose_create_automation: "create_automation",
  propose_create_campaign_from_stage: "create_campaign_from_stage",
  propose_create_routine: "create_routine",
  propose_add_mcp_server: "add_mcp_server",
  propose_send_whatsapp_message: "send_whatsapp_message",
  propose_update_lead: "update_lead",
  propose_create_appointment: "create_appointment",
  propose_send_email: "send_email",
  propose_send_internal_chat_message: "send_internal_chat_message",
  propose_create_recovery_campaign: "create_recovery_campaign",
  propose_create_ai_agent: "create_ai_agent",
  propose_update_ai_agent: "update_ai_agent",
  propose_create_social_post: "create_social_post",
  propose_create_invoice: "create_invoice",
  propose_update_invoice_status: "update_invoice_status",
  propose_send_invoice_charge: "send_invoice_charge",
  propose_create_finance_transaction: "create_finance_transaction",
  propose_create_finance_category: "create_finance_category",
  propose_create_finance_goal: "create_finance_goal",
  propose_create_finance_debt: "create_finance_debt"
};

// Executor central: toda tool roda com escopo forçado de companyId (multi-tenant).
export const executeCopilotTool = async (
  companyId: number,
  toolName: string,
  args: Record<string, any>,
  context: CopilotToolContext = {}
): Promise<any> => {
  try {
    switch (toolName) {
      case "get_crm_overview":
        return await getCrmOverview(companyId);
      case "get_stale_leads":
        return await getStaleLeads(companyId, args);
      case "get_ticket_stats":
        return await getTicketStats(companyId, args);
      case "get_attendant_performance":
        return await getAttendantPerformance(companyId, args);
      case "get_campaign_stats":
        return await getCampaignStats(companyId, args);
      case "search_leads":
        return await searchLeads(companyId, args);
      case "get_pipeline_stages":
        return await getPipelineStages(companyId);
      case "get_kanban_opportunities":
        return await getKanbanOpportunities(companyId, args);
      case "get_whatsapps":
        return await getWhatsapps(companyId);
      case "get_users":
        return await getUsers(companyId);
      case "get_open_tickets":
        return await getOpenTickets(companyId, args);
      case "get_contact_lists":
        return await getContactLists(companyId);
      case "get_social_accounts":
        return await getSocialAccounts(companyId);
      case "get_ai_agents":
        return await getAiAgents(companyId);
      case "get_schedules":
        return await getSchedules(companyId);
      case "get_appointments":
        return await getAppointments(companyId, args);
      case "get_ai_followup_overview": {
        const overview = await getAiFollowUpOverview(companyId, Math.min(365, Math.max(1, Number(args?.days) || 30)));
        let pending: any[] = [];
        if (args?.includePending) {
          const tasks = await AiFollowUpTask.findAll({
            where: { companyId, status: ["scheduled", "awaiting_approval", "approved"] as any },
            order: [["createdAt", "DESC"]],
            limit: 20
          }).catch(() => [] as AiFollowUpTask[]);
          pending = tasks.map(task => ({
            taskId: task.id,
            ticketId: task.ticketId,
            contactName: task.metadata?.contactName || null,
            stage: task.stageName,
            priority: task.priority,
            status: task.status,
            reason: String(task.reason || "").slice(0, 200),
            message: String(task.message || "").slice(0, 300),
            scheduledFor: task.scheduledFor
          }));
        }
        return { ...overview, pending };
      }
      case "get_recovery_campaigns":
        return await getRecoveryCampaigns(companyId);
      case "get_queues":
        return await getQueues(companyId);
      case "get_tags": {
        const tags = await Tag.findAll({
          where: { companyId },
          attributes: ["id", "name", "color"],
          order: [["name", "ASC"]],
          limit: 100
        }).catch(() => [] as Tag[]);
        return tags.map((tag: any) => ({ id: tag.id, name: tag.name, color: tag.color }));
      }
      case "get_finance_overview": {
        if (!context.userId) return { error: "Sem usuário na conversa para consultar o Gestor Financeiro." };
        const timezone = await getCompanyTimezone(companyId);
        return await getFinanceSnapshot({ companyId, userId: context.userId }, timezone);
      }
      case "get_invoices":
        return await listInvoices(companyId, args || {});
      case "search_clients":
        return await searchClients(companyId, args?.search);
      case "save_memory": {
        const content = String(args?.content || "").trim();
        if (!content) return { error: "Conteúdo vazio — nada memorizado." };
        const memory = await saveMemory(companyId, content, context.userId, context.agentKey);
        return { saved: true, id: memory.id, agentKey: memory.agentKey ?? null };
      }
      case "search_memory": {
        const query = String(args?.query || "").trim();
        if (!query) return [];
        return await searchMemories(companyId, query, 5, context.agentKey);
      }
      case "propose_move_lead":
      case "propose_add_lead_note":
      case "propose_mark_lead_won":
      case "propose_mark_lead_lost":
      case "propose_create_lead":
      case "propose_create_task":
      case "propose_assign_ticket":
      case "propose_create_campaign_draft":
      case "propose_create_tag":
      case "propose_create_pipeline":
      case "propose_create_automation":
      case "propose_create_campaign_from_stage":
      case "propose_create_routine":
      case "propose_add_mcp_server":
      case "propose_send_whatsapp_message":
      case "propose_update_lead":
      case "propose_create_appointment":
      case "propose_send_email":
      case "propose_send_internal_chat_message":
      case "propose_create_recovery_campaign":
      case "propose_create_ai_agent":
      case "propose_update_ai_agent":
      case "propose_create_social_post":
      case "propose_create_invoice":
      case "propose_update_invoice_status":
      case "propose_send_invoice_charge":
      case "propose_create_finance_transaction":
      case "propose_create_finance_category":
      case "propose_create_finance_goal":
      case "propose_create_finance_debt": {
        if (!context.conversationId || !context.userId) {
          return { error: "Propostas de ação só estão disponíveis dentro de uma conversa." };
        }
        const action = await proposeAction({
          companyId,
          userId: context.userId,
          conversationId: context.conversationId,
          type: PROPOSE_TOOL_TYPE_MAP[toolName],
          payload: args || {},
          autoExecuteTypes: context.autoExecuteTypes || null
        });

        if (action.status === "executed") {
          return {
            proposalId: action.id,
            summary: action.summary,
            status: "executed",
            result: action.result,
            info: "Modo autônomo ativo: ação executada imediatamente. Informe o resultado ao usuário."
          };
        }
        if (action.status === "failed") {
          return {
            proposalId: action.id,
            summary: action.summary,
            status: "failed",
            result: action.result,
            info: "Modo autônomo ativo, mas a execução falhou. Explique o erro ao usuário."
          };
        }
        return {
          proposalId: action.id,
          summary: action.summary,
          status: "pending_approval",
          info: "Proposta registrada. Informe ao usuário que ela aguarda aprovação nos cards da conversa."
        };
      }
      default:
        return { error: `Ferramenta desconhecida: ${toolName}` };
    }
  } catch (err: any) {
    return { error: `Falha ao executar ${toolName}: ${err?.message || "erro desconhecido"}` };
  }
};
