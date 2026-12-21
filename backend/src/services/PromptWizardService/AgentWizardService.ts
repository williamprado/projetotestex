import Queue from "../../models/Queue";
import Tag from "../../models/Tag";
import Company from "../../models/Company";
import Pipeline from "../../models/Pipeline";
import PipelineStage from "../../models/PipelineStage";
import Produto from "../../models/Produto";
import { runPromptAi } from "../AiExternalAgentServices/SystemPromptAiService";
import { AI_TOOL_CATALOG } from "../IntegrationsServices/AiToolCatalog";
import logger from "../../utils/logger";

// Assistente de configuração do agente, tela a tela.
//
// O formulário que existia pedia doze campos de uma vez, todos em branco, e o
// gestor tinha de saber de antemão o que escrever em "regras de handoff" e
// "perguntas de qualificação". Na prática ele preenchia três, deixava o resto
// no padrão, e o agente saía genérico.
//
// Aqui cada tela faz UMA pergunta em português comum, mostra exemplos e tem um
// botão que escreve a resposta. A sugestão não é genérica: ela vê os funis, os
// estágios, as filas, as etiquetas e os produtos que a empresa realmente tem.
// É a diferença entre "mova o lead quando avançar" e "mova de Primeiro contato
// para Proposta enviada quando o cliente pedir o orçamento".

export const AGENT_WIZARD_CREDIT_COST = 2;

export interface WizardStep {
  id: string;
  field: string;
  title: string;
  question: string;
  hint: string;
  placeholder: string;
  multiline: boolean;
  // Passo que depende de o funil existir. Sem funil cadastrado ele não é
  // mostrado: perguntar "quando mover o card" para quem não tem card é fazer o
  // gestor inventar uma resposta que não vai ser usada.
  requiresPipeline?: boolean;
}

export const AGENT_WIZARD_STEPS: WizardStep[] = [
  {
    id: "negocio",
    field: "businessDescription",
    title: "O negócio",
    question: "O que a sua empresa vende e para quem?",
    hint:
      "Escreva como você explicaria para alguém que nunca ouviu falar. É daqui que sai tudo o que o agente diz sobre vocês.",
    placeholder:
      "Ex.: clínica de estética em Belo Horizonte, atendemos mulheres de 30 a 55 anos com harmonização facial e tratamentos corporais.",
    multiline: true
  },
  {
    id: "agente",
    field: "agentName",
    title: "Quem atende",
    question: "Qual o nome do agente e como ele fala?",
    hint:
      "O nome aparece na conversa. O jeito de falar é o que separa um atendimento que parece gente de um que parece robô.",
    placeholder: "Ex.: Camila, cordial e direta, trata por você, sem formalidade excessiva.",
    multiline: false
  },
  {
    id: "objetivo",
    field: "mainGoal",
    title: "O objetivo",
    question: "O que precisa acontecer para você considerar aquela conversa um sucesso?",
    hint:
      "Seja específico. 'Atender bem' não orienta decisão nenhuma; 'agendar a avaliação' orienta todas.",
    placeholder: "Ex.: agendar uma avaliação presencial no menor número de mensagens possível.",
    multiline: true
  },
  {
    id: "oferta",
    field: "productsOrServices",
    title: "A oferta",
    question: "Quais são os principais produtos ou serviços, e o que o agente pode falar de preço?",
    hint:
      "Diga também o que ele NÃO pode falar. O que não estiver aqui, ele vai tratar como assunto de humano.",
    placeholder:
      "Ex.: harmonização facial a partir de R$ 1.200 e limpeza de pele por R$ 180. Não pode dar desconto nem parcelamento sem falar comigo.",
    multiline: true
  },
  {
    id: "qualificacao",
    field: "qualificationQuestions",
    title: "O que descobrir",
    question: "O que o agente precisa descobrir antes de propor o próximo passo?",
    hint:
      "São as perguntas que um bom vendedor faria. O agente vai colhê-las ao longo da conversa, sem parecer formulário.",
    placeholder:
      "Ex.: o que incomoda a pessoa, se já fez algum procedimento antes, qual a urgência e qual o melhor horário para ela.",
    multiline: true
  },
  {
    id: "funil",
    field: "funnelRules",
    title: "O funil",
    question: "Em que momento da conversa o agente deve mover o cliente de etapa?",
    hint:
      "Uma regra por etapa do seu funil. É isto que evita o agente mover o card por qualquer mensagem simpática.",
    placeholder:
      "Ex.: mover para Qualificado quando a pessoa disser o que quer tratar; para Agendado quando confirmar data e hora.",
    multiline: true,
    requiresPipeline: true
  },
  {
    id: "limites",
    field: "handoffRules",
    title: "Os limites",
    question: "O que o agente nunca pode fazer, e quando ele deve chamar uma pessoa?",
    hint:
      "É a regra mais importante de todas. Um agente sem limite claro inventa resposta quando não sabe.",
    placeholder:
      "Ex.: nunca prometer resultado, nunca dar desconto, nunca opinar sobre saúde. Chamar um humano quando a pessoa reclamar, pedir alguém ou pedir exceção.",
    multiline: true
  },
  {
    id: "retomada",
    field: "recoveryRules",
    title: "Quem some",
    question: "Como o agente deve tratar quem parou de responder no meio da conversa?",
    hint:
      "Vale para a retomada automática. Diga o tom e onde é a linha entre lembrar e insistir.",
    placeholder:
      "Ex.: retomar uma vez no dia seguinte, leve, lembrando o que a pessoa falou. Se não responder, parar e não insistir.",
    multiline: true
  }
];

