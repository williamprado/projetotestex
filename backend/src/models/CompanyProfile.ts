import {
  Table,
  Column,
  Model,
  DataType,
  PrimaryKey,
  AutoIncrement,
  Default,
  ForeignKey,
  BelongsTo,
  CreatedAt,
  UpdatedAt
} from "sequelize-typescript";
import Company from "./Company";

// Perfil comercial da empresa, lido por todo o ecossistema de IA: o agente que
// atende, o Copiloto, a retomada de conversa e a configuração assistida.
//
// Um registro por empresa. Antes disto, cada agente repetia a descrição do
// negócio dentro do próprio prompt, e mudar o posicionamento significava caçar
// e reescrever todos — sempre sobrava um falando do negócio antigo.
@Table({ tableName: "CompanyProfiles" })
class CompanyProfile extends Model<CompanyProfile> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @ForeignKey(() => Company)
  @Column({ type: DataType.INTEGER, unique: true })
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  // Nome falado, que pode diferir da razão social.
  @Column(DataType.STRING(160))
  displayName: string | null;

  @Column(DataType.STRING(120))
  niche: string | null;

  @Default([])
  @Column(DataType.JSONB)
  segments: string[];

  @Column(DataType.TEXT)
  description: string | null;

  @Column(DataType.TEXT)
  targetAudience: string | null;

  @Column(DataType.TEXT)
  products: string | null;

  @Column(DataType.TEXT)
  differentials: string | null;

  // Horário como a empresa conta ao cliente. Não confundir com
  // Companies.schedules, que é o expediente que bloqueia atendimento.
  @Column(DataType.TEXT)
  businessHours: string | null;

  @Column(DataType.STRING(255))
  website: string | null;

  @Default({})
  @Column(DataType.JSONB)
  socialLinks: Record<string, string>;

  @Column(DataType.STRING(200))
  toneOfVoice: string | null;

  @Default("pending")
  @Column(DataType.STRING(20))
  onboardingStatus: string;

  @Column(DataType.DATE)
  onboardingCompletedAt: Date | null;

  // O que a configuração assistida criou: ids de etiquetas, funil e agente.
  @Default({})
  @Column(DataType.JSONB)
  generated: Record<string, any>;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default CompanyProfile;
