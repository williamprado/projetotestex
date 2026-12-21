import {
  AutoIncrement,
  BelongsTo,
  Column,
  CreatedAt,
  DataType,
  Default,
  ForeignKey,
  Model,
  PrimaryKey,
  Table,
  UpdatedAt
} from "sequelize-typescript";
import Company from "./Company";
import User from "./User";
import AiCopilotConversation from "./AiCopilotConversation";

@Table({ tableName: "AiCopilotActions" })
class AiCopilotAction extends Model<AiCopilotAction> {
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

  @ForeignKey(() => AiCopilotConversation)
  @Column
  conversationId: number;

  @BelongsTo(() => AiCopilotConversation)
  conversation: AiCopilotConversation;

  @Column(DataType.STRING)
  type: string;

  @Column(DataType.STRING)
  summary: string;

  @Column({ type: DataType.JSONB, defaultValue: {} })
  payload: Record<string, any>;

  @Default("pending")
  @Column(DataType.STRING)
  status: string;

  @Column(DataType.JSONB)
  result: Record<string, any> | null;

  @Column(DataType.DATE)
  resolvedAt: Date | null;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiCopilotAction;
