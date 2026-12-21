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

// Identidade do Copiloto de uma empresa: nome do assistente, como ele chama a
// empresa e o gestor, tom, idioma e fuso da saudação.
@Table({ tableName: "AiCopilotSettings" })
class AiCopilotSetting extends Model<AiCopilotSetting> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @ForeignKey(() => Company)
  @Column({ type: DataType.INTEGER, unique: true })
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @Default("Jarvis")
  @Column(DataType.STRING(60))
  assistantName: string;

  // Como o assistente fala o nome da empresa. Nem sempre é a razão social:
  // "Empresa Corporation LTDA" não se diz numa saudação.
  @Column(DataType.STRING(120))
  companyDisplayName: string | null;

  // Tratamento de quem conversa com ele: "senhor", "você", o primeiro nome.
  @Default("senhor")
  @Column(DataType.STRING(60))
  ownerTitle: string;

  @Default("proximo")
  @Column(DataType.STRING(30))
  tone: string;

  // Texto livre somado ao prompt. Guarda a persona escrita pela IA no
  // assistente de configuração.
  @Column(DataType.TEXT)
  personaNotes: string | null;

  @Default("pt-BR")
  @Column(DataType.STRING(10))
  language: string;

  @Default("America/Sao_Paulo")
  @Column(DataType.STRING(60))
  timezone: string;

  @Default(true)
  @Column(DataType.BOOLEAN)
  greetingEnabled: boolean;

  @Default(false)
  @Column(DataType.BOOLEAN)
  onboardingDone: boolean;

  // Habilidades e subagentes anexados ao Copiloto (tela Agentes >
  // Habilidades & Subagentes) e guardas aplicadas às respostas.
  @Column(DataType.JSONB)
  skillIds: number[];

  @Column(DataType.JSONB)
  subagentIds: number[];

  @Default(false)
  @Column(DataType.BOOLEAN)
  languageGuard: boolean;

  @Default(false)
  @Column(DataType.BOOLEAN)
  factCheck: boolean;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiCopilotSetting;
