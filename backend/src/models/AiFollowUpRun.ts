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

// Execução do follow-up autônomo: análise (IA lê as conversas e decide) ou
// disparo (envia o que foi decidido). Guarda contadores e resumo.
@Table({ tableName: "AiFollowUpRuns" })
class AiFollowUpRun extends Model<AiFollowUpRun> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @ForeignKey(() => Company)
  @Column(DataType.INTEGER)
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @Column(DataType.STRING)
  kind: string;

  @Default("scheduled")
  @Column(DataType.STRING)
  trigger: string;

  @Default("running")
  @Column(DataType.STRING)
  status: string;

  @Column(DataType.DATE)
  startedAt: Date;

  @Column(DataType.DATE)
  finishedAt: Date | null;

  @Default(0)
  @Column(DataType.INTEGER)
  scanned: number;

  @Default(0)
  @Column(DataType.INTEGER)
  analyzed: number;

  @Default(0)
  @Column(DataType.INTEGER)
  created: number;

  @Default(0)
  @Column(DataType.INTEGER)
  sent: number;

  @Default(0)
  @Column(DataType.INTEGER)
  skipped: number;

  @Default(0)
  @Column(DataType.INTEGER)
  failed: number;

  @Column(DataType.TEXT)
  summary: string | null;

  @Column(DataType.JSONB)
  details: Record<string, any> | null;

  @Column(DataType.INTEGER)
  userId: number | null;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiFollowUpRun;
