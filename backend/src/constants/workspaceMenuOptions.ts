export interface WorkspaceMenuOption {
  menuKey: string;
  label: string;
  group: string;
  defaultVisible: boolean;
  protected: boolean;
  // Ferramentas administrativas exclusivas da conta do superadmin — só
  // aparecem na Personalização de Menus (e no menu) do superadmin.
  superOnly?: boolean;
}

export const WORKSPACE_MENU_OPTIONS: WorkspaceMenuOption[] = [
  { menuKey: "guia-configuracao", label: "Guia de configuração", group: "Início", defaultVisible: true, protected: false },
  { menuKey: "dashboard", label: "Dashboard", group: "Gestão", defaultVisible: true, protected: false },
  { menuKey: "relatorios", label: "Relatórios", group: "Gestão", defaultVisible: true, protected: false },
  { menuKey: "disparos", label: "Disparos de Campanhas", group: "Campanhas", defaultVisible: true, protected: false },
  { menuKey: "campanhas", label: "Campanhas por Frase", group: "Campanhas", defaultVisible: true, protected: false },
  { menuKey: "chat-interno", label: "Chat Interno", group: "Comunicação", defaultVisible: true, protected: false },
  { menuKey: "aquecimento", label: "Aquecimento", group: "Ferramentas", defaultVisible: true, protected: false },
  { menuKey: "chips", label: "Chips", group: "Sistema", defaultVisible: true, protected: false },
  { menuKey: "agente-ia", label: "Agentes", group: "IA", defaultVisible: true, protected: false },
  { menuKey: "construtor-fluxo", label: "Construtor de Fluxo", group: "Automação", defaultVisible: true, protected: false },
  { menuKey: "automacoes", label: "Automações", group: "Automação", defaultVisible: true, protected: false },
  { menuKey: "chat-agendamento", label: "Chat Agendamento", group: "Agenda", defaultVisible: true, protected: false },
  { menuKey: "compromissos", label: "Compromissos", group: "Agenda", defaultVisible: true, protected: false },
  { menuKey: "conversas", label: "Conversas", group: "Comunicação", defaultVisible: true, protected: false },
  { menuKey: "chamadas", label: "Chamadas", group: "Comunicação", defaultVisible: true, protected: false },
  { menuKey: "crm-kanban", label: "CRM Kanban", group: "CRM", defaultVisible: true, protected: false },
  { menuKey: "etiquetas", label: "Etiquetas", group: "CRM", defaultVisible: true, protected: false },
  { menuKey: "contatos", label: "Contatos", group: "CRM", defaultVisible: true, protected: false },
  { menuKey: "leads", label: "Leads", group: "CRM", defaultVisible: true, protected: false },
  { menuKey: "clientes", label: "Clientes", group: "CRM", defaultVisible: true, protected: false },
  { menuKey: "usuarios", label: "Usuários", group: "Sistema", defaultVisible: true, protected: false },
  { menuKey: "gestao-grupos", label: "Gestão de Grupos", group: "Sistema", defaultVisible: true, protected: false },
  { menuKey: "follow-ups", label: "Follow-ups", group: "CRM", defaultVisible: true, protected: false },
  { menuKey: "canais", label: "Canais", group: "Sistema", defaultVisible: true, protected: false },
  { menuKey: "suporte", label: "Suporte", group: "Comunicação", defaultVisible: true, protected: false, superOnly: true },
  { menuKey: "respostas-rapidas", label: "Respostas Rápidas", group: "Comunicação", defaultVisible: true, protected: false },
  { menuKey: "biblioteca-midia", label: "Biblioteca de Mídia", group: "Ferramentas", defaultVisible: true, protected: false },
  { menuKey: "produtos", label: "Produtos", group: "Cadastros", defaultVisible: true, protected: false },
  // "servicos" removido: módulo fundido em Produtos (tipo Serviço)
  { menuKey: "propostas", label: "Propostas", group: "CRM", defaultVisible: true, protected: false },
  { menuKey: "agenda", label: "Agenda", group: "Agenda", defaultVisible: true, protected: false },
  { menuKey: "projetos", label: "Projetos", group: "Produtividade", defaultVisible: true, protected: false },
  { menuKey: "tarefas", label: "Tarefas", group: "Produtividade", defaultVisible: true, protected: false },
  { menuKey: "departamentos", label: "Filas", group: "Sistema", defaultVisible: true, protected: false },
  { menuKey: "gestor-financeiro-ia", label: "Gestor Financeiro IA", group: "Financeiro", defaultVisible: true, protected: false },
  { menuKey: "faturas", label: "Faturas", group: "Financeiro", defaultVisible: true, protected: false },
  { menuKey: "financeiro", label: "Assinatura", group: "Financeiro", defaultVisible: true, protected: false },
  { menuKey: "gateways-pagamento", label: "Gateways de Pagamento", group: "Financeiro", defaultVisible: true, protected: false },
  { menuKey: "documentacao", label: "Documentação", group: "Ajuda", defaultVisible: true, protected: false },
  { menuKey: "integracoes", label: "Integrações", group: "Automação", defaultVisible: true, protected: false },
  { menuKey: "ferramentas", label: "Ferramentas", group: "Automação", defaultVisible: true, protected: false },
  { menuKey: "meta-ads", label: "Meta Ads", group: "Automação", defaultVisible: true, protected: false },
  { menuKey: "google-ads", label: "Google Ads", group: "Automação", defaultVisible: true, protected: false },
  { menuKey: "configuracoes", label: "Configurações", group: "Sistema", defaultVisible: true, protected: true },
  { menuKey: "mcp-ia-externa", label: "MCP / IA externa", group: "Sistema", defaultVisible: true, protected: false },
  { menuKey: "smtp", label: "SMTP (E-mail)", group: "Sistema", defaultVisible: true, protected: false },
  { menuKey: "sip-webphone", label: "SIP / Webphone", group: "Sistema", defaultVisible: true, protected: false },
  { menuKey: "banners", label: "Banners", group: "Sistema", defaultVisible: true, protected: false },
  { menuKey: "video-tutorial", label: "Conteúdos do guia", group: "Sistema", defaultVisible: true, protected: false, superOnly: true },
  { menuKey: "personalizacao-menus", label: "Personalização de Menus", group: "Sistema", defaultVisible: true, protected: true },
  { menuKey: "personalizacao-lead", label: "Campo do card do Lead", group: "Sistema", defaultVisible: true, protected: false },
  { menuKey: "reunioes", label: "Reuniões Gravadas", group: "Ferramentas", defaultVisible: true, protected: false },
  { menuKey: "pipeline-inteligente", label: "Pipeline Inteligente", group: "CRM", defaultVisible: true, protected: false },
  { menuKey: "meus-sites", label: "Meus Sites", group: "Ferramentas", defaultVisible: true, protected: false },
  { menuKey: "redes-sociais", label: "Redes Sociais", group: "Ferramentas", defaultVisible: true, protected: false },
  { menuKey: "ia-workflows", label: "Workflows de IA", group: "IA", defaultVisible: true, protected: false },
  { menuKey: "copiloto-ia", label: "Copiloto IA", group: "IA", defaultVisible: true, protected: false },
  { menuKey: "base-conhecimento", label: "Base de conhecimento", group: "IA", defaultVisible: true, protected: false },
  { menuKey: "performance-ia", label: "Performance da IA", group: "IA", defaultVisible: true, protected: false },
  { menuKey: "postagens", label: "Postagens", group: "Marketing", defaultVisible: true, protected: false },
  { menuKey: "creditos-ia", label: "Créditos IA", group: "Financeiro", defaultVisible: true, protected: false },
  // ── Ferramentas administrativas do SUPERADMIN ─────────────────────────────
  // "Empresas" é protegida: sem ela o superadmin perde a gestão da plataforma.
  { menuKey: "admin-empresas", label: "Empresas", group: "Sistema", defaultVisible: true, protected: true, superOnly: true },
  { menuKey: "admin-planos", label: "Planos", group: "Sistema", defaultVisible: true, protected: false, superOnly: true },
  { menuKey: "admin-ia", label: "IA (global)", group: "Sistema", defaultVisible: true, protected: false, superOnly: true },
  { menuKey: "admin-apis", label: "APIs (provedores)", group: "Sistema", defaultVisible: true, protected: false, superOnly: true },
  { menuKey: "admin-whitelabel", label: "Whitelabel", group: "Sistema", defaultVisible: true, protected: false, superOnly: true },
  { menuKey: "admin-cadastro", label: "Cadastro", group: "Sistema", defaultVisible: true, protected: false, superOnly: true },
  { menuKey: "admin-loja-creditos", label: "Loja de Créditos", group: "Sistema", defaultVisible: true, protected: false, superOnly: true },
  { menuKey: "admin-pagina-vendas", label: "Página de Vendas", group: "Sistema", defaultVisible: true, protected: false, superOnly: true },
  { menuKey: "admin-webhook", label: "Webhook (geral)", group: "Sistema", defaultVisible: true, protected: false, superOnly: true },
  { menuKey: "admin-api-canais", label: "API Canais", group: "Sistema", defaultVisible: true, protected: false, superOnly: true }
];

