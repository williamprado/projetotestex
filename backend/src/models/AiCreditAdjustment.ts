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
  UpdatedAt
} from "sequelize-typescript";
import Company from "./Company";
import User from "./User";

// Ajuste manual de créditos de IA (superadmin): bônus, correção ou estorno.
// type: add | remove | set. delta = variação aplicada em aiCreditsPurchased.
@Table({ tableName: "AiCreditAdjustments" })
class AiCreditAdjustment extends Model<AiCreditAdjustment> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @ForeignKey(() => Company)
  @Column(DataType.INTEGER)
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => User)
  @Column(DataType.INTEGER)
  userId: number;

  @BelongsTo(() => User)
  user: User;

  @Column(DataType.STRING)
  type: string;

  @Column(DataType.INTEGER)
  delta: number;

  @Column(DataType.INTEGER)
  balanceBefore: number;

  @Column(DataType.INTEGER)
  balanceAfter: number;

  @Column(DataType.TEXT)
  reason: string;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiCreditAdjustment;
