import {
  Table,
  Column,
  Model,
  DataType,
  PrimaryKey,
  AutoIncrement,
  ForeignKey,
  BelongsTo,
  Default,
  CreatedAt,
  UpdatedAt
} from "sequelize-typescript";
import Company from "./Company";
import AiCreditPackage from "./AiCreditPackage";

// Compra de pacote de créditos de IA por um tenant.
// status: pending -> paid (webhook do gateway) | cancelled
@Table({ tableName: "AiCreditPurchases" })
class AiCreditPurchase extends Model<AiCreditPurchase> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @ForeignKey(() => Company)
  @Column(DataType.INTEGER)
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => AiCreditPackage)
  @Column(DataType.INTEGER)
  packageId: number;

  @BelongsTo(() => AiCreditPackage)
  package: AiCreditPackage;

  @Column(DataType.INTEGER)
  userId: number;

  @Default(0)
  @Column(DataType.INTEGER)
  credits: number;

  @Default(0)
  @Column(DataType.DECIMAL(10, 2))
  value: number;

  @Default("pending")
  @Column(DataType.STRING)
  status: string;

  @Column(DataType.STRING)
  provider: string;

  @Column(DataType.TEXT)
  paymentLink: string;

  @Column(DataType.TEXT)
  paymentExternalId: string;

  @Column(DataType.STRING)
  externalReference: string;

  @Column(DataType.DATE)
  paidAt: Date;

  @Column(DataType.JSONB)
  metadata: any;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiCreditPurchase;
