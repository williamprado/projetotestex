import { Op } from "sequelize";
import Ticket from "../../models/Ticket";
import Contact from "../../models/Contact";
import Setting from "../../models/Setting";
import Opportunity from "../../models/Opportunity";
import OpportunityMovement from "../../models/OpportunityMovement";
import Pipeline from "../../models/Pipeline";
import PipelineStage from "../../models/PipelineStage";
import User from "../../models/User";
import MoveOpportunityService from "../OpportunityServices/MoveOpportunityService";
import CloseOpportunityService from "../OpportunityServices/CloseOpportunityService";
import PauseAiForContactService from "../AiActionsServices/PauseAiForContactService";
import { getIO } from "../../libs/socket";
import logger from "../../utils/logger";
import { assertVoiceActionNotCancelled } from "../VoiceAgentService/AssertVoiceActionNotCancelled";

// Ferramentas de CRM do agente: é o que separa um atendente automático de um
// vendedor. Sem elas o agente conversa bem e não deixa rastro nenhum no funil —
// quem move o card, marca a venda e chama o humano continua sendo uma pessoa,
// relendo a conversa inteira para descobrir o que aconteceu.
//
// Três decisões estruturais, aprendidas de sistemas que já operam isso:
//
// 1. Recusa volta como TEXTO, não como exceção. Uma exceção mata o turno e,
//    para o cliente do outro lado, o assistente simplesmente emudeceu. Texto o
//    modelo lê, entende o limite e segue a conversa.
//
// 2. O limite é conferido AQUI, na fronteira, e não dentro de cada serviço. O
//    MoveOpportunityService também serve o humano arrastando o card e a
//    automação: uma trava lá dentro cobraria de quem não deve ser cobrado.
//    Este ponto sabe que quem age é o AGENTE.
//
// 3. Toda chamada é registrada no movimento/evento da oportunidade com
//    movedBy="AI". Ação de agente que não deixa rastro é ação que ninguém
//    consegue auditar depois — e é a primeira coisa que o gestor pergunta.

export interface CrmToolResult {
  success: boolean;
  [key: string]: any;
}

export const AI_CRM_TOOL_NAMES = [
  "get_crm_context",
  "move_crm_stage",
  "set_crm_outcome",
  "update_crm_opportunity",
  "request_human_handoff"
] as const;

export type AiCrmToolName = (typeof AI_CRM_TOOL_NAMES)[number];

export const isCrmToolName = (name: string): name is AiCrmToolName =>
  (AI_CRM_TOOL_NAMES as readonly string[]).includes(name);

// ── Política ────────────────────────────────────────────────────────────────
//
// Guardada em Setting (chave/valor por empresa), e não numa tabela nova: é
// configuração rara, de leitura, e uma migration a mais custaria um deploy
// para guardar um objeto de quatro campos.
//
// O padrão é PERMITIR. A autorização explícita já aconteceu quando o gestor
// ligou a ferramenta no prompt — se além disso a política nascesse fechada, o
// gestor ligaria a ferramenta na tela, nada aconteceria, e não haveria nada na
// tela dizendo por quê. Esta política existe para ESTREITAR o que já foi
// autorizado, não para autorizar de novo.
export const CRM_POLICY_SETTING_KEY = "aiCrmAgentPolicy";

interface CrmPolicy {
  pipelineIds: number[] | null;
  blockedStageIds: number[];
  allowWin: boolean;
  allowLoss: boolean;
}

const DEFAULT_POLICY: CrmPolicy = {
  pipelineIds: null,
  blockedStageIds: [],
  allowWin: true,
  allowLoss: true
};

