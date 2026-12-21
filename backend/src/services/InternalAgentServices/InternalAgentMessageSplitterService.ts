import logger from "../../utils/logger";

export interface SplitMessagesConfig {
  splitMessagesEnabled: boolean;
  maxMessagesPerReply: number;
  maxCharsPerMessage: number;
  typingSimulationEnabled: boolean;
  typingDelayMinMs: number;
  typingDelayMaxMs: number;
  breakStrategy: "sentence" | "paragraph" | "smart";
}

export const DEFAULT_SPLIT_CONFIG: SplitMessagesConfig = {
  splitMessagesEnabled: false,
  maxMessagesPerReply: 4,
  maxCharsPerMessage: 300,
  typingSimulationEnabled: true,
  typingDelayMinMs: 800,
  typingDelayMaxMs: 2000,
  breakStrategy: "smart",
};

const URL_PATTERN = /https?:\/\/[^\s]+/g;
const PRICE_PATTERN = /R\$\s*[\d.,]+/g;
const DATE_PATTERN = /\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/g;
const TIME_PATTERN = /\d{1,2}h(?:\d{2})?|\d{1,2}:\d{2}/g;

const preservedTokens: Map<string, string> = new Map();
let tokenCounter = 0;

function tokenizePreserved(text: string): string {
  preservedTokens.clear();
  tokenCounter = 0;

  const patterns = [URL_PATTERN, PRICE_PATTERN, DATE_PATTERN, TIME_PATTERN];
  let result = text;

  for (const pattern of patterns) {
    pattern.lastIndex = 0;
    result = result.replace(pattern, (match) => {
      const token = `__TOKEN_${tokenCounter++}__`;
      preservedTokens.set(token, match);
      return token;
    });
  }

  return result;
}

function restoreTokens(text: string): string {
  let result = text;
  preservedTokens.forEach((original, token) => {
    result = result.split(token).join(original);
  });
  return result;
}

function splitBySentence(text: string, maxChars: number): string[] {
  const sentences = text.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || [text];
  const parts: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    const candidate = current ? `${current} ${sentence.trim()}` : sentence.trim();
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) parts.push(current.trim());
      current = sentence.trim();
    }
  }

  if (current.trim()) parts.push(current.trim());
  return parts.filter(Boolean);
}

// Linha que faz parte de uma lista (marcador, número, letra) ou que
// "apresenta" uma lista (termina com dois-pontos). Essas linhas ficam coladas
// na vizinha: uma lista picada em três mensagens não parece humano, parece bug.
const LIST_LINE = /^\s*(?:[•\-*▪◦]|\d{1,2}[.)]|[a-z][.)])\s+/i;
const LEADS_INTO_LIST = /:\s*$/;

// Divide o texto em parágrafos. Linha em branco sempre separa. Uma quebra
// simples também separa quando os dois lados são prosa (não lista, não
// título de lista): vários modelos escrevem parágrafos com um "\n" só, e
// sem isso a resposta ia inteira numa mensagem.
export function splitParagraphs(text: string): string[] {
  const blocos: string[] = [];
  text.split(/\n{2,}/).forEach(bloco => {
    const linhas = bloco.split("\n");
    let atual = "";
    linhas.forEach(linha => {
      if (!atual.trim()) {
        atual = linha;
        return;
      }
      const anterior = atual.split("\n").pop() || "";
      const cola =
        LIST_LINE.test(linha) ||
        LIST_LINE.test(anterior) ||
        LEADS_INTO_LIST.test(anterior.trim());
      if (cola) {
        atual = `${atual}\n${linha}`;
      } else {
        blocos.push(atual);
        atual = linha;
      }
    });
    if (atual.trim()) blocos.push(atual);
  });
  return blocos.map(p => p.trim()).filter(Boolean);
}

function splitByParagraph(text: string, maxChars: number): string[] {
  const paragraphs = splitParagraphs(text);
  const parts: string[] = [];

  for (const para of paragraphs) {
    if (para.length <= maxChars) {
      parts.push(para);
    } else {
      const sentences = splitBySentence(para, maxChars);
      parts.push(...sentences);
    }
  }

  return parts;
}