export const PROTECTED_MENU_KEYS = WORKSPACE_MENU_OPTIONS
  .filter(option => option.protected)
  .map(option => option.menuKey);

export const CANONICAL_MENU_KEYS = WORKSPACE_MENU_OPTIONS.map(option => option.menuKey);

export interface WorkspaceMenuGroup { id: string; title: string; items: string[]; }
export const DEFAULT_WORKSPACE_MENU_LAYOUT: WorkspaceMenuGroup[] = [
  { id: "inicio", title: "🏠 Início", items: ["guia-configuracao", "dashboard", "relatorios"] },
  { id: "atendimento", title: "💬 Atendimento", items: ["conversas", "suporte", "chamadas", "gestao-grupos", "chat-interno", "chat-agendamento", "respostas-rapidas", "biblioteca-midia", "canais", "usuarios", "departamentos"] },
  { id: "comercial", title: "💰 Comercial", items: ["crm-kanban", "leads", "clientes", "contatos", "etiquetas", "propostas", "produtos", "faturas"] },
  { id: "gestao", title: "📅 Gestão", items: ["agenda", "projetos", "tarefas"] },
  { id: "inteligencia-artificial", title: "🤖 Inteligência Artificial", items: ["agente-ia", "copiloto-ia", "base-conhecimento", "performance-ia"] },
  { id: "automacao", title: "⚡ Automação", items: ["construtor-fluxo", "disparos", "follow-ups", "automacoes", "campanhas", "integracoes", "ferramentas", "aquecimento", "chips"] },
  { id: "marketing", title: "📣 Marketing", items: ["postagens", "meta-ads", "google-ads"] },
  { id: "financeiro", title: "💳 Financeiro", items: ["financeiro", "gestor-financeiro-ia", "creditos-ia", "gateways-pagamento"] },
  { id: "sistema", title: "⚙️ Sistema", items: ["configuracoes", "mcp-ia-externa", "smtp", "personalizacao-menus", "personalizacao-lead", "sip-webphone", "documentacao", "video-tutorial", "admin-empresas", "admin-planos", "admin-ia", "admin-apis", "admin-whitelabel", "admin-cadastro", "admin-loja-creditos", "admin-pagina-vendas", "admin-webhook", "admin-api-canais"] }
];
