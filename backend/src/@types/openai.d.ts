export interface IKnowledgeBaseItem {
  id?: string;
  type?: "pdf" | "image" | "link" | "text" | string;
  title?: string;
  description?: string;
  // Conteúdo já em texto, sem arquivo nem URL para buscar. É o que o perfil da
  // empresa usa para entrar na base de conhecimento do agente.
  content?: string;
  url?: string;
  path?: string;
  size?: number;
  mimeType?: string;
  metadata?: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
}

export interface IOpenAi {
  name: string;
  prompt: string;
  voice: string;
  voiceKey: string;
  voiceRegion: string;
  maxTokens: number | string;
  temperature: number | string;
  apiKey: string;
  queueId: number | string | null;
  maxMessages: number | string;
  provider?: string;
  model?: string;
  aiUsageMode?: string;
  promptId?: number | null;
  toolsEnabled?: string[] | null;
  knowledgeBase?: IKnowledgeBaseItem[];
  knowledgeSourceMode?: "private" | "company";
  // Configuração de conversa do agente (dividir respostas, simular digitando,
  // site). Chega aqui para que o interruptor da tela valha alguma coisa: antes
  // a divisão e a digitação eram constantes no código, e desligá-las na tela
  // não mudava nada.
  config?: Record<string, any>;
}
