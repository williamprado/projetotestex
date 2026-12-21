// Blindagem contra modelos de raciocínio nas respostas ao cliente.
//
// Modelos como Nemotron 3 Super, Qwen3 e DeepSeek-R1 "pensam" antes de
// responder. Em alguns provedores esse raciocínio vem dentro do próprio
// content, entre <think>...</think>, ou nem isso: vem cru, em inglês, começando
// por "Okay, let me start by looking at the conversation history...". Foi isso
// que chegou no Direct de um cliente. Duas defesas:
//
// 1. Pedir ao provedor para NÃO pensar (chat_template_kwargs.enable_thinking),
//    que é o parâmetro documentado da NVIDIA para Nemotron 3 e que os templates
//    de Qwen3 também leem. Template que não conhece a variável a ignora.
// 2. Tirar da resposta qualquer bloco de raciocínio que ainda escape.

// Parâmetros extras por provedor. No SDK da OpenAI para Node, chaves fora do
// contrato vão no corpo da requisição como estão; é assim que o parâmetro
// chega ao NIM. Só a NVIDIA recebe: mandar chave desconhecida para a OpenAI
// dá 400.
export const providerRequestExtras = (
  provider?: string | null
): Record<string, any> => {
  if (String(provider || "").toLowerCase() === "nvidia") {
    return { chat_template_kwargs: { enable_thinking: false } };
  }
  // OpenRouter: modelos de raciocínio (ex.: qwen3.7-flash) gastam o max_tokens
  // inteiro pensando e devolvem content vazio — exatamente o bug da resposta
  // muda. O parâmetro unificado do OpenRouter desliga o thinking; modelos
  // sem raciocínio ignoram. Validado em produção: 1,2s e tool_calls corretos.
  if (String(provider || "").toLowerCase() === "openrouter") {
    return { reasoning: { enabled: false } };
  }
  return {};
};

const BLOCOS = [
  /<think>[\s\S]*?<\/think>/gi,
  /<thinking>[\s\S]*?<\/thinking>/gi,
  /<reasoning>[\s\S]*?<\/reasoning>/gi,
  /<analysis>[\s\S]*?<\/analysis>/gi
];

export const stripReasoning = (text?: string | null): string => {
  let out = String(text || "");
  if (!out.trim()) return "";

  for (const bloco of BLOCOS) out = out.replace(bloco, "");

  // Bloco aberto e nunca fechado (o modelo estourou o limite de tokens no
  // meio do raciocínio): o que vem depois do último fechamento é a resposta;
  // sem fechamento nenhum, sobra o que veio antes da abertura.
  const abre = out.search(/<(think|thinking|reasoning|analysis)>/i);
  if (abre !== -1) {
    out = out.slice(0, abre);
  }

  return out.replace(/\n{3,}/g, "\n\n").trim();
};

export default stripReasoning;