const readPolicy = async (companyId: number): Promise<CrmPolicy> => {
  try {
    const setting = await Setting.findOne({
      where: { companyId, key: CRM_POLICY_SETTING_KEY }
    });
    if (!setting?.value) return DEFAULT_POLICY;

    const parsed = JSON.parse(setting.value);
    const numbers = (value: any): number[] =>
      Array.isArray(value)
        ? value.map(item => Number(item)).filter(item => !Number.isNaN(item))
        : [];

    return {
      pipelineIds: Array.isArray(parsed?.pipelineIds)
        ? numbers(parsed.pipelineIds)
        : null,
      blockedStageIds: numbers(parsed?.blockedStageIds),
      allowWin: parsed?.allowWin !== false,
      allowLoss: parsed?.allowLoss !== false
    };
  } catch (err: any) {
    // Política ilegível não pode virar bloqueio: o agente pararia de trabalhar
    // por causa de um JSON torto que ninguém está olhando.
    logger.warn(
      `[AI/CRM] política ilegível para a empresa ${companyId}: ${err?.message}`
    );
    return DEFAULT_POLICY;
  }
};

// ── Oportunidade em jogo ────────────────────────────────────────────────────
//
// O agente nunca recebe o id do card: ele conversa com uma pessoa. Quem decide
// de qual negócio se trata é este resolvedor, e é de propósito que ele prefira
// a oportunidade do PRÓPRIO ticket: um contato pode ter mais de um negócio
// aberto, e mover o errado é pior do que não mover.
interface ResolvedOpportunity {
  opportunity: Opportunity | null;
  reason?: "sem_oportunidade" | "ambigua";
  candidates?: number;
}

const resolveOpportunity = async (
  ticket: Ticket,
  contact: Contact
): Promise<ResolvedOpportunity> => {
  const byTicket = await Opportunity.findOne({
    where: { companyId: ticket.companyId, ticketId: ticket.id, status: "OPEN" },
    order: [["updatedAt", "DESC"]]
  });
  if (byTicket) return { opportunity: byTicket };

  const open = await Opportunity.findAll({
    where: {
      companyId: ticket.companyId,
      contactId: contact.id,
      status: "OPEN"
    },
    order: [["updatedAt", "DESC"]]
  });

  if (open.length === 1) return { opportunity: open[0] };
  if (open.length > 1) {
    return { opportunity: null, reason: "ambigua", candidates: open.length };
  }
  return { opportunity: null, reason: "sem_oportunidade" };
};

// A recusa é escrita PARA O MODELO LER: ela diz o que houve e o que fazer em
// seguida. Uma mensagem técnica ("opportunity not found") faz o modelo repetir
// a chamada ou, pior, contar o erro ao cliente.
const refuseNoOpportunity = (resolved: ResolvedOpportunity): CrmToolResult => {
  if (resolved.reason === "ambigua") {
    return {
      success: false,
      reason: "negocio_ambiguo",
      message:
        `Esta pessoa tem ${resolved.candidates} negócios abertos ao mesmo tempo. ` +
        "Não dá para saber qual é o desta conversa: pergunte a ela sobre qual assunto está falando e siga o atendimento sem mexer no funil."
    };
  }
  return {
    success: false,
    reason: "sem_oportunidade",
    message:
      "Esta pessoa não tem negócio aberto no funil. Siga o atendimento normalmente; não invente um card."
  };
};

const describeStage = (stage: PipelineStage | null | undefined) =>
  stage ? { id: stage.id, nome: stage.name, ordem: stage.order } : null;

// ── get_crm_context ─────────────────────────────────────────────────────────
const getCrmContext = async (
  ticket: Ticket,
  contact: Contact
): Promise<CrmToolResult> => {
  const resolved = await resolveOpportunity(ticket, contact);
  const policy = await readPolicy(ticket.companyId);

  if (!resolved.opportunity) {
    // Sem negócio aberto o agente ainda precisa saber que funis existem, senão
    // não tem como propor o próximo passo nem explicar nada ao cliente.
    const pipelines = await Pipeline.findAll({
      where: {
        companyId: ticket.companyId,
        ...(policy.pipelineIds ? { id: { [Op.in]: policy.pipelineIds } } : {})
      },
      order: [["id", "ASC"]],
      limit: 10
    });

    return {
      ...refuseNoOpportunity(resolved),
      success: true,
      temNegocio: false,
      funisDisponiveis: pipelines.map(item => ({
        id: item.id,
        nome: (item as any).name
      }))
    };
  }

  const opportunity = resolved.opportunity;

  const [stages, movements, assigned] = await Promise.all([
    PipelineStage.findAll({
      where: {
        companyId: ticket.companyId,
        pipelineId: opportunity.pipelineId
      },
      order: [["order", "ASC"]]
    }),
    OpportunityMovement.findAll({
      where: { opportunityId: opportunity.id },
      order: [["createdAt", "DESC"]],
      limit: 5
    }),
    opportunity.assignedUserId
      ? User.findByPk(opportunity.assignedUserId)
      : Promise.resolve(null)
  ]);

  const current = stages.find(stage => stage.id === opportunity.stageId) || null;
  const podeEscrever =
    !policy.pipelineIds || policy.pipelineIds.includes(opportunity.pipelineId);

  return {
    success: true,
    temNegocio: true,
    negocio: {
      id: opportunity.id,
      titulo: opportunity.title,
      valor: Number(opportunity.value || 0),
      temperatura: opportunity.temperature,
      status: opportunity.status,
      responsavel: assigned ? assigned.name : null,
      estagioAtual: describeStage(current)
    },
    estagiosDoFunil: stages
      .filter(stage => !policy.blockedStageIds.includes(stage.id))
      .map(stage => ({
        id: stage.id,
        nome: stage.name,
        ordem: stage.order,
        // O modelo precisa saber qual estágio é de fechamento, senão move para
        // "Ganho" achando que é só mais uma etapa.
        fecha: stage.linkedStatus || null
      })),
    ultimosMovimentos: movements.map(movement => ({
      de: (movement as any).fromStageId,
      para: (movement as any).toStageId,
      por: (movement as any).movedBy,
      quando: (movement as any).createdAt
    })),
    podeMover: podeEscrever,
    podeFechar: { ganho: policy.allowWin, perdido: policy.allowLoss }
  };
};

// ── move_crm_stage ──────────────────────────────────────────────────────────
const moveCrmStage = async (
  args: any,
  ticket: Ticket,
  contact: Contact,
  signal?: AbortSignal
): Promise<CrmToolResult> => {
  const resolved = await resolveOpportunity(ticket, contact);
  if (!resolved.opportunity) return refuseNoOpportunity(resolved);

  const opportunity = resolved.opportunity;
  const policy = await readPolicy(ticket.companyId);

  if (policy.pipelineIds && !policy.pipelineIds.includes(opportunity.pipelineId)) {
    return {
      success: false,
      reason: "funil_fora_do_escopo",
      message:
        "Você não tem permissão para mexer no funil deste negócio. Siga o atendimento e, se for o caso, peça um humano."
    };
  }

  // O modelo pode mandar o id ou o nome do estágio. Aceitar os dois não é
  // gentileza: medido em produção, modelo erra o id com frequência e acerta o
  // nome quase sempre, porque o nome é o que ele acabou de ler no contexto.
  const stages = await PipelineStage.findAll({
    where: { companyId: ticket.companyId, pipelineId: opportunity.pipelineId },
    order: [["order", "ASC"]]
  });

  const wantedId = Number(args?.stageId);
  const wantedName = String(args?.stageName || "").trim().toLowerCase();

  const target =
    (!Number.isNaN(wantedId) && stages.find(stage => stage.id === wantedId)) ||
    (wantedName &&
      stages.find(stage => String(stage.name).trim().toLowerCase() === wantedName)) ||
    null;

  if (!target) {
    return {
      success: false,
      reason: "estagio_inexistente",
      message:
        "Esse estágio não existe neste funil. Os estágios válidos são: " +
        stages.map(stage => `"${stage.name}"`).join(", ") +
        "."
    };
  }

  if (policy.blockedStageIds.includes(target.id)) {
    return {
      success: false,
      reason: "estagio_bloqueado",
      message: `O estágio "${target.name}" só pode ser usado por uma pessoa. Escolha outro ou peça um humano.`
    };
  }

  if (target.isLocked) {
    return {
      success: false,
      reason: "estagio_travado",
      message: `O estágio "${target.name}" está travado no funil e não aceita movimentação automática.`
    };
  }

  if (target.id === opportunity.stageId) {
    return {
      success: true,
      jaEstava: true,
      message: `O negócio já está em "${target.name}".`
    };
  }

  const reason = String(args?.reason || "").trim();
  if (!reason) {
    // Motivo não é burocracia: é o que o gestor lê no histórico do card para
    // entender por que a IA moveu. Sem ele o movimento vira ruído.
    return {
      success: false,
      reason: "motivo_ausente",
      message:
        "Diga o motivo da mudança de estágio (o que o cliente falou que justifica mover) e chame de novo."
    };
  }

  assertVoiceActionNotCancelled(signal);
  const moved = await MoveOpportunityService({
    opportunityId: opportunity.id,
    toStageId: target.id,
    companyId: ticket.companyId,
    movedBy: "AI",
    reason,
    signal
  });

  logger.info(
    `[AI/CRM] agente moveu a oportunidade ${opportunity.id} para o estágio ${target.id} (ticket ${ticket.id}): ${reason}`
  );

  return {
    success: true,
    negocioId: moved.id,
    estagio: describeStage(target),
    message: `Negócio movido para "${target.name}".`
  };
};

