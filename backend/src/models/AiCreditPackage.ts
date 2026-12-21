import {
  Table,
  Column,
  Model,
  DataType,
  PrimaryKey,
  AutoIncrement,
  Default,
  CreatedAt,
  UpdatedAt
} from "sequelize-typescript";

// Pacote de créditos de IA vendido pelo superadmin (loja de créditos).
// Global (sem companyId): todos os tenants veem os mesmos pacotes ativos.
@Table({ tableName: "AiCreditPackages" })
class AiCreditPackage extends Model<AiCreditPackage> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @Column(DataType.STRING)
  name: string;

  @Column(DataType.TEXT)
  description: string;

  @Default(0)
  @Column(DataType.INTEGER)
  credits: number;

  @Default(0)
  @Column(DataType.DECIMAL(10, 2))
  price: number;

  @Default(true)
  @Column(DataType.BOOLEAN)
  active: boolean;

  @Default(false)
  @Column(DataType.BOOLEAN)
  highlight: boolean;

  @Default(0)
  @Column(DataType.INTEGER)
  sortOrder: number;

  // Gateway usado na venda deste pacote: auto | asaas | mercadopago |
  // infinitepay | stripe | efi. "auto" = primeiro gateway configurado.
  @Default("auto")
  @Column(DataType.STRING)
  paymentProvider: string;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiCreditPackage;
