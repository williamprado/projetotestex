import Tag from "../../models/Tag";
import Pipeline from "../../models/Pipeline";
import PipelineStage from "../../models/PipelineStage";
import Prompt from "../../models/Prompt";
import CompanyProfile from "../../models/CompanyProfile";
import CreateTagService from "../TagServices/CreateService";
import CreatePipelineService from "../PipelineServices/CreatePipelineService";
import User from "../../models/User";
import { AI_TOOL_CATALOG } from "../IntegrationsServices/AiToolCatalog";
import SavePromptToolSettingsService from "../PromptToolSettingService/SavePromptToolSettingsService";
import SavePromptChannelBindingService from "../PromptChannelBindingServices/SavePromptChannelBindingService";
import { DEFAULT_HANDOFF_MESSAGE } from "../AiActionsServices/AiHandoffService";
import { runPromptAi } from "../AiExternalAgentServices/SystemPromptAiService";
import {
  describeProfileForPlanning,
  buildCompanyKnowledgeItem,
  getCompanyProfile
} from "./CompanyProfileService";
import logger from "../../utils/logger";

// Monta o ecossistema da empresa a partir do perfil: etiquetas, funil de vendas
// e o agente de IA.
//
// Quem assina um plano hoje chega num painel vazio e precisa saber de antemão
// que etiquetas fazem sentido no ramo dele, quantas etapas o funil tem e o que
// escrever no prompt do agente. A maioria não sabe, e o painel fica vazio.
//
// Aqui a IA propõe tudo isso lendo o perfil, e o gestor APROVA antes de
// qualquer coisa ser criada. A separação entre propor e aplicar é o ponto:
// gerar direto no banco tiraria dele a chance de dizer "esse funil não é
// assim", e desfazer depois é muito mais trabalhoso do que revisar antes.

export const ECOSYSTEM_CREDIT_COST = 6;

export interface BlueprintTag {
  name: string;
  color: string;
  reason: string;
}

export interface BlueprintStage {
  name: string;
  probability: number;
}

export interface EcosystemBlueprint {
  tags: BlueprintTag[];
  pipeline: { name: string; stages: BlueprintStage[] };
  agent: { name: string; prompt: string };
}

// Cores em sequência estável em vez de aleatórias: funil e etiquetas ficam
// legíveis no Kanban, e duas gerações seguidas não produzem paletas diferentes
// para a mesma empresa.
const CORES_TAG = [
  "#2563eb",
  "#7c3aed",
  "#db2777",
  "#ea580c",
  "#ca8a04",
  "#16a34a",
  "#0891b2",
  "#4b5563"
];

const CORES_ETAPA = [
  "#E3E3E3",
  "#40BFFF",
  "#FFA500",
  "#7F00FF",
  "#4EC24E",
  "#0EA5E9",
  "#F43F5E"
];

const SYSTEM = `Você monta a operação comercial de uma empresa dentro de um CRM com atendimento por WhatsApp e Instagram.

Leia o perfil da empresa e devolve SOMENTE um JSON válido, sem markdown, sem comentários, neste formato:

{
  "tags": [{ "name": "<nome curto>", "reason": "<quando o atendente usa esta etiqueta>" }],
  "pipeline": { "name": "<nome do funil>", "stages": [{ "name": "<etapa>", "probability": <0 a 100> }] },
  "agent": { "name": "<nome do agente>", "prompt": "<prompt de sistema completo>" }
}

Regras:
- Entre 5 e 8 etiquetas. Elas classificam o CONTATO ou o ATENDIMENTO (origem, interesse, situação), não o humor do cliente. Nomes de no máximo 22 caracteres.
- Entre 4 e 7 etapas de funil, na ordem real da negociação daquele ramo, da primeira conversa ao fechamento. A probabilidade cresce ao longo das etapas; a última é 100.
- Use as palavras do ramo da empresa. "Lead, Contato, Proposta" serve para qualquer negócio e por isso não ajuda ninguém: numa clínica é "Avaliação agendada", numa imobiliária é "Visita marcada".
- O prompt do agente segue esta estrutura, com estes títulos: # QUEM VOCÊ É, # O QUE A EMPRESA FAZ, # SEU OBJETIVO, # COMO VOCÊ FALA, # O QUE VOCÊ PRECISA DESCOBRIR, # COMO USAR O FUNIL, # O QUE VOCÊ NUNCA FAZ, # QUANDO CHAMAR UMA PESSOA.
- Em "# COMO USAR O FUNIL", cite as etapas que você acabou de propor, pelo nome.
- Em "# O QUE VOCÊ NUNCA FAZ", inclua sempre: nunca inventar preço, prazo ou condição que não esteja nas instruções; nunca confirmar agendamento sem a ferramenta ter respondido; nunca contar ao cliente que executou uma ação interna.
- NÃO invente preço, prazo, endereço, telefone nem nome de produto que o perfil não tenha dito.
- Tudo em português do Brasil.`;

