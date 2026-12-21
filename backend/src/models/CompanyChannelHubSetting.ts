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

// Cada registro representa uma credencial Zernio da empresa. Uma empresa
// pode ter várias configurações com canais e limites independentes.
@Table({ tableName: "company_channel_hub_settings" })
class CompanyChannelHubSetting extends Model<CompanyChannelHubSetting> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @ForeignKey(() => Company)
  @Column(DataType.INTEGER)
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @Column(DataType.TEXT)
  apiKey: string;

  // ["whatsapp", "instagram", "facebook", "tiktok"]
  @Default([])
  @Column(DataType.JSONB)
  channels: string[];

  // Teto de contas conectadas desta credencial.
  @Default(2)
  @Column(DataType.INTEGER)
  accountLimit: number;

  // Limite por canal: { "instagram": 2, "whatsapp": 1 }. Canal ausente aqui
  // usa o teto global — é assim que as configurações antigas seguem valendo.
  @Default({})
  @Column(DataType.JSONB)
  channelLimits: Record<string, number>;

  @Default(true)
  @Column(DataType.BOOLEAN)
  active: boolean;

  @Column(DataType.STRING)
  zernioProfileId: string | null;

  @Column(DataType.JSONB)
  metadata: any;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default CompanyChannelHubSetting;
