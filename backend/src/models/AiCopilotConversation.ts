import {
  AutoIncrement,
  BelongsTo,
  Column,
  CreatedAt,
  DataType,
  Default,
  ForeignKey,
  HasMany,
  Model,
  PrimaryKey,
  Table,
  UpdatedAt
} from "sequelize-typescript";
import Company from "./Company";
import User from "./User";
import AiCopilotMessage from "./AiCopilotMessage";

@Table({ tableName: "AiCopilotConversations" })
class AiCopilotConversation extends Model<AiCopilotConversation> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Company)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => User)
  @Column
  userId: number;

  @BelongsTo(() => User)
  user: User;

  @Column(DataType.STRING)
  title: string | null;

  @Default("geral")
  @Column(DataType.STRING)
  agentKey: string;

  // Fase 2: conversa em grupo. Quando preenchido com 2+ chaves, o "geral"
  // conduz a conversa e consulta os especialistas (tool ask_agent).
  @Column(DataType.JSONB)
  agentKeys: string[] | null;

  // Organização da lista: fixadas aparecem no topo, arquivadas ficam em uma
  // seção recolhida e folderId aponta para AiCopilotFolders (NULL = Recentes).
  @Default(false)
  @Column(DataType.BOOLEAN)
  isPinned: boolean;

  @Default(false)
  @Column(DataType.BOOLEAN)
  isArchived: boolean;

  @Column(DataType.INTEGER)
  folderId: number | null;

  @HasMany(() => AiCopilotMessage)
  messages: AiCopilotMessage[];

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiCopilotConversation;
