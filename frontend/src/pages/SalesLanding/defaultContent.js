// Conteúdo PADRÃO da landing de vendas (editável pelo superadmin em
// /admin/pagina-vendas — salvo como JSON no Setting "landingPageContent").
// Tema: verde (#10b981) + azul (#2563eb).

const defaultContent = {
  brand: {
    name: "AtendZappy",
    logoUrl: "",
    primaryColor: "#10b981",
    secondaryColor: "#2563eb"
  },
  navbar: {
    links: [
      { label: "Funcionalidades", href: "#funcionalidades" },
      { label: "Como funciona", href: "#como-funciona" },
      { label: "Exemplos de uso", href: "#depoimentos" },
      { label: "FAQ", href: "#faq" }
    ],
    loginLabel: "Entrar",
    ctaLabel: "Conhecer a plataforma",
    ctaHref: "/login",
    ctaNewTab: false
  },
  hero: {
    badges: ["Construtor de Fluxos Visual", "Atendimento com IA 24/7"],
    title: "Automatize seu Atendimento com IA",
    highlight: "Atendimento",
    subtitle:
      "Plataforma completa para gestão de atendimento multicanal com construtor de fluxos drag-and-drop, chatbots inteligentes, CRM de vendas e integração com IA.",
    primaryCta: { label: "Conhecer a plataforma", href: "/login" },
    secondaryCta: { label: "Falar com o Comercial", href: "https://wa.me/5577920107149?text=Ol%C3%A1%21%20Gostaria%20de%20conhecer%20o%20WA%20Painel%20para%20minha%20empresa" },
    stats: [
      { value: "30+", label: "Tipos de automação" },
      { value: "CRM", label: "Funil e acompanhamento" },
      { value: "24/7", label: "Atendimento com IA" },
      { value: "Voz", label: "Ligações e IA integradas" }
    ]
  },
  audiences: {
    title: "Para quem é a plataforma?",
    items: [
      { icon: "🏥", name: "Clínicas e Consultórios", detail: "Agendamentos e lembretes automáticos" },
      { icon: "⚖️", name: "Escritórios de Advocacia", detail: "Triagem de casos e clientes" },
      { icon: "📊", name: "Contabilidades", detail: "Documentos e declarações" },
      { icon: "🏠", name: "Imobiliárias", detail: "Atendimento de leads 24h" },
      { icon: "🚀", name: "Startups e E-commerces", detail: "Suporte que escala com você" },
      { icon: "🛠️", name: "Prestadores de Serviço", detail: "Orçamentos e follow-up automáticos" }
    ]
  },
  features: {
    title: "Tudo que você precisa para escalar vendas",
    highlight: "escalar vendas",
    subtitle:
      "Plataforma de atendimento com construtor visual, chatbots inteligentes e integrações poderosas.",
    items: [
      {
        icon: "🧩",
        title: "Construtor de Fluxos Visual",
        description:
          "Monte automações arrastando blocos, sem código. Mais de 30 tipos de nós para criar qualquer jornada de atendimento."
      },
      {
        icon: "📈",
        title: "Dashboard em Tempo Real",
        description:
          "Métricas de atendimento, tempo de resposta e desempenho da equipe ao vivo, com relatórios de distribuição."
      },
      {
        icon: "📣",
        title: "Campanhas e Disparos",
        description:
          "Dispare campanhas em massa com variações geradas por IA e acompanhe entregas e respostas em tempo real."
      },
      {
        icon: "🤖",
        title: "Assistente com IA",
        description:
          "Chatbot com ChatGPT integrado que responde, qualifica e transfere para humanos no momento certo."
      },
      {
        icon: "🗂️",
        title: "CRM e Funil de Vendas",
        description:
          "Kanban de oportunidades, automações de etapa, sequência de ligações e gestão completa de leads."
      },
      {
        icon: "📊",
        title: "Relatórios Detalhados",
        description:
          "Ranking de atendentes, relatórios estratégicos e métricas de qualidade em tempo real."
      }
    ],
    tags: ["Áudio", "Botões de Resposta", "Transferência Inteligente", "Respostas Rápidas", "Chamadas", "Multi-sessões", "Agendamentos", "Webhooks", "API", "OpenAI"]
  },
  steps: {
    title: "Comece a usar em minutos",
    subtitle: "Quatro passos simples para automatizar seu WhatsApp. Sem burocracia, sem complicação.",
    items: [
      { title: "Conecte seus canais", description: "Escaneie o QR Code e conecte WhatsApp, ou use a API oficial." },
      { title: "Configure sua equipe", description: "Crie departamentos, adicione atendentes e defina permissões." },
      { title: "Monte suas automações", description: "Use o construtor visual para criar fluxos e chatbots com IA." },
      { title: "Acompanhe os resultados", description: "Dashboard em tempo real com métricas de atendimento e vendas." }
    ]
  },
  why: {
    title: "Por que escolher a nossa plataforma?",
    subtitle:
      "Transforme seu atendimento com automação inteligente e veja os resultados desde o primeiro dia.",
    items: [
      "Respostas instantâneas 24/7 para leads",
      "Chatbots inteligentes 24/7",
      "Dashboard com métricas em tempo real",
      "Funil automatizado até o fechamento",
      "Redução drástica no tempo de espera",
      "Ranking de performance da equipe",
      "Qualificação automática com IA",
      "Transferência com contexto completo",
      "Relatórios para decisões estratégicas",
      "Carteira de clientes para follow-up",
      "Métricas de qualidade em tempo real",
      "Controle total de permissões"
    ]
  },
  testimonials: {
    title: "Exemplos de uso",
    highlight: "",
    subtitle: "Relatos fornecidos e autorizados pelos responsáveis.",
    items: []
  },
  finalCta: {
    title: "WhatsApp, ligações e IA no mesmo CRM",
    subtitle: "Conheça os recursos e as condições comerciais para sua operação.",
    label: "Conhecer a plataforma",
    href: "/login"
  },
  layout: { order: ["para-quem", "funcionalidades", "como-funciona", "beneficios", "depoimentos", "sobre", "faq", "contato"], hidden: [] },
  about: {
    tagline: "Automação inteligente para atendimento multicanal",
    subtitle:
      "Plataforma completa para empresas que buscam escalar seu atendimento com qualidade e eficiência.",
    title: "O que é a plataforma?",
    description:
      "Uma plataforma completa de atendimento multicanal com foco em automação inteligente, desenvolvida para empresas que buscam escalar seu atendimento sem perder a qualidade.",
    bullets: [
      "Construtor de fluxos visual drag-and-drop",
      "Integração com OpenAI (ChatGPT)",
      "WhatsApp Business e API oficial",
      "CRM completo com funil de vendas",
      "Condições comerciais definidas no plano"
    ],
    missionTitle: "Nossa missão",
    mission:
      "Democratizar o acesso a ferramentas de automação de atendimento, oferecendo tecnologia de ponta a um preço acessível."
  },
  faq: {
    title: "Perguntas Frequentes",
    subtitle: "Respostas rápidas para as dúvidas mais comuns.",
    items: [
      {
        question: "Funciona com WhatsApp Oficial?",
        answer:
          "Sim! Suportamos a API oficial do WhatsApp Business, garantindo estabilidade, segurança e conformidade com as políticas do WhatsApp. Você pode conectar múltiplos números na mesma plataforma."
      },
      {
        question: "O chatbot consegue transferir para um humano?",
        answer:
          "Sim. O fluxo pode transferir o atendimento para um departamento ou atendente específico a qualquer momento, levando todo o histórico da conversa."
      },
      {
        question: "Preciso de conhecimento técnico para usar?",
        answer:
          "Não. O construtor de fluxos é visual (arrastar e soltar) e a plataforma foi desenhada para ser usada por qualquer pessoa do time."
      },
      {
        question: "Como funciona o suporte?",
        answer:
          "Suporte humano via WhatsApp e e-mail, além de central de ajuda com tutoriais em vídeo passo a passo."
      },
      {
        question: "Quantos números de WhatsApp posso conectar?",
        answer:
          "Depende do seu plano — há opções de 1 número até conexões ilimitadas para operações maiores."
      },
      {
        question: "Tem fidelidade ou multa de cancelamento?",
        answer: "Consulte o plano e as condições de contratação aprovadas pela equipe responsável."
      },
      {
        question: "Posso integrar com outros sistemas?",
        answer:
          "Sim. A plataforma tem API aberta, webhooks e integrações nativas com n8n, Google Sheets, Typebot e outros."
      },
      {
        question: "Como funciona a IA de atendimento?",
        answer:
          "A IA usa o ChatGPT treinado com as informações do seu negócio para responder clientes 24/7, qualificar leads e agendar atendimentos."
      }
    ],
    footerText: "Não encontrou o que procurava?",
    footerLinkLabel: "Entre em contato",
    footerLinkHref: "#contato"
  },
  pricing: {
    enabled: false,
    title: "Escolha o plano para sua operação",
    subtitle: "Compare os recursos e escolha como começar.",
    planIds: [],
    featuredPlanId: null,
    buttonLabel: "Escolher plano"
  },
  footer: {
    description: "Plataforma de automação de atendimento multicanal com IA.",
    columns: [
      {
        title: "Produto",
        links: [
          { label: "Funcionalidades", href: "#funcionalidades" },
          { label: "Como funciona", href: "#como-funciona" },
          { label: "FAQ", href: "#faq" }
        ]
      },
      {
        title: "Conteúdo",
        links: [
          { label: "Exemplos de uso", href: "#depoimentos" },
          { label: "Sobre", href: "#sobre" }
        ]
      },
      {
        title: "Legal",
        links: [
          { label: "Termos de Uso", href: "/termos-de-servico" },
          { label: "Privacidade", href: "/politica-de-privacidade" }
        ]
      }
    ],
    whatsappNumber: "",
    instagramUrl: "",
    copyright: "Todos os direitos reservados."
  }
};

export default defaultContent;

// Merge raso por seção: o que o superadmin salvou vence; seções ausentes
// caem no padrão (permite evoluir o default sem quebrar JSONs antigos).
export const mergeContent = saved => {
  if (!saved || typeof saved !== "object") return defaultContent;
  const merged = {};
  Object.keys(defaultContent).forEach(section => {
    merged[section] = {
      ...defaultContent[section],
      ...(saved[section] || {})
    };
  });
  // Existing records retain their historical destinations until the editor explicitly changes them.
  if (!Object.prototype.hasOwnProperty.call(saved.navbar || {}, "ctaHref")) delete merged.navbar.ctaHref;
  if (!saved.hero?.primaryCta) merged.hero.primaryCta = { label: defaultContent.hero.primaryCta.label, href: "/cadastro" };
  if (!saved.hero?.secondaryCta) merged.hero.secondaryCta = { label: defaultContent.hero.secondaryCta.label, href: "#contato" };
  if (!saved.finalCta?.href) merged.finalCta.href = saved.hero?.primaryCta?.href || "/cadastro";
  merged.supportWidgetEnabled = saved.supportWidgetEnabled !== false;
  return merged;
};
