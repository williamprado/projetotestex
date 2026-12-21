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
import Contact from "./Contact";
import Ticket from "./Ticket";

// Uma tentativa de retomada de conversa abandonada, feita pelo agente.
//
// O registro existe para impedir repetição: sem ele, a varredura roda de novo
// a cada dez minutos e reenvia a mesma mensagem para sempre. Serve também de
// auditoria — guarda o texto exato que a IA falou em nome da empresa.
@Table({ tableName: "AiRecoveryAttempts" })
class AiRecoveryAttempt extends Model<AiRecoveryAttempt> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @ForeignKey(() => Company)
  @Column(DataType.INTEGER)
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => Ticket)
  @Column(DataType.INTEGER)
  ticketId: number;

  @BelongsTo(() => Ticket)
  ticket: Ticket;

  @ForeignKey(() => Contact)
  @Column(DataType.INTEGER)
  contactId: number;

  @BelongsTo(() => Contact)
  contact: Contact;

  @Column(DataType.INTEGER)
  opportunityId: number | null;

  @Default(1)
  @Column(DataType.INTEGER)
  attempt: number;

  // Última mensagem antes do silêncio. Amarra a tentativa ao silêncio
  // específico que a motivou: duas varreduras sobre o mesmo silêncio não podem
  // valer como dois ciclos.
  @Column(DataType.STRING)
  anchorMessageId: string | null;

  @Column(DataType.INTEGER)
  minutesSilent: number | null;

  @Default("sent")
  @Column(DataType.STRING(20))
  status: string;

  @Column(DataType.TEXT)
  message: string | null;

  @Column(DataType.TEXT)
  error: string | null;

  @Column(DataType.DATE)
  answeredAt: Date | null;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiRecoveryAttempt;
