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
import Whatsapp from "./Whatsapp";

// Webhook de entrada do Copiloto: URL pública por empresa + instruções do que
// fazer com os dados recebidos. Ver migration 20260920120000.
@Table({ tableName: "AiCopilotWebhooks" })
class AiCopilotWebhook extends Model<AiCopilotWebhook> {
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

  @Column
  conversationId: number | null;

  @Column(DataType.STRING)
  name: string;

  @Column(DataType.STRING)
  token: string;

  @Column(DataType.STRING)
  secret: string | null;

  @Column(DataType.TEXT)
  instructions: string;

  @Default([])
  @Column(DataType.JSONB)
  allowedActionTypes: string[];

  @ForeignKey(() => Whatsapp)
  @Column
  whatsappId: number | null;

  @BelongsTo(() => Whatsapp)
  whatsapp: Whatsapp;

  @Default(true)
  @Column
  active: boolean;

  @Column(DataType.DATE)
  lastReceivedAt: Date | null;

  @Column(DataType.STRING)
  lastStatus: string | null;

  @Default(0)
  @Column
  receivedCount: number;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiCopilotWebhook;