// ── set_crm_outcome ─────────────────────────────────────────────────────────
const setCrmOutcome = async (
  args: any,
  ticket: Ticket,
  contact: Contact,
  signal?: AbortSignal
): Promise<CrmToolResult> => {
  const resolved = await resolveOpportunity(ticket, contact);
  if (!resolved.opportunity) return refuseNoOpportunity(resolved);

  const opportunity = resolved.opportunity;
  const policy = await readPolicy(ticket.companyId);

  const status = String(args?.status || "").trim().toUpperCase();
  if (status !== "WON" && status !== "LOST") {
    return {
      success: false,
      reason: "status_invalido",
      message: 'Use status "WON" para venda fechada ou "LOST" para negócio perdido.'
    };
  }

  if (status === "WON" && !policy.allowWin) {
    return {
      success: false,
      reason: "ganho_bloqueado",
      message:
        "Marcar venda fechada é decisão de uma pessoa nesta empresa. Registre o que o cliente disse e peça um humano."
    };
  }

  if (status === "LOST" && !policy.allowLoss) {
    return {
      success: false,
      reason: "perda_bloqueada",
      message:
        "Marcar negócio perdido é decisão de uma pessoa nesta empresa. Siga o atendimento."
    };
  }

  if (policy.pipelineIds && !policy.pipelineIds.includes(opportunity.pipelineId)) {
    return {
      success: false,
      reason: "funil_fora_do_escopo",
      message: "Você não tem permissão para fechar negócio neste funil."
    };
  }

  const reason = String(args?.reason || "").trim();
  if (!reason) {
    return {
      success: false,
      reason: "motivo_ausente",
      message:
        "Diga o motivo do fechamento (o que o cliente disse) e chame de novo. É o que aparece no histórico do negócio."
    };
  }

  // Valor só quando o cliente falou um valor. Estimar por conta própria
  // contaminaria o faturamento previsto com número inventado.
  const value = Number(args?.value);
  assertVoiceActionNotCancelled(signal);
  if (status === "WON" && Number.isFinite(value) && value > 0) {
    await opportunity.update({ value } as any);
  }

  const { opportunity: closed, alreadyClosed } = await CloseOpportunityService({
    opportunityId: opportunity.id,
    companyId: ticket.companyId,
    status: status as "WON" | "LOST",
    reason,
    movedBy: "AI"
  });

  logger.info(
    `[AI/CRM] agente fechou a oportunidade ${opportunity.id} como ${status} (ticket ${ticket.id}): ${reason}`
  );

  return {
    success: true,
    negocioId: closed.id,
    status,
    jaEstavaFechado: alreadyClosed,
    message:
      status === "WON"
        ? "Venda registrada como fechada."
        : "Negócio registrado como perdido."
  };
};

