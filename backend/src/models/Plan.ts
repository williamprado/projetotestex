import {
  Table,
  DataType,
  Column,
  CreatedAt,
  UpdatedAt,
  Model,
  PrimaryKey,
  AutoIncrement,
  AllowNull,
  Unique,
  Default
} from "sequelize-typescript";

@Table
class Plan extends Model<Plan> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull(false)
  @Unique
  @Column
  name: string;

  @Column
  users: number;

  @Column
  connections: number;

  @Column
  queues: number;

  @Column
  amount: string;

  @AllowNull(true)
  @Column(DataType.DECIMAL(12, 2))
  firstMonthAmount: string;

  @Column
  useWhatsapp: boolean;   

  @Column
  useFacebook: boolean;   

  @Column
  useInstagram: boolean;   
  
  @Column
  useCampaigns: boolean;   

  @Column
  useSchedules: boolean;   

  @Column
  useInternalChat: boolean;   
  
  @Column
  useExternalApi: boolean;   

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;

  @Column
  useKanban: boolean;

  @Column
  trial: boolean;

  @Column
  trialDays: number;

  @Column
  recurrence: string;

  @Column
  useOpenAi: boolean;

  @Column
  useIntegrations: boolean;

  @Default(false)
  @Column
  notifica_mehub: boolean;

  @Default(false)
  @Column
  whatsapp_whatsmeow: boolean;

  @Default(false)
  @Column
  whatsapp_whaleys: boolean;

  @Default(false)
  @Column
  email: boolean;

  @Default(false)
  @Column
  gestor_financas: boolean;

  @Default(false)
  @Column
  gestor_financeiro_ia: boolean;

  @Default(true)
  @Column
  isPublic: boolean;

  @Default(0)
  @Column
  aiCredits: number;

  @Default(false)
  @Column
  aiEnabled: boolean;

  @Default(0)
  @Column
  aiDailyCredits: number;

  @Default(false)
  @Column
  aiAgentEnabled: boolean;

  @Default(true)
  @Column
  aiExternalAgentEnabled: boolean;

  @Default(false)
  @Column
  useMeetings: boolean;

  @Default(false)
  @Column
  useFirecrawl: boolean;

  @Default(false)
  @Column
  usePropostas: boolean;

  @Default(false)
  @Column
  useFollowUps: boolean;

  @Default(false)
  @Column
  useWebphone: boolean;

  @Default(false)
  @Column
  useCopiloto: boolean;

  // API Canais (hub Zernio): libera a conexão de canais sociais para a
  // empresa (os canais em si são atribuídos no módulo API Canais do super)
  @Default(false)
  @Column
  useApiCanais: boolean;

  // Módulo premium: chamadas VoIP nativas da engine WhatsMeow (liberado pelo
  // super admin). A chamada real fica gated por CallProviderSettings até o
  // áudio existir no fork da whatsmeow.
  @Default(false)
  @Column
  useWhatsmeowVoip: boolean;

  // Módulo premium (Fase 3 do Copiloto): computador do agente com live screen —
  // sessões de navegador controladas por IA (worker dedicado) com streaming da
  // tela no painel. Pesado em RAM/CPU: liberação por plano via super admin.
  @Default(false)
  @Column
  useAgentComputer: boolean;

  // Gateway das faturas da assinatura deste plano (auto = primeiro configurado).
  @Default("auto")
  @Column
  paymentProvider: string;
}

export default Plan;
