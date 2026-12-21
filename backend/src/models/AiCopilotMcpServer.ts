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

@Table({ tableName: "AiCopilotMcpServers" })
class AiCopilotMcpServer extends Model<AiCopilotMcpServer> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Company)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @Column(DataType.STRING)
  name: string;

  @Column(DataType.STRING)
  url: string;

  @Column(DataType.TEXT)
  authToken: string | null;

  @Default(true)
  @Column
  active: boolean;

  @Column(DataType.STRING)
  lastStatus: string | null;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiCopilotMcpServer;