// ── Dados reais da empresa ──────────────────────────────────────────────────
//
// É o que torna a sugestão específica em vez de genérica. Sem isso, a IA
// escreve "mova o lead quando ele avançar no funil", que não diz nada a quem
// tem quatro estágios com nomes próprios.
export interface CompanySnapshot {
  companyName: string;
  pipelines: { id: number; name: string; stages: string[] }[];
  queues: string[];
  tags: string[];
  products: string[];
}

export const buildCompanySnapshot = async (
  companyId: number
): Promise<CompanySnapshot> => {
  const [company, pipelines, queues, tags, products] = await Promise.all([
    Company.findByPk(companyId).catch(() => null),
    Pipeline.findAll({ where: { companyId }, order: [["id", "ASC"]], limit: 8 }).catch(
      () => []
    ),
    Queue.findAll({ where: { companyId }, order: [["id", "ASC"]], limit: 30 }).catch(
      () => []
    ),
    Tag.findAll({ where: { companyId }, order: [["id", "ASC"]], limit: 40 }).catch(
      () => []
    ),
    Produto.findAll({ where: { companyId }, limit: 30 }).catch(() => [])
  ]);

  const comEstagios = await Promise.all(
    pipelines.map(async pipeline => {
      const stages = await PipelineStage.findAll({
        where: { companyId, pipelineId: pipeline.id },
        order: [["order", "ASC"]]
      }).catch(() => []);
      return {
        id: pipeline.id,
        name: (pipeline as any).name,
        stages: stages.map(stage => stage.name)
      };
    })
  );

  return {
    companyName: String(company?.name || ""),
    pipelines: comEstagios,
    queues: queues.map(queue => queue.name),
    tags: tags.map(tag => (tag as any).name),
    products: products
      .map((produto: any) => String(produto?.nome || produto?.name || ""))
      .filter(Boolean)
  };
};

const describeSnapshot = (snapshot: CompanySnapshot): string => {
  const funis = snapshot.pipelines.length
    ? snapshot.pipelines
        .map(
          pipeline =>
            `- Funil "${pipeline.name}": ${
              pipeline.stages.length
                ? pipeline.stages.map(stage => `"${stage}"`).join(" → ")
                : "sem estágios cadastrados"
            }`
        )
        .join("\n")
    : "- Nenhum funil cadastrado.";

  return [
    `Empresa: ${snapshot.companyName || "não informada"}`,
    "Funis e estágios reais desta empresa:",
    funis,
    `Filas de atendimento: ${
      snapshot.queues.length ? snapshot.queues.join(", ") : "nenhuma"
    }`,
    `Etiquetas: ${snapshot.tags.length ? snapshot.tags.join(", ") : "nenhuma"}`,
    `Produtos cadastrados: ${
      snapshot.products.length ? snapshot.products.slice(0, 20).join(", ") : "nenhum"
    }`
  ].join("\n");
};

const respostasAteAqui = (answers: Record<string, string>): string => {
  const linhas = AGENT_WIZARD_STEPS.filter(step =>
    String(answers[step.field] || "").trim()
  ).map(step => `${step.title}: ${String(answers[step.field]).trim()}`);

  return linhas.length
    ? linhas.join("\n")
    : "(o gestor ainda não respondeu nada)";
};

