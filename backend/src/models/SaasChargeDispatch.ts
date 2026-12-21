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
import Invoices from "./Invoices";
import User from "./User";

// Disparo de cobrança da assinatura feito pelo superadmin (e-mail / WhatsApp).
@Table({ tableName: "SaasChargeDispatches" })
class SaasChargeDispatch extends Model<SaasChargeDispatch> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @ForeignKey(() => Company)
  @Column(DataType.INTEGER)
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => Invoices)
  @Column(DataType.INTEGER)
  invoiceId: number;

  @BelongsTo(() => Invoices)
  invoice: Invoices;

  @ForeignKey(() => User)
  @Column(DataType.INTEGER)
  userId: number;

  @BelongsTo(() => User)
  user: User;

  @Column(DataType.STRING)
  channel: string;

  @Column(DataType.STRING)
  target: string;

  @Column(DataType.STRING)
  status: string;

  @Column(DataType.TEXT)
  message: string;

  @Column(DataType.TEXT)
  error: string;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default SaasChargeDispatch;
