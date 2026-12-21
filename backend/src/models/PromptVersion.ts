import {
  Table,
  Column,
  CreatedAt,
  UpdatedAt,
  Model,
  PrimaryKey,
  AutoIncrement,
  DataType,
  ForeignKey,
  BelongsTo,
  AllowNull,
  Default
} from "sequelize-typescript";
import Company from "./Company";
import User from "./User";
import Prompt from "./Prompt";

// Versões do prompt do Agente Interno — cada salvamento com alteração de
// texto gera uma versão nova (mesmo padrão do AiExternalPromptVersion).
@Table({ tableName: "PromptVersions" })
class PromptVersion extends Model<PromptVersion> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Company)
  @AllowNull(false)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => Prompt)
  @AllowNull(false)
  @Column
  promptId: number;

  @BelongsTo(() => Prompt)
  promptRef: Prompt;

  @Default(1)
  @Column
  version: number;

  @AllowNull(false)
  @Column(DataType.TEXT)
  content: string;

  @AllowNull(true)
  @Column(DataType.TEXT)
  changeNote: string;

  // Whitelisted configuration snapshot. Never stores credentials or source bodies.
  @AllowNull(true)
  @Column(DataType.JSONB)
  snapshot: any;

  @AllowNull(true)
  @Column
  restoredFromVersionId: number;

  @ForeignKey(() => User)
  @AllowNull(true)
  @Column
  createdByUserId: number;

  @BelongsTo(() => User)
  createdByUser: User;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default PromptVersion;