// Recorta o PRIMEIRO objeto JSON completo, contando chaves e respeitando
// aspas e escapes.
//
// A versão anterior ia do primeiro "{" ao ÚLTIMO "}" do texto. Parece
// equivalente e não é: quando o modelo escreve uma observação DEPOIS do JSON e
// essa frase contém uma chave — o que acontece porque o próprio prompt pede um
// formato cheio de chaves —, o último "}" cai dentro da prosa. O recorte então
// leva o objeto inteiro MAIS o texto solto, o JSON.parse lê o objeto com
// sucesso e estoura no que sobrou:
//
//   Unexpected non-whitespace character after JSON at position 3304
//
// Que foi exatamente o erro em produção. Contar chaves termina no fechamento
// certo e ignora tudo o que vier depois.
const recortarObjeto = (texto: string): string | null => {
  const inicio = texto.indexOf("{");
  if (inicio === -1) return null;

  let profundidade = 0;
  let dentroDeString = false;
  let escapado = false;

  for (let i = inicio; i < texto.length; i += 1) {
    const caractere = texto[i];

    if (dentroDeString) {
      if (escapado) {
        escapado = false;
      } else if (caractere === "\\") {
        escapado = true;
      } else if (caractere === '"') {
        dentroDeString = false;
      }
      // eslint-disable-next-line no-continue
      continue;
    }

    if (caractere === '"') {
      dentroDeString = true;
    } else if (caractere === "{") {
      profundidade += 1;
    } else if (caractere === "}") {
      profundidade -= 1;
      if (profundidade === 0) return texto.slice(inicio, i + 1);
    }
  }

  return null;
};

// Quebra de linha crua dentro de uma string é JSON inválido, e o campo "prompt"
// do agente tem dezenas de linhas: é o lugar mais provável de o modelo escrever
// o Enter de verdade em vez de \n. Aqui elas viram escape, em vez de a geração
// inteira ser perdida por causa disso.
const escaparControlesEmStrings = (texto: string): string => {
  let saida = "";
  let dentroDeString = false;
  let escapado = false;

  for (const caractere of texto) {
    if (dentroDeString) {
      if (escapado) {
        escapado = false;
        saida += caractere;
        // eslint-disable-next-line no-continue
        continue;
      }
      if (caractere === "\\") {
        escapado = true;
        saida += caractere;
        // eslint-disable-next-line no-continue
        continue;
      }
      if (caractere === '"') {
        dentroDeString = false;
        saida += caractere;
        // eslint-disable-next-line no-continue
        continue;
      }
      if (caractere === "\n") saida += "\\n";
      else if (caractere === "\r") saida += "\\r";
      else if (caractere === "\t") saida += "\\t";
      else saida += caractere;
      // eslint-disable-next-line no-continue
      continue;
    }

    if (caractere === '"') dentroDeString = true;
    saida += caractere;
  }

  return saida;
};

