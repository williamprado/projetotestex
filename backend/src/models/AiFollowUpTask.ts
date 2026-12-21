import {
  Table,
  Column,
  Model,
  DataType,
  PrimaryKey,
  AutoIncrement,
  ForeignKey,
  BelongsTo,
  CreatedAt,
  UpdatedAt,
  Default
} from "sequelize-typescript";
import Company from "./Company";
import Ticket from "./Ticket";
import Contact from "./Contact";

// Decisão da IA de follow-up para uma conversa num ciclo (âncora = última
// mensagem da empresa sem resposta) e o resultado do envio.
@Table({ tableName: "AiFollowUpTasks" })
class AiFollowUpTask extends Model<AiFollowUpTask> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @ForeignKey(() => Company)
  @Column(DataType.INTEGER)
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => Ticket)
  @Column(DataType.INTEGER)
  ticketId: number;

  @BelongsTo(() => Ticket)
  ticket: Ticket;

  @ForeignKey(() => Contact)
  @Column(DataType.INTEGER)
  contactId: number;

  @BelongsTo(() => Contact)
  contact: Contact;

  @Column(DataType.INTEGER)
  opportunityId: number | null;

  @Column(DataType.INTEGER)
  analysisRunId: number | null;

  @Column(DataType.INTEGER)
  dispatchRunId: number | null;

  @Column(DataType.STRING)
  anchorMessageId: string | null;

  @Default(1)
  @Column(DataType.INTEGER)
  attempt: number;

  @Column(DataType.STRING)
  decision: string;

  @Default("media")
  @Column(DataType.STRING)
  priority: string;

  @Column(DataType.TEXT)
  reason: string | null;

  @Column(DataType.STRING)
  stageName: string | null;

  @Column(DataType.STRING)
  pipelineName: string | null;

  @Column(DataType.DECIMAL(12, 2))
  opportunityValue: number | null;

  @Column(DataType.INTEGER)
  minutesSilent: number | null;

  @Column(DataType.TEXT)
  message: string | null;

  @Default("scheduled")
  @Column(DataType.STRING)
  status: string;

  @Column(DataType.DATE)
  scheduledFor: Date | null;

  @Column(DataType.DATE)
  sentAt: Date | null;

  @Column(DataType.DATE)
  respondedAt: Date | null;

  @Column(DataType.DATE)
  wonAt: Date | null;

  @Column(DataType.TEXT)
  error: string | null;

  @Column(DataType.STRING)
  provider: string | null;

  @Column(DataType.STRING)
  model: string | null;

  @Column(DataType.INTEGER)
  approvedByUserId: number | null;

  @Column(DataType.JSONB)
  metadata: Record<string, any> | null;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiFollowUpTask;
