import {
  AutoIncrement,
  BelongsTo,
  Column,
  CreatedAt,
  DataType,
  Default,
  ForeignKey,
  Model,
  PrimaryKey,
  Table,
  UpdatedAt
} from "sequelize-typescript";
import Company from "./Company";
import User from "./User";

// Pastas do projeto no Copiloto: agrupam conversas por assunto/time sem
// excluí-las. Gerenciadas apenas por administradores da empresa.
@Table({ tableName: "AiCopilotFolders" })
class AiCopilotFolder extends Model<AiCopilotFolder> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Company)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  // Apenas auditoria de quem criou: nada filtra por este campo.
  @ForeignKey(() => User)
  @Column
  userId: number | null;

  @BelongsTo(() => User)
  user: User;

  @Column(DataType.STRING(80))
  name: string;

  @Default(0)
  @Column(DataType.INTEGER)
  sortOrder: number;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiCopilotFolder;