const parseJson = (raw: string): any => {
  // Cerca de código em qualquer posição, e não só no começo e no fim: o modelo
  // às vezes abre a cerca depois de uma frase de introdução.
  const limpo = String(raw || "")
    .replace(/```[a-z]*/gi, "")
    .trim();

  const objeto = recortarObjeto(limpo);
  if (!objeto) throw new Error("invalid_ai_response");

  try {
    return JSON.parse(objeto);
  } catch {
    // Segunda tentativa sobre o MESMO texto, sem nova chamada ao provedor: a
    // geração já foi paga, e perdê-la por uma quebra de linha seria cobrar duas
    // vezes pelo mesmo trabalho.
    return JSON.parse(escaparControlesEmStrings(objeto));
  }
};

const inteiro = (valor: any, min: number, max: number, padrao: number) => {
  const n = Number(valor);
  if (!Number.isFinite(n)) return padrao;
  return Math.min(max, Math.max(min, Math.round(n)));
};

// A saída do modelo é normalizada aqui, e não confiada. Nome de etiqueta com
// 80 caracteres quebra o Kanban, e funil sem etapa final de 100% quebra a
// previsão de faturamento.
const normalize = (bruto: any): EcosystemBlueprint => {
  const tags: BlueprintTag[] = (Array.isArray(bruto?.tags) ? bruto.tags : [])
    .map((tag: any, index: number) => ({
      name: String(tag?.name || "").trim().slice(0, 22),
      color: CORES_TAG[index % CORES_TAG.length],
      reason: String(tag?.reason || "").trim().slice(0, 160)
    }))
    .filter((tag: BlueprintTag) => tag.name.length >= 3)
    .slice(0, 8);

  const etapasBrutas = Array.isArray(bruto?.pipeline?.stages)
    ? bruto.pipeline.stages
    : [];

  const stages: BlueprintStage[] = etapasBrutas
    .map((stage: any) => ({
      name: String(stage?.name || "").trim().slice(0, 40),
      probability: inteiro(stage?.probability, 0, 100, 50)
    }))
    .filter((stage: BlueprintStage) => stage.name.length >= 2)
    .slice(0, 7);

  // A última etapa é fechamento: sem 100% ali, a previsão de receita nunca
  // fecha e o gestor vê um funil que não soma.
  if (stages.length) stages[stages.length - 1].probability = 100;

  return {
    tags,
    pipeline: {
      name: String(bruto?.pipeline?.name || "").trim().slice(0, 60) || "Funil de vendas",
      stages
    },
    agent: {
      name: String(bruto?.agent?.name || "").trim().slice(0, 60) || "Agente de atendimento",
      prompt: String(bruto?.agent?.prompt || "").trim()
    }
  };
};

export const generateEcosystemBlueprint = async (
  companyId: number,
  profile: CompanyProfile
): Promise<EcosystemBlueprint> => {
  const raw = await runPromptAi(
    companyId,
    SYSTEM,
    `Perfil da empresa:\n\n${describeProfileForPlanning(profile)}`,
    0.5,
    4000,
    ECOSYSTEM_CREDIT_COST
  );

  const blueprint = normalize(parseJson(raw));

  // Proposta vazia não vai para a tela de revisão: o gestor aprovaria o nada e
  // acharia que o sistema criou algo.
  if (!blueprint.tags.length || !blueprint.pipeline.stages.length) {
    throw new Error("invalid_ai_response");
  }

  return blueprint;
};

// Ferramentas sensíveis de administração da plataforma. Ficam de fora do
// agente gerado em qualquer empresa que não seja a dona do painel: criar
// empresa e disparar mensagem em grupo não são ações de atendimento.
const FERRAMENTAS_RESTRITAS = [
  "create_company",
  "list_plans",
  "get_company_groups",
  "send_group_message"
];

export const defaultAgentTools = (companyId: number): string[] =>
  AI_TOOL_CATALOG.map(tool => tool.name).filter(
    name => companyId === 1 || !FERRAMENTAS_RESTRITAS.includes(name)
  );

// Padrões de conversa do agente gerado. São os mesmos que a tela do agente
// aplica num agente novo: quem gera pelo assistente não deveria receber um
// agente pior configurado do que quem monta na mão.
export const buildDefaultAgentConfig = ({
  website,
  email
}: {
  website?: string | null;
  email?: string | null;
}): Record<string, any> => ({
  // Resposta longa em bloco único é o que mais denuncia robô no WhatsApp.
  splitMessagesEnabled: true,
  maxMessagesPerReply: 3,
  maxCharsPerMessage: 300,
  typingSimulationEnabled: true,
  typingDelayMinMs: 800,
  typingDelayMaxMs: 2500,
  // Áudio do cliente vira texto antes de chegar no modelo. Sem isso o agente
  // simplesmente ignora quem prefere mandar áudio, que é muita gente.
  audioEnabled: true,
  handoffNotificationEnabled: true,
  handoffNotificationEmail: String(email || "").trim() || "",
  // Canal que assume fica vazio: escolher o número do vendedor é decisão do
  // gestor. A mensagem já vem pronta para quando ele escolher.
  handoffChannelWhatsappId: "",
  handoffMessage: DEFAULT_HANDOFF_MESSAGE,
  siteUrl: String(website || "").trim() || ""
});

export interface ApplyResult {
  tags: { id: number; name: string }[];
  pipeline: { id: number; name: string } | null;
  agent: { id: number; name: string } | null;
  channel: { whatsappId: number; channelType: string } | null;
  skipped: string[];
}

export interface ApplyOptions {
  // Itens extras de conhecimento que o gestor cadastrou no assistente. Entram
  // junto com os dados da empresa, na criação do agente.
  knowledgeBase?: any[];
  // Canal escolhido no assistente. Sem ele o agente nasce desligado, que é o
  // padrão histórico: agente recém-gerado não deve atender cliente real antes
  // de alguém ler o prompt.
  channelBinding?: { whatsappId?: number | string | null; channelType?: string } | null;
  // Identificação preenchida no assistente, para a aba Identificação do agente
  // não abrir em branco depois de tudo ter sido gerado.
  identity?: Record<string, string> | null;
}

// Aplica o que foi aprovado. Idempotente por natureza: o que já existe com o
// mesmo nome é pulado, não duplicado. Sem isso, um segundo clique no botão
// deixaria a empresa com dois funis iguais e o Kanban ilegível.
export const applyEcosystemBlueprint = async (
  companyId: number,
  blueprint: EcosystemBlueprint,
  userId?: number,
  options: ApplyOptions = {}
): Promise<ApplyResult> => {
  const result: ApplyResult = {
    tags: [],
    pipeline: null,
    agent: null,
    channel: null,
    skipped: []
  };

  // ── Etiquetas ─────────────────────────────────────────────────────────────
  const existentes = await Tag.findAll({
    where: { companyId },
    attributes: ["id", "name"]
  });
  const nomesExistentes = new Set(
    existentes.map(tag => String(tag.name || "").trim().toLowerCase())
  );

  for (const tag of blueprint.tags) {
    const chave = tag.name.trim().toLowerCase();
    if (nomesExistentes.has(chave)) {
      result.skipped.push(`etiqueta "${tag.name}" já existia`);
      // eslint-disable-next-line no-continue
      continue;
    }
    try {
      // eslint-disable-next-line no-await-in-loop
      const criada = await CreateTagService({
        name: tag.name,
        color: tag.color,
        kanban: "0",
        companyId
      });
      result.tags.push({ id: criada.id, name: criada.name });
      nomesExistentes.add(chave);
    } catch (err: any) {
      // Uma etiqueta que falha não impede as outras nem o funil: o usuário
      // prefere 6 de 7 a nenhuma.
      result.skipped.push(`etiqueta "${tag.name}": ${err?.message}`);
    }
  }

  // ── Funil ─────────────────────────────────────────────────────────────────
  const funilExistente = await Pipeline.findOne({
    where: { companyId, name: blueprint.pipeline.name }
  });

  if (funilExistente) {
    result.skipped.push(`funil "${blueprint.pipeline.name}" já existia`);
    result.pipeline = {
      id: funilExistente.id,
      name: (funilExistente as any).name
    };
  } else {
    try {
      const totalFunis = await Pipeline.count({ where: { companyId } });
      const pipeline = await CreatePipelineService({
        name: blueprint.pipeline.name,
        companyId,
        // Primeiro funil da empresa vira o padrão. Do segundo em diante, não:
        // trocar o funil padrão de quem já opera muda para onde vão os cards
        // novos, sem ele pedir.
        isDefault: totalFunis === 0,
        stages: blueprint.pipeline.stages.map((stage, index) => ({
          name: stage.name,
          order: index,
          color: CORES_ETAPA[index % CORES_ETAPA.length],
          probability: stage.probability
        }))
      });
      result.pipeline = { id: pipeline.id, name: (pipeline as any).name };
    } catch (err: any) {
      result.skipped.push(`funil: ${err?.message}`);
    }
  }

  // ── Agente ────────────────────────────────────────────────────────────────
  if (blueprint.agent.prompt) {
    const agenteExistente = await Prompt.findOne({
      where: { companyId, name: blueprint.agent.name }
    });

    if (agenteExistente) {
      result.skipped.push(`agente "${blueprint.agent.name}" já existia`);
      result.agent = { id: agenteExistente.id, name: agenteExistente.name };
    } else {
      try {
        const [perfil, usuario] = await Promise.all([
          getCompanyProfile(companyId).catch(() => null),
          userId ? User.findByPk(userId).catch(() => null) : Promise.resolve(null)
        ]);

        const conhecimento = buildCompanyKnowledgeItem(perfil);
        const extras = Array.isArray(options.knowledgeBase)
          ? options.knowledgeBase.filter(item => item && (item.url || item.content))
          : [];

        // O agente nasce SEM canal ligado. Criar e já pendurar numa conexão
        // colocaria um agente recém-gerado respondendo cliente real antes de
        // alguém ter lido o prompt.
        const prompt = await Prompt.create({
          name: blueprint.agent.name,
          prompt: blueprint.agent.prompt,
          companyId,
          description: `Gerado a partir do perfil da empresa em ${new Date().toLocaleDateString("pt-BR")}.`,
          maxTokens: 800,
          temperature: 1,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          maxMessages: 10,
          provider: "openai",
          model: "gpt-4o-mini",
          // Créditos do sistema: quem acabou de assinar não tem chave própria
          // de provedor, e nascer em "company_default" deixaria o agente
          // gerado sem conseguir responder nada.
          aiUsageMode: "system",
          knowledgeBase: [conhecimento, ...extras].filter(Boolean),
          config: {
            ...buildDefaultAgentConfig({
              website: perfil?.website,
              email: usuario?.email
            }),
            identity: options.identity || {},
            toolPermissionMode: "explicit"
          }
        } as any);

        // Todas as ferramentas ligadas: o agente sai da geração já sabendo
        // consultar agenda, atualizar contato e trabalhar o funil. Nascer com
        // tudo desligado obrigava o gestor a descobrir, uma por uma, o que
        // precisava marcar para o agente deixar de ser só um chat.
        await SavePromptToolSettingsService({
          companyId,
          promptId: prompt.id,
          toolsEnabled: defaultAgentTools(companyId)
        }).catch((err: any) => {
          result.skipped.push(`ferramentas do agente: ${err?.message}`);
        });

        // Canal: só quando o gestor escolheu um no assistente. Vincular por
        // conta própria colocaria um agente recém-gerado respondendo cliente
        // real antes de alguém ter lido o prompt dele.
        if (options.channelBinding?.whatsappId) {
          try {
            await SavePromptChannelBindingService({
              companyId,
              promptId: prompt.id,
              channelType: options.channelBinding.channelType || "whatsapp",
              whatsappId: options.channelBinding.whatsappId,
              isActive: true,
              events: ["message_received"]
            });
            result.channel = {
              whatsappId: Number(options.channelBinding.whatsappId),
              channelType: options.channelBinding.channelType || "whatsapp"
            };
          } catch (err: any) {
            result.skipped.push(`canal do agente: ${err?.message}`);
          }
        }

        result.agent = { id: prompt.id, name: prompt.name };
      } catch (err: any) {
        result.skipped.push(`agente: ${err?.message}`);
      }
    }
  }

  logger.info(
    `[Ecossistema] empresa ${companyId} (usuário ${userId || "-"}): ` +
      `${result.tags.length} etiqueta(s), funil=${result.pipeline?.id || "-"}, ` +
      `agente=${result.agent?.id || "-"}, canal=${result.channel?.whatsappId || "-"}, ` +
      `${result.skipped.length} pulado(s)`
  );

  return result;
};
