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
import LeadIntakeWebhook from "./LeadIntakeWebhook";

@Table({ tableName: "LeadIntakeDeliveries" })
class LeadIntakeDelivery extends Model<LeadIntakeDelivery> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Company)
  @Column
  companyId: number;

  @ForeignKey(() => LeadIntakeWebhook)
  @Column
  webhookId: number;

  @BelongsTo(() => LeadIntakeWebhook)
  webhook: LeadIntakeWebhook;

  @Default({})
  @Column(DataType.JSONB)
  payload: Record<string, any>;

  @Column(DataType.JSONB)
  mapped: Record<string, any> | null;

  @Default("processing")
  @Column(DataType.STRING)
  status: string;

  @Column
  leadId: number | null;

  @Column
  opportunityId: number | null;

  @Column(DataType.TEXT)
  error: string | null;

  @Column(DataType.STRING)
  source: string | null;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default LeadIntakeDelivery;