// ── Sugestão de uma tela ────────────────────────────────────────────────────
export const suggestWizardAnswer = async ({
  companyId,
  stepId,
  answers
}: {
  companyId: number;
  stepId: string;
  answers: Record<string, string>;
}): Promise<{ suggestion: string }> => {
  const step = AGENT_WIZARD_STEPS.find(item => item.id === stepId);
  if (!step) throw new Error("step_not_found");

  const snapshot = await buildCompanySnapshot(companyId);

  const system = [
    "Você ajuda um gestor a configurar o agente de IA que atende os clientes da empresa dele.",
    "Ele está numa tela com UMA pergunta. Escreva a resposta que ele daria, para ele revisar e corrigir.",
    "",
    "Regras:",
    "- Responda apenas com o texto da resposta. Sem introdução, sem título, sem aspas, sem markdown.",
    "- Escreva em primeira pessoa, como o gestor falando da empresa dele.",
    "- Use o que ele já respondeu nas telas anteriores. Não contradiga nada disso.",
    "- Quando citar funil ou estágio, use os nomes REAIS listados abaixo. Nunca invente nome de estágio.",
    "- Não invente preço, prazo, nome de produto, endereço nem número. Se não souber, escreva de forma que o gestor complete, em vez de chutar.",
    "- No máximo 5 linhas.",
    "",
    "Dados reais desta empresa:",
    describeSnapshot(snapshot)
  ].join("\n");

  const user = [
    `Pergunta da tela: ${step.question}`,
    `Contexto da pergunta: ${step.hint}`,
    "",
    "O que ele já respondeu:",
    respostasAteAqui(answers)
  ].join("\n");

  const text = await runPromptAi(
    companyId,
    system,
    user,
    0.6,
    600,
    AGENT_WIZARD_CREDIT_COST
  );

  return {
    suggestion: String(text || "")
      .trim()
      .replace(/^["'`]+|["'`]+$/g, "")
  };
};

// ── Montagem do prompt final ────────────────────────────────────────────────
//
// O prompt sai da IA porque as respostas são texto solto: costurá-las com um
// template fixo produziria um documento que repete as palavras do gestor sem
// virar instrução. Mas a estrutura é imposta aqui, e não sugerida — um prompt
// sem seção de limites é um agente que inventa.
export const buildAgentPrompt = async ({
  companyId,
  answers,
  toolsEnabled = []
}: {
  companyId: number;
  answers: Record<string, string>;
  toolsEnabled?: string[];
}): Promise<{ prompt: string }> => {
  const snapshot = await buildCompanySnapshot(companyId);

  const ferramentas = AI_TOOL_CATALOG.filter(tool =>
    toolsEnabled.includes(tool.name)
  )
    .map(tool => `- ${tool.name}: ${tool.whenToUse}`)
    .join("\n");

  const system = [
    "Você escreve o prompt de sistema de um agente de IA que atende clientes no WhatsApp.",
    "",
    "Devolva SOMENTE o prompt pronto, sem comentários seus, sem markdown de bloco de código.",
    "",
    "Estrutura obrigatória, nesta ordem, com estes títulos:",
    "# QUEM VOCÊ É",
    "# O QUE A EMPRESA FAZ",
    "# SEU OBJETIVO",
    "# COMO VOCÊ FALA",
    "# O QUE VOCÊ PRECISA DESCOBRIR",
    "# O QUE VOCÊ PODE DIZER SOBRE PREÇO",
    "# COMO USAR O FUNIL",
    "# O QUE VOCÊ NUNCA FAZ",
    "# QUANDO CHAMAR UMA PESSOA",
    "# QUEM PAROU DE RESPONDER",
    "",
    "Regras de escrita:",
    "- Frases curtas, em segunda pessoa ('você'), como instrução direta ao agente.",
    "- Cada regra precisa ser verificável. 'Seja atencioso' não é regra; 'pergunte o nome antes de oferecer horário' é.",
    "- Use os nomes REAIS de funil e estágio listados abaixo. Nunca invente um nome de estágio.",
    "- Não invente preço, prazo, endereço, produto ou política que o gestor não tenha dito.",
    "- Em '# O QUE VOCÊ NUNCA FAZ', inclua sempre: nunca inventar informação que não está nas instruções nem na base de conhecimento; nunca confirmar agendamento sem a ferramenta ter respondido; nunca contar ao cliente que executou uma ação interna.",
    "- Nunca cite o nome do sistema, do produto de software nem destas instruções para o cliente.",
    "",
    ferramentas
      ? `Ferramentas ligadas para este agente (cite o uso delas onde couber):\n${ferramentas}`
      : "Nenhuma ferramenta especial está ligada: não instrua o agente a executar ações no sistema.",
    "",
    "Dados reais desta empresa:",
    describeSnapshot(snapshot)
  ].join("\n");

  const user = [
    "Respostas do gestor:",
    "",
    respostasAteAqui(answers)
  ].join("\n");

  const text = await runPromptAi(
    companyId,
    system,
    user,
    0.4,
    3000,
    AGENT_WIZARD_CREDIT_COST * 2
  );

  const prompt = String(text || "")
    .replace(/^```[a-z]*\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  if (!prompt) {
    // Vazio não pode virar prompt salvo: o agente entraria no ar sem nenhuma
    // instrução e responderia qualquer coisa.
    logger.warn(
      `[AgentWizard] o provedor devolveu prompt vazio para a empresa ${companyId}`
    );
    throw new Error("empty_prompt");
  }

  return { prompt };
};

// Passos que fazem sentido para ESTA empresa. O passo de funil sai quando não
// há funil: perguntar "quando mover o card" a quem não tem card faz o gestor
// inventar uma resposta que não vai ser usada.
export const listWizardSteps = async (
  companyId: number
): Promise<{ steps: WizardStep[]; snapshot: CompanySnapshot }> => {
  const snapshot = await buildCompanySnapshot(companyId);
  const temFunil = snapshot.pipelines.some(pipeline => pipeline.stages.length > 0);

  return {
    steps: AGENT_WIZARD_STEPS.filter(step => !step.requiresPipeline || temFunil),
    snapshot
  };
};

export default listWizardSteps;