// Corte de emergência para uma parte que ainda excede o alvo: quebra no último
// espaço antes do limite. Só entra quando frase e parágrafo não bastaram.
function hardWrap(part: string, maxChars: number): string[] {
  if (part.length <= maxChars * 1.5) return [part];
  const out: string[] = [];
  let rest = part.trim();
  while (rest.length > maxChars * 1.5) {
    let cut = rest.lastIndexOf(" ", maxChars);
    if (cut < maxChars * 0.5) cut = maxChars;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

function splitSmart(text: string, maxChars: number): string[] {
  // Try paragraph first, then sentence
  if (splitParagraphs(text).length > 1) {
    return splitByParagraph(text, maxChars);
  }
  return splitBySentence(text, maxChars);
}

export function splitAgentReply(
  text: string,
  config: Partial<SplitMessagesConfig> = {}
): string[] {
  const merged: SplitMessagesConfig = { ...DEFAULT_SPLIT_CONFIG, ...config };

  if (!merged.splitMessagesEnabled || !text || text.trim().length === 0) {
    return [text];
  }

  // Resposta escrita em blocos (parágrafos) é "picada" SEMPRE, mesmo curta:
  // cada bloco vira uma mensagem, como uma pessoa digitando no celular. O
  // atalho "cabe em maxChars, manda inteiro" só vale para texto corrido, sem
  // parágrafo. Antes ele valia para tudo, e uma resposta de 290 caracteres em
  // três parágrafos (limite 300) saía num bloco só.
  const porParagrafo =
    merged.breakStrategy !== "sentence" && splitParagraphs(text).length > 1;

  if (!porParagrafo && text.length <= merged.maxCharsPerMessage) {
    return [text];
  }

  try {
    const tokenized = tokenizePreserved(text);
    const maxParts = Math.max(1, Math.floor(merged.maxMessagesPerReply) || 1);

    // Tamanho-alvo de cada parte: o maior entre o limite por mensagem e o
    // necessário para a resposta caber em maxMessagesPerReply partes IGUAIS.
    //
    // Antes o corte era só por "máx. chars" e o teto de mensagens era aplicado
    // depois, juntando tudo o que sobrava na última parte. Uma resposta de
    // 1.800 caracteres com 300/3 saía como 230 + 230 + 1.340: duas mensagens
    // curtas e o textão no fim, que é exatamente o que denuncia robô. Agora
    // sai como três blocos de ~600, cortados em fim de frase.
    const target = Math.max(
      merged.maxCharsPerMessage,
      Math.ceil(tokenized.length / maxParts)
    );

    let parts: string[];
    if (porParagrafo) {
      parts = splitByParagraph(tokenized, target);
    } else {
      switch (merged.breakStrategy) {
        case "paragraph":
          parts = splitByParagraph(tokenized, target);
          break;
        case "sentence":
          parts = splitBySentence(tokenized, target);
          break;
        default:
          parts = splitSmart(tokenized, target);
      }
    }

    // Uma frase maior que o alvo (o modelo às vezes escreve um parágrafo sem
    // ponto) ainda precisa caber: corta em espaço, nunca no meio da palavra.
    parts = parts.flatMap(part => hardWrap(part, target));

    // Se mesmo assim passou do teto (arredondamento do alvo, ou mais
    // parágrafos que mensagens permitidas), funde os pares MENORES vizinhos,
    // e não empilha tudo no fim. Parágrafos fundidos mantêm a linha em branco
    // entre eles para a mensagem continuar legível.
    const separador = porParagrafo ? "\n\n" : " ";
    while (parts.length > maxParts) {
      let melhor = 0;
      for (let i = 1; i < parts.length - 1; i += 1) {
        if (parts[i].length + parts[i + 1].length < parts[melhor].length + parts[melhor + 1].length) {
          melhor = i;
        }
      }
      parts.splice(melhor, 2, `${parts[melhor]}${separador}${parts[melhor + 1]}`.trim());
    }

    const restored = parts.map(restoreTokens).filter(p => p.trim().length > 0);

    return restored.length > 0 ? restored : [text];
  } catch (err) {
    logger.error("[InternalAgentMessageSplitter] Erro ao dividir mensagem:", err);
    return [text];
  }
}

// Instrução de escrita que acompanha a configuração de quebra: de nada
// adianta o divisor saber picar se o modelo devolve um parágrafo único de
// 900 caracteres. Vai para o system prompt dos agentes (WhatsApp e hub).
export function buildSplitPromptRules(
  config: Partial<SplitMessagesConfig> = {}
): string {
  const merged: SplitMessagesConfig = { ...DEFAULT_SPLIT_CONFIG, ...config };
  if (!merged.splitMessagesEnabled) {
    return "- Use quebras de linha para separar parágrafos e ideias.";
  }
  const blocos = Math.max(1, Math.floor(merged.maxMessagesPerReply) || 1);
  const chars = Math.max(80, Math.floor(merged.maxCharsPerMessage) || 300);
  return [
    `- Escreva como uma pessoa digitando no celular: responda em até ${blocos} bloco(s) curto(s), separados por UMA LINHA EM BRANCO.`,
    `- Cada bloco traz UMA ideia só, com 1 a 3 frases e no máximo ${chars} caracteres.`,
    "- Cada bloco é enviado como uma mensagem separada: não numere os blocos, não escreva \"continuando\" e não deixe uma frase pela metade entre blocos.",
    "- Lista (itens com • ou números) fica inteira dentro de um único bloco.",
    "- Pergunta ou chamada para o próximo passo vai sozinha no último bloco."
  ].join("\n");
}

export function getTypingDelay(config: Partial<SplitMessagesConfig> = {}): number {
  const merged: SplitMessagesConfig = { ...DEFAULT_SPLIT_CONFIG, ...config };
  if (!merged.typingSimulationEnabled) return 0;
  const min = merged.typingDelayMinMs;
  const max = merged.typingDelayMaxMs;
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export default { splitAgentReply, getTypingDelay, buildSplitPromptRules, DEFAULT_SPLIT_CONFIG };
