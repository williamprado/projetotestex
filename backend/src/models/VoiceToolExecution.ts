import { AllowNull, AutoIncrement, Column, CreatedAt, DataType, Model, PrimaryKey, Table, UpdatedAt } from "sequelize-typescript";
@Table({ tableName: "VoiceToolExecutions" }) export default class VoiceToolExecution extends Model<VoiceToolExecution> {
  @PrimaryKey @AutoIncrement @Column(DataType.BIGINT) id: number;
  @AllowNull(false) @Column companyId: number; @AllowNull(false) @Column sipCallLogId: number; @AllowNull(false) @Column voiceAgentId: number;
  @AllowNull(false) @Column(DataType.STRING(80)) toolName: string; @AllowNull(false) @Column(DataType.STRING(180)) idempotencyKey: string;
  @AllowNull(true) @Column(DataType.STRING(64)) requestFingerprint: string | null;
  @AllowNull(false) @Column(DataType.STRING(24)) status: string; @AllowNull(false) @Column(DataType.JSONB) result: Record<string, any>;
  @CreatedAt createdAt: Date; @UpdatedAt updatedAt: Date;
}
