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
import AiCopilotWebhook from "./AiCopilotWebhook";

// Uma requisição recebida por um webhook do Copiloto e o que a IA fez com ela.
@Table({ tableName: "AiCopilotWebhookDeliveries" })
class AiCopilotWebhookDelivery extends Model<AiCopilotWebhookDelivery> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Company)
  @Column
  companyId: number;

  @ForeignKey(() => AiCopilotWebhook)
  @Column
  webhookId: number;

  @BelongsTo(() => AiCopilotWebhook)
  webhook: AiCopilotWebhook;

  @Default({})
  @Column(DataType.JSONB)
  payload: Record<string, any>;

  @Default("processing")
  @Column(DataType.STRING)
  status: string;

  @Column(DataType.TEXT)
  reply: string | null;

  @Column(DataType.JSONB)
  actions: Record<string, any>[] | null;

  @Column(DataType.TEXT)
  error: string | null;

  @Column(DataType.STRING)
  source: string | null;

  @Column(DataType.INTEGER)
  durationMs: number | null;

  @Default(0)
  @Column(DataType.INTEGER)
  attempts: number;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiCopilotWebhookDelivery;
