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

export type AiComputerSessionStatus =
  | "starting"
  | "running"
  | "stopping"
  | "stopped"
  | "error";

@Table({ tableName: "AiComputerSessions" })
class AiComputerSession extends Model<AiComputerSession> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Company)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => User)
  @Column
  userId: number;

  @BelongsTo(() => User)
  user: User;

  // Fase 3: agente dono da sessao (badge + memoria escopada).
  @Column(DataType.STRING(64))
  agentKey: string;

  @Default("starting")
  @Column(DataType.STRING(32))
  status: AiComputerSessionStatus;

  // URL do worker dedicado que esta atendendo esta sessao (definida pelo job do worker).
  @Column(DataType.TEXT)
  workerUrl: string | null;

  // URL do WebSocket de streaming da tela (CDP screencast) dessa sessao.
  @Column(DataType.TEXT)
  streamUrl: string | null;

  // TTL de seguranca: sessao e encerrada automaticamente neste instante.
  @Column(DataType.DATE)
  expiresAt: Date | null;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiComputerSession;
