import {
  AutoIncrement,
  BelongsTo,
  Column,
  CreatedAt,
  DataType,
  ForeignKey,
  Model,
  PrimaryKey,
  Table,
  UpdatedAt
} from "sequelize-typescript";
import Company from "./Company";
import AiCopilotConversation from "./AiCopilotConversation";

@Table({ tableName: "AiCopilotMessages" })
class AiCopilotMessage extends Model<AiCopilotMessage> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => AiCopilotConversation)
  @Column
  conversationId: number;

  @BelongsTo(() => AiCopilotConversation)
  conversation: AiCopilotConversation;

  @ForeignKey(() => Company)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @Column(DataType.STRING)
  role: string;

  // Agente que produziu a resposta (Fase 2: grupo de agentes). NULL em
  // mensagens antigas do usuário/anteriores à migração.
  @Column(DataType.STRING)
  agentKey: string | null;

  @Column(DataType.TEXT)
  content: string;

  @Column(DataType.JSONB)
  toolCalls: Record<string, any>[] | null;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiCopilotMessage;
