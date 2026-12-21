import {
  Table,
  Column,
  Model,
  DataType,
  PrimaryKey,
  AutoIncrement,
  CreatedAt,
  UpdatedAt
} from "sequelize-typescript";

@Table({ tableName: "zernio_webhook_events" })
class ZernioWebhookEvent extends Model<ZernioWebhookEvent> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @Column({ type: DataType.TEXT, unique: true })
  eventId: string;

  @Column(DataType.STRING)
  event: string;

  @Column(DataType.STRING)
  profileId: string;

  @Column(DataType.STRING)
  accountId: string;

  @Column(DataType.STRING)
  status: string;

  @Column(DataType.JSONB)
  payload: any;

  @Column(DataType.TEXT)
  errorMessage: string;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default ZernioWebhookEvent;