// ── update_crm_opportunity ──────────────────────────────────────────────────
//
// O que o cliente quer comprar, por quanto e quão quente ele está. É o campo
// que transforma "conversa boa" em previsão de faturamento.
const updateCrmOpportunity = async (
  args: any,
  ticket: Ticket,
  contact: Contact,
  signal?: AbortSignal
): Promise<CrmToolResult> => {
  const resolved = await resolveOpportunity(ticket, contact);
  if (!resolved.opportunity) return refuseNoOpportunity(resolved);

  const opportunity = resolved.opportunity;
  const policy = await readPolicy(ticket.companyId);

  if (policy.pipelineIds && !policy.pipelineIds.includes(opportunity.pipelineId)) {
    return {
      success: false,
      reason: "funil_fora_do_escopo",
      message: "Você não tem permissão para alterar negócios deste funil."
    };
  }

  const updates: any = {};

  const title = String(args?.title || "").trim();
  if (title) updates.title = title.slice(0, 180);

  const value = Number(args?.value);
  if (Number.isFinite(value) && value >= 0) updates.value = value;

  const temperature = String(args?.temperature || "").trim().toUpperCase();
  if (["COLD", "WARM", "HOT"].includes(temperature)) {
    updates.temperature = temperature;
  }

  if (!Object.keys(updates).length) {
    return {
      success: false,
      reason: "nada_para_alterar",
      message:
        "Informe ao menos um entre: title (o que a pessoa quer), value (valor que ela falou) ou temperature (COLD, WARM ou HOT)."
    };
  }

  assertVoiceActionNotCancelled(signal);
  await opportunity.update(updates);
  await opportunity.reload();

  // Sem o evento, o card só muda para quem recarregar a página — e o gestor
  // que está olhando o Kanban não vê a IA trabalhando.
  // .to(sala) e não .of(namespace): é assim que o resto do módulo de
  // oportunidades emite, e o Kanban escuta desse lado. Misturar os dois faz o
  // evento sair e ninguém receber.
  getIO()
    .to(String(ticket.companyId))
    .emit(`company-${ticket.companyId}-opportunity`, {
      action: "update",
      opportunity
    });

  logger.info(
    `[AI/CRM] agente atualizou a oportunidade ${opportunity.id} (ticket ${ticket.id}): ${Object.keys(updates).join(", ")}`
  );

  return {
    success: true,
    negocioId: opportunity.id,
    alterado: Object.keys(updates),
    message: "Negócio atualizado."
  };
};

