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
import Pipeline from "./Pipeline";
import PipelineStage from "./PipelineStage";

// Webhook de cadastro de lead sem IA. Ver migration 20260921120000.
@Table({ tableName: "LeadIntakeWebhooks" })
class LeadIntakeWebhook extends Model<LeadIntakeWebhook> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Company)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @Column
  userId: number | null;

  @Column(DataType.STRING)
  name: string;

  @Column(DataType.STRING)
  token: string;

  @Column(DataType.STRING)
  secret: string | null;

  @ForeignKey(() => Pipeline)
  @Column
  pipelineId: number | null;

  @BelongsTo(() => Pipeline)
  pipeline: Pipeline;

  @ForeignKey(() => PipelineStage)
  @Column
  stageId: number | null;

  @BelongsTo(() => PipelineStage)
  stage: PipelineStage;

  @Default({})
  @Column(DataType.JSONB)
  fieldMap: Record<string, string>;

  @Column(DataType.STRING)
  defaultSource: string | null;

  @Column
  tagId: number | null;

  @Default(true)
  @Column
  active: boolean;

  @Default(0)
  @Column
  receivedCount: number;

  @Column(DataType.DATE)
  lastReceivedAt: Date | null;

  @Column(DataType.STRING)
  lastStatus: string | null;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default LeadIntakeWebhook;
