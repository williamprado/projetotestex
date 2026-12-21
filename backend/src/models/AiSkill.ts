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

// Habilidade de IA: pacote de instruções (e exemplos) reutilizável, anexado a
// agentes internos e/ou ao Copiloto. Pode nascer de um template do sistema.
@Table({ tableName: "AiSkills" })
class AiSkill extends Model<AiSkill> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @ForeignKey(() => Company)
  @Column(DataType.INTEGER)
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @Column(DataType.STRING)
  key: string;

  @Column(DataType.STRING)
  templateKey: string | null;

  @Column(DataType.STRING)
  name: string;

  @Default("custom")
  @Column(DataType.STRING)
  category: string;

  @Column(DataType.TEXT)
  description: string | null;

  @Column(DataType.TEXT)
  instructions: string;

  @Column(DataType.TEXT)
  examples: string | null;

  @Column(DataType.JSONB)
  toolNames: string[];

  @Column(DataType.JSONB)
  scope: string[];

  @Default(true)
  @Column(DataType.BOOLEAN)
  active: boolean;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiSkill;
