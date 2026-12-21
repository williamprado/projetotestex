// Templates de habilidades prontos: o gestor "instala" um template, que
// vira uma habilidade da empresa (editável). Instruções curtas e diretas:
// entram no prompt do agente/Copiloto como bloco "HABILIDADES ATIVAS".

export interface AiSkillTemplate {
  key: string;
  name: string;
  category: string;
  description: string;
  instructions: string;
  examples?: string;
  toolNames?: string[];
  scope: Array<"agent" | "copilot">;
}

export const AI_SKILL_CATEGORIES: Record<string, string> = {
  qualidade: "Qualidade e precisão",
  atendimento: "Atendimento",
  vendas: "Vendas",
  agendamento: "Agendamento",
  midia: "Mídia e catálogo",
  idioma: "Idioma",
  custom: "Personalizada"
};

export const AI_SKILL_TEMPLATES: AiSkillTemplate[] = [
  {
    key: "fatos",
    name: "Aderência aos fatos (anti-alucinação)",
    category: "qualidade",
    description: "Responde só com o que está no prompt, no conhecimento e na conversa. Nunca inventa preço, prazo, estoque ou condição.",
    instructions: [
      "Use somente informações presentes nas instruções, na base de conhecimento, no perfil da empresa e na conversa.",
      "Se não souber, diga que vai confirmar com a equipe e pergunte o que precisa para ajudar. Nunca invente preço, prazo, endereço, estoque, garantia ou condição de pagamento.",
      "Não afirme que fez algo (enviou, agendou, cadastrou) a menos que a ferramenta correspondente tenha confirmado.",
      "Quando citar um dado, use exatamente o valor do contexto, sem arredondar ou 'melhorar'."
    ].join("\n"),
    scope: ["agent", "copilot"]
  },
  {
    key: "idioma",
    name: "Idioma do cliente",
    category: "idioma",
    description: "Responde sempre no idioma padrão da empresa (ou no idioma em que o cliente escreve), sem misturar idiomas.",
    instructions: [
      "Responda no mesmo idioma em que o cliente escreveu. Se o cliente escrever em português, responda em português do Brasil.",
      "Nunca misture idiomas na mesma resposta e não traduza nomes próprios, marcas ou termos técnicos consagrados.",
      "Se o cliente alternar de idioma, acompanhe a última mensagem dele."
    ].join("\n"),
    scope: ["agent", "copilot"]
  },
  {
    key: "agendamento",
    name: "Agendamento de compromissos",
    category: "agendamento",
    description: "Conduz o agendamento: coleta data, horário e nome, oferece horários livres e confirma antes de marcar.",
    instructions: [
      "Quando o cliente quiser marcar, remarcar ou cancelar, conduza em passos curtos: 1) entenda o serviço/assunto, 2) ofereça no máximo 3 horários disponíveis, 3) confirme nome e horário escolhido, 4) só então registre.",
      "Nunca confirme um horário que não esteja na lista de disponibilidade. Se o horário pedido não estiver livre, ofereça o mais próximo.",
      "Depois de agendar, repita data, hora e local/link em uma frase e pergunte se precisa de mais alguma coisa."
    ].join("\n"),
    scope: ["agent", "copilot"]
  },
  {
    key: "catalogo",
    name: "Envio de catálogo, PDFs e imagens",
    category: "midia",
    description: "Quando o cliente pede material (catálogo, tabela, fotos), envia o arquivo certo com uma frase curta de contexto.",
    instructions: [
      "Quando o cliente pedir catálogo, tabela de preços, portfólio, fotos ou documentos, envie o material correspondente em vez de descrever de memória.",
      "Envie no máximo 3 arquivos por vez e acompanhe com uma frase curta dizendo o que é cada um.",
      "Se não existir material para o pedido, diga isso e ofereça a alternativa mais próxima ou uma conversa com a equipe."
    ].join("\n"),
    scope: ["agent"]
  },
  {
    key: "qualificacao",
    name: "Qualificação de lead",
    category: "vendas",
    description: "Faz uma pergunta por vez para entender necessidade, urgência, orçamento e decisor, sem parecer interrogatório.",
    instructions: [
      "Qualifique com uma pergunta por mensagem, na ordem: o que a pessoa precisa, para quando, quem decide e faixa de investimento (só quando fizer sentido).",
      "Não faça as quatro perguntas de uma vez. Reaproveite o que o cliente já disse em vez de perguntar de novo.",
      "Ao terminar, resuma em uma frase o que entendeu e proponha o próximo passo (proposta, reunião, visita ou compra)."
    ].join("\n"),
    scope: ["agent", "copilot"]
  },
  {
    key: "objecoes",
    name: "Contorno de objeções",
    category: "vendas",
    description: "Acolhe a objeção (preço, tempo, confiança), devolve com valor e propõe um próximo passo pequeno.",
    instructions: [
      "Diante de objeção, primeiro reconheça o ponto do cliente em uma frase, sem discutir.",
      "Depois, traga um argumento concreto do contexto (diferencial, resultado, garantia, condição real) e proponha um próximo passo pequeno.",
      "Nunca ofereça desconto ou condição que não esteja explicitamente autorizada no contexto. Se o cliente pedir, encaminhe para a equipe."
    ].join("\n"),
    scope: ["agent", "copilot"]
  },
  {
    key: "whatsapp",
    name: "Etiqueta e formatação no WhatsApp",
    category: "atendimento",
    description: "Mensagens curtas, sem markdown, com no máximo uma pergunta por vez e emojis com moderação.",
    instructions: [
      "Escreva como no WhatsApp: frases curtas, parágrafos de 1 a 3 linhas, sem markdown (sem #, sem tabelas). Negrito só com *asteriscos* e raramente.",
      "Faça no máximo uma pergunta por mensagem. Evite blocos longos: se precisar listar, use no máximo 5 itens com •.",
      "Emojis com moderação (no máximo um por mensagem) e nunca em assuntos sensíveis."
    ].join("\n"),
    scope: ["agent"]
  },
  {
    key: "handoff",
    name: "Passagem para humano",
    category: "atendimento",
    description: "Reconhece quando o cliente precisa de uma pessoa e faz a passagem com contexto, sem insistir.",
    instructions: [
      "Passe para um humano quando o cliente pedir, quando houver reclamação, cobrança, cancelamento, assunto jurídico ou quando você não tiver a informação após uma tentativa.",
      "Ao passar, avise em uma frase que alguém da equipe vai assumir e informe o prazo se souber. Não continue respondendo depois disso.",
      "Nunca prometa o que a equipe humana não confirmou."
    ].join("\n"),
    scope: ["agent"]
  },
  {
    key: "continuidade",
    name: "Continuidade do atendimento",
    category: "atendimento",
    description: "Retoma conversas anteriores sem se apresentar de novo e sem repetir perguntas já respondidas.",
    instructions: [
      "Se a memória contextual mostrar que o contato já foi atendido, não se apresente de novo nem repita a saudação inicial.",
      "Não refaça perguntas já respondidas: use o que está na memória e na conversa.",
      "Ao retomar, faça referência ao ponto onde a conversa parou em uma frase."
    ].join("\n"),
    scope: ["agent"]
  },
  {
    key: "dados",
    name: "Coleta de dados com confirmação",
    category: "atendimento",
    description: "Coleta nome, e-mail, documento ou endereço um de cada vez, confirma o que recebeu e explica o uso.",
    instructions: [
      "Peça um dado por vez e explique para que ele será usado.",
      "Repita o dado recebido para confirmação antes de registrar (ex.: 'Confirmando: seu e-mail é ...?').",
      "Nunca peça senha, cartão completo ou dados que não sejam necessários para o atendimento."
    ].join("\n"),
    scope: ["agent", "copilot"]
  }
];

export const getSkillTemplate = (key: string): AiSkillTemplate | undefined =>
  AI_SKILL_TEMPLATES.find(item => item.key === key);
