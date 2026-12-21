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
import AiCopilotConversation from "./AiCopilotConversation";
import Whatsapp from "./Whatsapp";

@Table({ tableName: "AiCopilotRoutines" })
class AiCopilotRoutine extends Model<AiCopilotRoutine> {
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

  @ForeignKey(() => AiCopilotConversation)
  @Column
  conversationId: number | null;

  @BelongsTo(() => AiCopilotConversation)
  conversation: AiCopilotConversation | null;

  @Column(DataType.STRING)
  name: string;

  @Default("morning_briefing")
  @Column(DataType.STRING)
  template: string;

  @Column(DataType.TEXT)
  prompt: string | null;

  @Default("07:30")
  @Column(DataType.STRING)
  time: string;

  @Default("daily")
  @Column(DataType.STRING)
  frequency: string;

  @Column(DataType.INTEGER)
  weekday: number | null;

  // Dia do mês, quando a frequência é mensal.
  @Column(DataType.INTEGER)
  monthDay: number | null;

  // Data única, quando a rotina é um envio pontual. Depois de rodar, a rotina
  // se desativa sozinha — senão ficaria pendurada esperando uma data que já
  // passou.
  @Column(DataType.DATEONLY)
  runDate: string | null;

  @Default("whatsapp")
  @Column(DataType.STRING)
  deliveryChannel: string;

  @Column(DataType.STRING)
  whatsappNumber: string | null;

  // Conexão por onde o relatório sai. Nulo = conexão padrão da empresa, que
  // era o comportamento único antes de a rotina poder escolher o canal.
  @ForeignKey(() => Whatsapp)
  @Column(DataType.INTEGER)
  whatsappId: number | null;

  @BelongsTo(() => Whatsapp)
  whatsapp: Whatsapp | null;

  @Default(true)
  @Column
  active: boolean;

  @Column(DataType.DATE)
  lastRunAt: Date | null;

  @Column(DataType.STRING)
  lastStatus: string | null;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiCopilotRoutine;
