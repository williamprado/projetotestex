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

// Configuração do follow-up autônomo com IA (uma por empresa).
@Table({ tableName: "AiFollowUpPolicies" })
class AiFollowUpPolicy extends Model<AiFollowUpPolicy> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @ForeignKey(() => Company)
  @Column(DataType.INTEGER)
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @Default(false)
  @Column(DataType.BOOLEAN)
  enabled: boolean;

  @Default("auto")
  @Column(DataType.STRING)
  mode: string;

  @Default("America/Sao_Paulo")
  @Column(DataType.STRING)
  timezone: string;

  @Column(DataType.JSONB)
  analysisTimes: string[];

  @Column(DataType.JSONB)
  dispatchTimes: string[];

  @Default(7)
  @Column(DataType.INTEGER)
  lookbackDays: number;

  @Default(120)
  @Column(DataType.INTEGER)
  minSilenceMinutes: number;

  @Default(3)
  @Column(DataType.INTEGER)
  maxAttempts: number;

  @Default(20)
  @Column(DataType.INTEGER)
  minHoursBetweenAttempts: number;

  @Default(8)
  @Column(DataType.INTEGER)
  startHour: number;

  @Default(20)
  @Column(DataType.INTEGER)
  endHour: number;

  @Default(false)
  @Column(DataType.BOOLEAN)
  weekdaysOnly: boolean;

  @Default(false)
  @Column(DataType.BOOLEAN)
  onlyWithOpportunity: boolean;

  @Column(DataType.JSONB)
  pipelineIds: number[];

  @Column(DataType.JSONB)
  excludedStageIds: number[];

  @Column(DataType.JSONB)
  whatsappIds: number[];

  @Default(100)
  @Column(DataType.INTEGER)
  dailyLimit: number;

  @Default(60)
  @Column(DataType.INTEGER)
  maxAnalysisPerRun: number;

  @Column(DataType.TEXT)
  instructions: string | null;

  @Default(true)
  @Column(DataType.BOOLEAN)
  resumeAttendantAi: boolean;

  @Column(DataType.STRING)
  lastAnalysisSlot: string | null;

  @Column(DataType.STRING)
  lastDispatchSlot: string | null;

  @Column(DataType.DATE)
  lastAnalysisAt: Date | null;

  @Column(DataType.DATE)
  lastDispatchAt: Date | null;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiFollowUpPolicy;
