import { AllowNull, Column, CreatedAt, DataType, Model, PrimaryKey, AutoIncrement, Table, UpdatedAt } from "sequelize-typescript";
@Table({ tableName: "VoiceCallMetrics" })
class VoiceCallMetric extends Model<VoiceCallMetric> {
  @PrimaryKey @AutoIncrement @Column(DataType.BIGINT) id: number;
  @AllowNull(false) @Column companyId: number;
  @AllowNull(false) @Column sipCallLogId: number;
  @AllowNull(false) @Column voiceAgentId: number;
  @AllowNull(false) @Column callId: string;
  @AllowNull(false) @Column generation: number;
  @Column sttMs: number; @Column llmTtsMs: number; @Column firstAudioMs: number; @Column turnMs: number;
  @Column(DataType.STRING(80)) audioProvider: string; @Column fallbackIndex: number;
  @AllowNull(false) @Column(DataType.STRING(32)) outcome: string;
  @CreatedAt createdAt: Date; @UpdatedAt updatedAt: Date;
}
export default VoiceCallMetric;
