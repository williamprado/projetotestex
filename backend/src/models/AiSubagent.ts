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

// Subagente especialista chamado pelo orquestrador (agente interno ou
// Copiloto): agendamento, mídia/catálogo, idioma, anti-alucinação ou
// personalizado. `config` guarda o que cada tipo precisa.
@Table({ tableName: "AiSubagents" })
class AiSubagent extends Model<AiSubagent> {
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
  type: string;

  @Column(DataType.STRING)
  name: string;

  @Column(DataType.TEXT)
  description: string | null;

  @Column(DataType.TEXT)
  instructions: string | null;

  @Column(DataType.JSONB)
  config: Record<string, any>;

  @Column(DataType.JSONB)
  toolNames: string[];

  @Column(DataType.JSONB)
  scope: string[];

  @Default(true)
  @Column(DataType.BOOLEAN)
  active: boolean;

  @Default(0)
  @Column(DataType.INTEGER)
  order: number;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiSubagent;