// ── request_human_handoff ───────────────────────────────────────────────────
//
// Existe separado do execute_command de propósito. Transferir de fila é uma
// ação de roteamento; PEDIR UM HUMANO é uma declaração de que o agente chegou
// ao limite — e ela precisa de duas coisas que a transferência não faz: parar
// a IA naquele contato (senão ela continua respondendo por cima do atendente)
// e deixar o motivo registrado para quem assumir.
const requestHumanHandoff = async (
  args: any,
  ticket: Ticket,
  contact: Contact,
  promptId?: number | null,
  signal?: AbortSignal
): Promise<CrmToolResult> => {
  const reason = String(args?.reason || "").trim();
  if (!reason) {
    return {
      success: false,
      reason: "motivo_ausente",
      message:
        "Diga por que precisa de um humano (o que a pessoa pediu e você não consegue resolver) e chame de novo."
    };
  }

  const urgency = ["baixa", "normal", "alta"].includes(
    String(args?.urgency || "").toLowerCase()
  )
    ? String(args.urgency).toLowerCase()
    : "normal";

  assertVoiceActionNotCancelled(signal);
  await PauseAiForContactService({
    contactId: contact.id,
    companyId: ticket.companyId,
    mode: "disabled_manual",
    reason: `handoff do agente: ${reason}`
  });

  // useIntegration desligado junto com a pausa: são duas portas diferentes
  // para a IA responder, e fechar só uma deixa o agente voltando por cima do
  // atendente que acabou de assumir.
  await ticket.update({
    status: "pending",
    useIntegration: false
  } as any);

  getIO()
    .of(String(ticket.companyId))
    .emit(`company-${ticket.companyId}-ticket`, {
      action: "update",
      ticket
    });

  logger.info(
    `[AI/CRM] agente pediu humano no ticket ${ticket.id} (${urgency}): ${reason}`
  );

  // E-mail para o time e apresentação pelo canal que assume. Import tardio
  // porque o serviço puxa o listener da Baileys, que puxa este módulo de volta.
  // Falha ali nunca desfaz a pausa: o transbordo já aconteceu.
  const efeitos = await import("../AiActionsServices/AiHandoffService")
    .then(mod =>
      mod.runAiHandoffSideEffects({
        ticket,
        contact,
        promptId,
        reason,
        summary: String(args?.summary || "").trim() || null,
        urgency
      })
    )
    .catch((err: any) => {
      logger.warn(
        `[AI/CRM] efeitos do transbordo falharam no ticket ${ticket.id}: ${err?.message}`
      );
      return null;
    });

  return {
    success: true,
    urgencia: urgency,
    emailEnviado: Boolean(efeitos?.emailSent),
    apresentacaoEnviada: Boolean(efeitos?.presentationSent),
    // O modelo precisa saber que ele PAROU: sem esta linha ele continua o turno
    // e manda mais uma mensagem por cima da despedida.
    message: efeitos?.presentationSent
      ? "Um atendente foi acionado, já se apresentou para a pessoa por outro número e você foi desligado desta conversa. Diga apenas que alguém do time entra em contato e encerre o seu turno sem fazer mais nada."
      : "Um atendente foi acionado e você foi desligado desta conversa. Avise a pessoa que alguém do time vai continuar e encerre o seu turno sem fazer mais nada."
  };
};

export const executeCrmTool = async (
  toolName: string,
  args: any,
  ticket: Ticket,
  contact: Contact,
  // Agente que está chamando. Só o transbordo usa, para ler o e-mail e o canal
  // configurados nele; as outras ferramentas trabalham só com ticket e contato.
  promptId?: number | null,
  signal?: AbortSignal
): Promise<CrmToolResult> => {
  try {
    if (!ticket.companyId || ticket.companyId !== contact.companyId)
      return { success: false, reason: "invalid_company_context" };
    if (promptId) {
      const { default: resolvePolicy } = await import("../PromptToolSettingService/ListPromptToolSettingsService");
      const current = await resolvePolicy({ companyId: ticket.companyId, promptId });
      if (current !== null && !current.includes(toolName))
        return { success: false, reason: "tool_not_authorized" };
    }
    assertVoiceActionNotCancelled(signal);
    switch (toolName) {
      case "get_crm_context":
        return await getCrmContext(ticket, contact);
      case "move_crm_stage":
        return await moveCrmStage(args, ticket, contact, signal);
      case "set_crm_outcome":
        return await setCrmOutcome(args, ticket, contact, signal);
      case "update_crm_opportunity":
        return await updateCrmOpportunity(args, ticket, contact, signal);
      case "request_human_handoff":
        return await requestHumanHandoff(args, ticket, contact, promptId, signal);
      default:
        return { success: false, reason: "ferramenta_desconhecida" };
    }
  } catch (err: any) {
    if (err?.statusCode === 499) throw err;
    // Falha de execução também volta como texto: o turno segue vivo e o cliente
    // não fica falando sozinho por causa de um erro de banco.
    logger.error(
      `[AI/CRM] falha na ferramenta ${toolName} no ticket ${ticket.id}: ${err?.message}`
    );
    return {
      success: false,
      reason: "falha_interna",
      message:
        "Não consegui registrar isso no funil agora. Continue o atendimento normalmente e não comente esta falha com a pessoa."
    };
  }
};

export default executeCrmTool;
